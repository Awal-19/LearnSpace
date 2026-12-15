import { describe, expect, it } from 'vitest';
import { inferVocalTone, prepareTextForNaturalSpeech, wrapPcm16AsWav } from './liveTts.service';

describe('liveTts.service natural speech helpers', () => {
  it('prepares academic terms, math, and Ghanaian units for clear neural pronunciation', () => {
    const text = prepareTextForNaturalSpeech(
      '**WASSCE Physics:** Speed is $10\\text{ m/s}$ and $x^2 + \\frac{a}{b}$, e.g. GH₵ 20 for H2O.',
    );
    expect(text).toContain('Wass-see');
    expect(text).toContain('x squared');
    expect(text).toContain('a over b');
    expect(text).toContain('for example,');
    expect(text).toContain('20 Ghana cedis');
    expect(text).toContain('H 2 O');
  });

  it('infers contextual vocal tone appropriately', () => {
    expect(inferVocalTone("No problem. Let's take it slowly.")).toBe('encouraging');
    expect(inferVocalTone('Not quite, let us check the second step.')).toBe('correcting');
    expect(inferVocalTone('A noun is simply a naming word.')).toBe('conversational');
  });

  it('wraps raw 16-bit PCM into a valid RIFF WAVE header', () => {
    const pcm = Buffer.alloc(1600, 0);
    const wav = wrapPcm16AsWav(pcm, 24000, 1);
    expect(wav.length).toBe(44 + 1600);
    expect(wav.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(wav.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(wav.readUInt32LE(24)).toBe(24000);
  });
});
