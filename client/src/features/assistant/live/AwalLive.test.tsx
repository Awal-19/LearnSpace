import { describe, expect, it } from 'vitest';
import { cleanTextForSpeech, extractNextSpeakableChunk } from './useAwalLiveVoice';

describe('AWAL Live natural voice utilities', () => {
  it('normalizes markdown, LaTeX, and Ghanaian/academic terms into natural spoken English', () => {
    const cleaned = cleanTextForSpeech(
      '### Answer\nFor WASSCE, **$x^2 + \\frac{a}{b}$** costs GH₵ 50, e.g. `console.log(1)`.',
    );
    expect(cleaned).not.toContain('###');
    expect(cleaned).not.toContain('**');
    expect(cleaned).not.toContain('$');
    expect(cleaned).toContain('Wass-see');
    expect(cleaned).toContain('x squared');
    expect(cleaned).toContain('a over b');
    expect(cleaned).toContain('50 Ghana cedis');
    expect(cleaned).toContain('for example,');
  });

  it('extracts natural speakable sentence chunks without chopping short fragments', () => {
    const shortRes = extractNextSpeakableChunk('Hi.');
    expect(shortRes.chunk).toBeNull();

    const fullRes = extractNextSpeakableChunk(
      'A noun is simply a naming word. It names a person, place, animal, thing, or idea.',
    );
    expect(fullRes.chunk).toBe('A noun is simply a naming word.');
    expect(fullRes.rest).toBe('It names a person, place, animal, thing, or idea.');
  });
});
