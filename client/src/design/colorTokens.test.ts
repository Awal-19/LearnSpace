import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientRoot = path.resolve(here, '..', '..');
const tokensPath = path.join(clientRoot, 'src', 'design', 'tokens.css');

type Rgb = [number, number, number];

function parseChannelBlock(css: string, selector: string): Record<string, Rgb> {
  const start = css.indexOf(selector);
  if (start === -1) throw new Error(`Missing CSS block: ${selector}`);
  const open = css.indexOf('{', start);
  let depth = 1;
  let i = open + 1;
  while (i < css.length && depth > 0) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') depth--;
    i++;
  }
  const block = css.slice(open + 1, i - 1);
  const vars: Record<string, Rgb> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*(\d+)\s+(\d+)\s+(\d+)\s*;/gi;
  for (const match of block.matchAll(re)) {
    const key = match[1];
    if (key) {
      vars[key] = [Number(match[2]), Number(match[3]), Number(match[4])];
    }
  }
  return vars;
}

function relativeLuminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', 'coverage'].includes(entry.name)) continue;
      walkFiles(full, out);
    } else if (/\.(tsx?|css|html|svg|webmanifest)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('RYBW design tokens & colour guardrails', () => {
  const tokensCss = fs.readFileSync(tokensPath, 'utf8');
  const rootVars = parseChannelBlock(tokensCss, ':root');
  const darkVars = { ...rootVars, ...parseChannelBlock(tokensCss, '.dark') };

  it('meets WCAG AA contrast across light mode semantic pairs', () => {
    const pairs: Array<[string, string, number]> = [
      ['--color-text', '--color-surface', 4.5],
      ['--color-text', '--color-bg', 4.5],
      ['--color-text-muted', '--color-surface', 4.5],
      ['--color-text-muted', '--color-bg', 4.5],
      ['--color-on-primary', '--color-primary-600', 4.5],
      ['--color-on-yellow', '--color-highlight-yellow', 4.5],
      ['--color-on-yellow', '--color-highlight-yellow-hover', 4.5],
      ['--color-highlight-yellow-text', '--color-yellow-50', 4.5],
      ['--color-accent-red', '--color-surface', 4.5],
      ['--color-on-primary', '--color-accent-red-fill', 4.5],
      ['--color-danger', '--color-surface', 4.5],
      ['--color-on-primary', '--color-danger-fill', 4.5],
      ['--color-success', '--color-surface', 4.5],
      ['--color-warning', '--color-surface', 4.5],
    ];

    for (const [fg, bg, minRatio] of pairs) {
      const fgRgb = rootVars[fg];
      const bgRgb = rootVars[bg];
      expect(fgRgb, `missing ${fg}`).toBeDefined();
      expect(bgRgb, `missing ${bg}`).toBeDefined();
      if (fgRgb && bgRgb) {
        expect(contrastRatio(fgRgb, bgRgb), `${fg} on ${bg}`).toBeGreaterThanOrEqual(minRatio);
      }
    }
  });

  it('meets WCAG AA contrast across dark mode semantic pairs', () => {
    const pairs: Array<[string, string, number]> = [
      ['--color-text', '--color-surface', 4.5],
      ['--color-text', '--color-bg', 4.5],
      ['--color-text-muted', '--color-surface', 4.5],
      ['--color-text-muted', '--color-bg', 4.5],
      ['--color-primary-400', '--color-surface', 4.5],
      ['--color-on-primary', '--color-primary-600', 4.5],
      ['--color-on-yellow', '--color-highlight-yellow', 4.5],
      ['--color-highlight-yellow-text', '--color-surface', 4.5],
      ['--color-accent-red', '--color-surface', 4.5],
      ['--color-on-primary', '--color-accent-red-fill', 4.5],
      ['--color-danger', '--color-surface', 4.5],
      ['--color-on-primary', '--color-danger-fill', 4.5],
      ['--color-success', '--color-surface', 4.5],
      ['--color-warning', '--color-surface', 4.5],
    ];

    for (const [fg, bg, minRatio] of pairs) {
      const fgRgb = darkVars[fg];
      const bgRgb = darkVars[bg];
      expect(fgRgb, `missing ${fg}`).toBeDefined();
      expect(bgRgb, `missing ${bg}`).toBeDefined();
      if (fgRgb && bgRgb) {
        expect(contrastRatio(fgRgb, bgRgb), `${fg} on ${bg}`).toBeGreaterThanOrEqual(minRatio);
      }
    }
  });

  it('keeps brand Coral Red separate from Danger Red', () => {
    expect(rootVars['--color-accent-red-fill']).not.toEqual(rootVars['--color-danger-fill']);
    expect(rootVars['--color-coral-500']).not.toEqual(rootVars['--color-danger-700']);
  });

  it('enforces high-legibility light-mode panel opacities and worst-case contrast', () => {
    const parseAlpha = (name: string, css: string) => {
      const m = css.match(new RegExp(`${name}:\\s*\\d+\\s+\\d+\\s+\\d+\\s*\\/\\s*([0-9.]+)`));
      expect(m, `missing alpha token ${name}`).not.toBeNull();
      return Number(m![1]);
    };

    const rootEnd = tokensCss.indexOf('.dark {');
    const lightCss = tokensCss.slice(0, rootEnd);
    const highCss = tokensCss.slice(tokensCss.indexOf("data-backdrop-strength='high'"));

    const glassAlpha = parseAlpha('--glass-bg', lightCss);
    const shellAlpha = parseAlpha('--glass-bg-shell', lightCss);
    const inputAlpha = parseAlpha('--color-input-bg', lightCss);
    const highGlassAlpha = parseAlpha('--glass-bg', highCss);

    expect(glassAlpha).toBeGreaterThanOrEqual(0.82);
    expect(shellAlpha).toBeGreaterThanOrEqual(0.85);
    expect(inputAlpha).toBeGreaterThanOrEqual(0.95);
    expect(highGlassAlpha).toBeGreaterThanOrEqual(0.75);

    // Worst-case composite over pure black pixel (#000000)
    const compositeOverBlack = (alpha: number): Rgb => {
      const c = Math.round(255 * alpha);
      return [c, c, c];
    };
    const cardWorst = compositeOverBlack(glassAlpha);
    const inputWorst = compositeOverBlack(inputAlpha);

    expect(contrastRatio(rootVars['--color-text']!, cardWorst)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(rootVars['--color-text-muted']!, cardWorst)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(rootVars['--color-placeholder']!, inputWorst)).toBeGreaterThanOrEqual(4.5);
  });

  it('enforces high-legibility dark-mode panel opacities and worst-case contrast', () => {
    const parseAlpha = (name: string, css: string) => {
      const m = css.match(new RegExp(`${name}:\\s*\\d+\\s+\\d+\\s+\\d+\\s*\\/\\s*([0-9.]+)`));
      expect(m, `missing dark alpha token ${name}`).not.toBeNull();
      return Number(m![1]);
    };

    const darkStart = tokensCss.indexOf('.dark {');
    const darkEnd = tokensCss.indexOf("data-backdrop-strength='low'");
    const darkCss = tokensCss.slice(darkStart, darkEnd);
    const darkHighCss = tokensCss.slice(tokensCss.indexOf(".dark[data-backdrop-strength='high']"));

    const glassAlpha = parseAlpha('--glass-bg', darkCss);
    const shellAlpha = parseAlpha('--glass-bg-shell', darkCss);
    const inputAlpha = parseAlpha('--color-input-bg', darkCss);
    const highGlassAlpha = parseAlpha('--glass-bg', darkHighCss);

    expect(glassAlpha).toBeGreaterThanOrEqual(0.82);
    expect(shellAlpha).toBeGreaterThanOrEqual(0.85);
    expect(inputAlpha).toBeGreaterThanOrEqual(0.92);
    expect(highGlassAlpha).toBeGreaterThanOrEqual(0.75);

    // Worst-case composite of dark navy (#0F1B3D) over pure white sunlit window (#FFFFFF)
    const compositeOverWhite = (base: Rgb, alpha: number): Rgb => [
      Math.round(base[0] * alpha + 255 * (1 - alpha)),
      Math.round(base[1] * alpha + 255 * (1 - alpha)),
      Math.round(base[2] * alpha + 255 * (1 - alpha)),
    ];
    const cardWorst = compositeOverWhite([15, 27, 61], glassAlpha);
    const inputWorst = compositeOverWhite([11, 18, 32], inputAlpha);

    expect(contrastRatio(darkVars['--color-text']!, cardWorst)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(darkVars['--color-text-muted']!, cardWorst)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(darkVars['--color-placeholder']!, inputWorst)).toBeGreaterThanOrEqual(4.5);
  });

  it('defines all required RYWB semantic & gradient tokens', () => {
    for (const token of [
      '--accent-blue',
      '--accent-yellow',
      '--accent-coral',
      '--accent-white',
      '--glow-yellow',
      '--glow-coral',
      '--glow-blue',
      '--brand-gradient',
      '--sunrise-gradient',
    ]) {
      expect(tokensCss).toContain(`${token}:`);
    }
  });

  it('contains zero legacy indigo/purple hexes and zero hard-coded colours outside allowlisted token/SVG files', () => {
    const legacyIndigoHex = /#(?:4F46E5|6366F1|4338CA|818CF8|A5B4FC|EEF2FF|E0E7FF)\b/i;
    const hexColor = /#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g;
    const rawPaletteClass =
      /\b(?:indigo|purple|violet|fuchsia|sky|amber|emerald|rose|slate|gray|neutral|zinc|stone|red|blue|green|orange|pink|teal|cyan)-(?:50|100|200|300|400|500|600|700|800|900|950)\b/g;
    const bannedArbitraryRgb = /rgba\((?:37,\s*99,\s*235|239,\s*68,\s*68)/g;
    const unsafeDangerTextPair = /\bbg-danger\b[^"'`\n]*\btext-white\b/g;

    const hexAllowlist = new Set([
      path.join(clientRoot, 'src', 'design', 'tokens.css'),
      path.join(clientRoot, 'src', 'design', 'palette.ts'),
      path.join(clientRoot, 'src', 'features', 'auth', 'GoogleButton.tsx'),
      path.join(clientRoot, 'src', 'features', 'profile', 'AvatarCreatorPanel.tsx'),
      path.join(clientRoot, 'src', 'features', 'profile', 'AvatarIllustration.tsx'),
      path.join(clientRoot, 'src', 'features', 'profile', 'avatarTypes.ts'),
      path.join(clientRoot, 'index.html'),
      path.join(clientRoot, 'public', 'favicon.svg'),
      path.join(clientRoot, 'public', 'manifest.webmanifest'),
    ]);

    const offenders: string[] = [];
    for (const file of walkFiles(clientRoot)) {
      if (file.includes('.test.')) continue;
      const content = fs.readFileSync(file, 'utf8');

      if (legacyIndigoHex.test(content)) {
        offenders.push(`${path.relative(clientRoot, file)}: legacy indigo hex`);
      }

      const rawTailwind = content.match(rawPaletteClass);
      if (rawTailwind) {
        offenders.push(
          `${path.relative(clientRoot, file)}: non-token Tailwind classes (${[...new Set(rawTailwind)].join(', ')})`,
        );
      }

      if (file !== tokensPath && bannedArbitraryRgb.test(content)) {
        offenders.push(`${path.relative(clientRoot, file)}: non-token arbitrary rgba() shadow`);
      }

      if (unsafeDangerTextPair.test(content)) {
        offenders.push(`${path.relative(clientRoot, file)}: unsafe bg-danger text-white contrast`);
      }

      if (!hexAllowlist.has(file)) {
        const hexes = content.match(hexColor);
        if (hexes) {
          offenders.push(
            `${path.relative(clientRoot, file)}: hard-coded hex (${[...new Set(hexes)].join(', ')})`,
          );
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});
