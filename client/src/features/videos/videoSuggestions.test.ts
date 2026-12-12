import { beforeEach, describe, expect, it } from 'vitest';
import { clearSuggestionCache, getEducationalSuggestions } from './videoSuggestions';

describe('Educational video search autocomplete', () => {
  beforeEach(() => {
    clearSuggestionCache();
  });

  it('suggests relevant topics for "SI"', () => {
    const labels = getEducationalSuggestions('SI').map((s) => s.label);
    expect(labels).toContain('Simultaneous Equations');
    expect(labels).toContain('Simple Interest');
    expect(labels).toContain('SI Units in Physics');
    expect(labels).toContain('Significant Figures');
    expect(labels).toContain('Simple Machines');
  });

  it('suggests relevant topics for "PH"', () => {
    const labels = getEducationalSuggestions('PH').map((s) => s.label);
    expect(labels).toContain('Photosynthesis');
    expect(labels).toContain('Physics');
    expect(labels).toContain('Physical Geography');
    expect(labels).toContain('Phases of Matter');
  });

  it('matches partial words inside phrases and includes enrolled courses', () => {
    const netLabels = getEducationalSuggestions('network').map((s) => s.label);
    expect(netLabels).toContain('Computer Networking');

    const withCourse = getEducationalSuggestions('intro', {
      extraSubjects: ['Introduction to Algorithms'],
    }).map((s) => s.label);
    expect(withCourse).toContain('Introduction to Algorithms');
  });

  it('never suggests movies, music, TV series, or entertainment terms', () => {
    for (const q of ['movie', 'music video', 'avengers', 'drake', 'comedy skit', 'fortnite']) {
      expect(getEducationalSuggestions(q), `query "${q}"`).toEqual([]);
    }
  });
});
