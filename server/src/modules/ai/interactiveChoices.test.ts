import { describe, expect, it } from 'vitest';
import {
  appendChoicesMarker,
  createChoicesStreamFilter,
  extractInteractiveChoices,
  stripChoicesMarker,
} from './interactiveChoices';
import { TUTOR_SYSTEM_PROMPT } from './ai.prompts';
import { SHS_TUTOR_SYSTEM_PROMPT } from './ai.shs.prompts';

describe('interactiveChoices', () => {
  it('extracts valid 2–4 choices and strips the hidden marker cleanly', () => {
    const raw =
      'Absolutely! How would you like to prepare?\n<!-- LEARNSPACE_CHOICES:["Practice questions","Summarised notes","Flashcards","Mock examination"] -->';
    const result = extractInteractiveChoices(raw);
    expect(result.cleanText).toBe('Absolutely! How would you like to prepare?');
    expect(result.choices).toEqual([
      'Practice questions',
      'Summarised notes',
      'Flashcards',
      'Mock examination',
    ]);
  });

  it('returns empty choices when no marker is present (straightforward answer)', () => {
    const raw = 'A noun is a word that names a person, place, animal, thing, or idea.';
    const result = extractInteractiveChoices(raw);
    expect(result.cleanText).toBe(raw);
    expect(result.choices).toEqual([]);
  });

  it('strips malformed or single-item markers without leaking HTML comments', () => {
    const malformed = 'Here is my answer.\n<!-- LEARNSPACE_CHOICES:[broken json] -->';
    expect(extractInteractiveChoices(malformed)).toEqual({
      cleanText: 'Here is my answer.',
      choices: [],
    });

    const single = 'Here is my answer.\n<!-- LEARNSPACE_CHOICES:["Only one"] -->';
    expect(extractInteractiveChoices(single)).toEqual({
      cleanText: 'Here is my answer.',
      choices: [],
    });
  });

  it('deduplicates choices and caps at 4 items', () => {
    const raw =
      'Choose a style:\n<!-- LEARNSPACE_CHOICES:["Simple explanation","simple explanation","Detailed explanation","Step-by-step","Practical examples","Extra fifth"] -->';
    const result = extractInteractiveChoices(raw);
    expect(result.choices).toEqual([
      'Simple explanation',
      'Detailed explanation',
      'Step-by-step',
      'Practical examples',
    ]);
  });

  it('round-trips appendChoicesMarker and stripChoicesMarker cleanly', () => {
    const appended = appendChoicesMarker('What would you like to do with this document?', [
      'Summarise it',
      'Generate quiz questions',
      'Create flashcards',
    ]);
    expect(appended).toContain('<!-- LEARNSPACE_CHOICES:');
    expect(stripChoicesMarker(appended)).toBe('What would you like to do with this document?');
    expect(extractInteractiveChoices(appended).choices).toEqual([
      'Summarise it',
      'Generate quiz questions',
      'Create flashcards',
    ]);
  });

  it('streams text cleanly across arbitrary chunk boundaries without leaking marker syntax', () => {
    const full =
      'How would you like me to explain this topic?\n<!-- LEARNSPACE_CHOICES:["Simple explanation","Detailed explanation","Practical examples"] -->';
    const filter = createChoicesStreamFilter();
    let streamed = '';
    // Feed 3 characters at a time to test partial `<`, `<!`, `<!--` boundaries
    for (let i = 0; i < full.length; i += 3) {
      streamed += filter.push(full.slice(i, i + 3));
    }
    const flushed = filter.flush();
    streamed += flushed.visible;

    expect(streamed.trimEnd()).toBe('How would you like me to explain this topic?');
    expect(streamed).not.toContain('LEARNSPACE_CHOICES');
    expect(streamed).not.toContain('<!--');
    expect(flushed.choices).toEqual([
      'Simple explanation',
      'Detailed explanation',
      'Practical examples',
    ]);
  });

  it('includes dynamic interactive choices guidance in both university and SHS prompts', () => {
    expect(TUTOR_SYSTEM_PROMPT).toContain('LEARNSPACE_CHOICES');
    expect(TUTOR_SYSTEM_PROMPT).toContain('Do NOT include choices on straightforward factual');
    expect(SHS_TUTOR_SYSTEM_PROMPT).toContain('LEARNSPACE_CHOICES');
  });
});
