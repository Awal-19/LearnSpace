import { z } from 'zod';

const CHOICES_MARKER_RE = /\n?<!--\s*LEARNSPACE_CHOICES:(\[[\s\S]*?\])\s*-->/i;
const CHOICES_PREFIX = '<!--';

const choicesArraySchema = z.array(z.string().trim().min(2).max(80)).min(2).max(4);

/**
 * Normalizes and validates an array of interactive choice labels (2 to 4 unique items).
 */
export function normalizeInteractiveChoices(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2 || cleaned.length > 80) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(cleaned);
    if (deduped.length >= 4) break;
  }
  const parsed = choicesArraySchema.safeParse(deduped);
  return parsed.success ? parsed.data : [];
}

/**
 * Extracts `<!-- LEARNSPACE_CHOICES:[...] -->` from an assistant response
 * and returns the clean user-facing text alongside validated choices (2–4 items).
 */
export function extractInteractiveChoices(raw: string): {
  cleanText: string;
  choices: string[];
} {
  if (!raw) return { cleanText: '', choices: [] };
  const match = CHOICES_MARKER_RE.exec(raw);
  if (!match) {
    return { cleanText: raw.trimEnd(), choices: [] };
  }

  let choices: string[] = [];
  if (match[1]) {
    try {
      const parsedJson = JSON.parse(match[1]) as unknown;
      choices = normalizeInteractiveChoices(parsedJson);
    } catch {
      choices = [];
    }
  }

  const cleanText = raw
    .replace(CHOICES_MARKER_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
  return { cleanText, choices };
}

export function stripChoicesMarker(content: string): string {
  if (!content) return '';
  return content
    .replace(CHOICES_MARKER_RE, '')
    .replace(/\n{3,}/g, '\n\n')
    .trimEnd();
}

export function appendChoicesMarker(content: string, choices: string[]): string {
  const valid = normalizeInteractiveChoices(choices);
  const base = stripChoicesMarker(content);
  if (valid.length < 2) return base;
  return `${base}\n<!-- LEARNSPACE_CHOICES:${JSON.stringify(valid)} -->`;
}

/**
 * Streaming filter that buffers only a potential trailing `<!-- LEARNSPACE_CHOICES:... -->`
 * HTML comment so raw marker syntax is never leaked to SSE `delta` events.
 */
export function createChoicesStreamFilter() {
  let buffer = '';
  let capturedChoices: string[] = [];

  function push(chunk: string): string {
    if (!chunk) return '';
    buffer += chunk;

    const completeMatch = CHOICES_MARKER_RE.exec(buffer);
    if (completeMatch) {
      if (completeMatch[1]) {
        try {
          const parsed = normalizeInteractiveChoices(JSON.parse(completeMatch[1]) as unknown);
          if (parsed.length >= 2) capturedChoices = parsed;
        } catch {
          /* ignore malformed marker */
        }
      }
      // Strip complete marker immediately and emit everything before it
      const idx = completeMatch.index;
      const before = buffer.slice(0, idx);
      buffer = buffer.slice(idx + completeMatch[0].length);
      return before;
    }

    // Hold back only if buffer ends with a partial `<!--` or an unclosed `<!--`
    const openIdx = buffer.lastIndexOf(CHOICES_PREFIX);
    if (openIdx !== -1) {
      const tail = buffer.slice(openIdx);
      if (!tail.includes('-->')) {
        const safe = buffer.slice(0, openIdx);
        buffer = tail;
        return safe;
      }
    }

    // Check for partial `<`, `<!`, or `<!-` at the very end
    let holdLen = 0;
    for (let len = 3; len >= 1; len -= 1) {
      if (buffer.length >= len && CHOICES_PREFIX.startsWith(buffer.slice(-len))) {
        holdLen = len;
        break;
      }
    }

    if (holdLen > 0) {
      const safe = buffer.slice(0, buffer.length - holdLen);
      buffer = buffer.slice(buffer.length - holdLen);
      return safe;
    }

    const out = buffer;
    buffer = '';
    return out;
  }

  function flush(): { visible: string; choices: string[] } {
    const { cleanText, choices } = extractInteractiveChoices(buffer);
    buffer = '';
    const finalChoices = choices.length >= 2 ? choices : capturedChoices;
    capturedChoices = [];
    return { visible: cleanText, choices: finalChoices };
  }

  return { push, flush };
}
