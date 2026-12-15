import { describe, expect, it } from 'vitest';
import { cleanTextForSpeech } from './useAwalLiveVoice';

describe('AWAL Live voice utilities', () => {
  it('cleans markdown and LaTeX equations into natural spoken text', () => {
    const cleaned = cleanTextForSpeech(
      '### Answer\nThe formula is **$x^2 + \\frac{a}{b}$** and `console.log(1)`.',
    );
    expect(cleaned).not.toContain('###');
    expect(cleaned).not.toContain('**');
    expect(cleaned).not.toContain('$');
    expect(cleaned).toContain('x squared');
    expect(cleaned).toContain('a over b');
    expect(cleaned).toContain('console.log(1)');
  });
});
