import { describe, expect, it } from 'vitest';
import {
  isEligibleVideo,
  isEntertainmentQuery,
  isStrictEducationalVideo,
} from '../modules/videos/videos.safety';

describe('Strict Educational Video Filter', () => {
  it('allows academic and curriculum search queries', () => {
    for (const q of [
      'Mathematics',
      'Computer Networking',
      'Photosynthesis',
      'Human Anatomy',
      'Chemistry experiments',
      'English Grammar',
      'WASSCE Integrated Science past questions',
      'Physics waves lesson',
    ]) {
      expect(isEntertainmentQuery(q), `query "${q}" should be allowed`).toBe(false);
    }
  });

  it('blocks movie, music, TV series, comedy, and gaming search queries', () => {
    for (const q of [
      'Avengers full movie',
      'Black Panther trailer',
      'Wizkid official music video',
      'Taylor Swift lyric video',
      'Stranger Things season 1 episode 1',
      'funny comedy skit',
      'Burna Boy song',
      'Fortnite gameplay',
    ]) {
      expect(isEntertainmentQuery(q), `query "${q}" should be blocked`).toBe(true);
    }
  });

  it('rejects entertainment metadata even when category is Education (27)', () => {
    expect(
      isStrictEducationalVideo({
        title: 'Chemistry Love (Official Music Video) ft. Artist',
        description: 'Official music video from the new album.',
        channelTitle: 'EduChannel',
        categoryId: '27',
      }),
    ).toBe(false);

    expect(
      isStrictEducationalVideo({
        title: 'Physics of Black Panther - Official Movie Trailer',
        description: 'Watch the official trailer in cinemas.',
        channelTitle: 'Science Hub',
        categoryId: '28',
      }),
    ).toBe(false);

    expect(
      isStrictEducationalVideo({
        title: 'Algebra Comedy Skit - Funny Moments',
        description: 'Try not to laugh challenge!',
        channelTitle: 'Math Laughs',
        categoryId: '27',
      }),
    ).toBe(false);
  });

  it('rejects non-educational YouTube categories even with academic keywords', () => {
    for (const categoryId of ['10', '20', '23', '24', '30', '43', '44']) {
      expect(
        isStrictEducationalVideo({
          title: 'Mathematics Revision Lesson',
          description: 'Algebra explained step by step',
          channelTitle: 'Some Channel',
          categoryId,
        }),
        `categoryId ${categoryId} should be rejected`,
      ).toBe(false);
    }
  });

  it('requires title/description educational signal when categoryId is absent (never channel name alone)', () => {
    expect(
      isStrictEducationalVideo({
        title: 'My Sunday Weekend Trip',
        description: 'Hanging out with friends in Accra.',
        channelTitle: 'Mathematics Academy',
        categoryId: null,
      }),
    ).toBe(false);

    expect(
      isStrictEducationalVideo({
        title: 'Photosynthesis Light and Dark Reactions Explained',
        description: 'A clear Biology tutorial covering chlorophyll and ATP.',
        channelTitle: 'Learn Bio',
        categoryId: null,
      }),
    ).toBe(true);
  });

  it('enforces strict educational filter inside isEligibleVideo for all learners', () => {
    const base = {
      id: 'vid123',
      channelId: 'ch1',
      channelTitle: 'Music Channel',
      durationSeconds: 240,
      thumbnailUrl: 'https://i.ytimg.com/vi/vid123/hqdefault.jpg',
      publishedAt: new Date(),
      embeddable: true,
      privacyStatus: 'public' as const,
      uploadStatus: 'processed' as const,
      liveBroadcastContent: 'none' as const,
      ageRestricted: false,
      language: 'en',
      viewCount: 5000,
    };

    expect(
      isEligibleVideo(
        {
          ...base,
          title: 'Hit Song Official Music Video',
          description: 'Stream the new album now.',
          categoryId: '10',
        },
        { minSeconds: 60, maxSeconds: 3600, isSearchResult: true, learnerScope: 'university' },
      ),
    ).toBe(false);

    expect(
      isEligibleVideo(
        {
          ...base,
          title: 'Introduction to Computer Networking - OSI Model Tutorial',
          description: 'Full lecture explaining TCP/IP and the 7 OSI layers.',
          categoryId: '27',
        },
        { minSeconds: 60, maxSeconds: 3600, isSearchResult: true, learnerScope: 'shs' },
      ),
    ).toBe(true);
  });
});
