import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { VideoCard } from './VideoCard';
import { VideoNotesPanel } from './VideoNotesPanel';
import { validateYoutubeSuggestionUrl } from './VideosPage';
import { getYoutubeErrorMessage, YoutubePlayer } from './YoutubePlayer';

describe('YoutubePlayer', () => {
  it('maps YouTube error codes 2, 5, 100, 101, 150, and 153 to clear messages', () => {
    for (const code of [2, 5, 100, 101, 150, 153]) {
      const msg = getYoutubeErrorMessage(code);
      expect(msg.length).toBeGreaterThan(15);
    }
    expect(getYoutubeErrorMessage(153)).toContain('153');
    expect(getYoutubeErrorMessage(101)).toContain('disabled');
  });

  it('shows thumbnail facade first and renders friendly fallback card on embed error', async () => {
    const onEmbedError = vi.fn();
    const onReportClick = vi.fn();

    window.YT = {
      Player: vi.fn((_el, opts) => {
        setTimeout(() => opts.events?.onError?.({ data: 150 }), 0);
        return {
          getCurrentTime: () => 0,
          getDuration: () => 300,
          seekTo: vi.fn(),
          destroy: vi.fn(),
        };
      }),
    };

    const user = userEvent.setup();
    render(
      <YoutubePlayer
        videoId="dQw4w9WgXcQ"
        title="Non-embeddable Lecture"
        thumbnailUrl="https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
        durationSeconds={300}
        youtubeWatchUrl="https://www.youtube.com/watch?v=dQw4w9WgXcQ"
        onEmbedError={onEmbedError}
        onReportClick={onReportClick}
      />,
    );

    const playBtn = screen.getByRole('button', { name: /Play Non-embeddable Lecture/i });
    await user.click(playBtn);

    await waitFor(() => {
      expect(screen.getByText(/Video unavailable in embedded player/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/disabled playback on external sites/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Watch on YouTube/i })).toBeInTheDocument();
    expect(onEmbedError).toHaveBeenCalledWith(150);

    await user.click(screen.getByRole('button', { name: /Report problem/i }));
    expect(onReportClick).toHaveBeenCalledTimes(1);
  });

  it('hides Watch on YouTube link in fallback card for SHS students', async () => {
    window.YT = {
      Player: vi.fn((_el, opts) => {
        setTimeout(() => opts.events?.onError?.({ data: 153 }), 0);
        return {
          getCurrentTime: () => 0,
          getDuration: () => 200,
          seekTo: vi.fn(),
          destroy: vi.fn(),
        };
      }),
    };

    const user = userEvent.setup();
    render(
      <YoutubePlayer
        videoId="abc123def45"
        title="SHS Lesson Video"
        thumbnailUrl="https://i.ytimg.com/vi/abc123def45/hqdefault.jpg"
        durationSeconds={200}
        youtubeWatchUrl={null}
        isShs
      />,
    );

    await user.click(screen.getByRole('button', { name: /Play SHS Lesson Video/i }));
    await waitFor(() => {
      expect(screen.getByText(/Error 153/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole('link', { name: /Watch on YouTube/i })).not.toBeInTheDocument();
  });
});

describe('VideoNotesPanel', () => {
  it('inserts timestamp, saves note, and jumps to clicked timestamp', async () => {
    const onSaveNote = vi.fn().mockResolvedValue(undefined);
    const onSeekToTimestamp = vi.fn();
    const user = userEvent.setup();

    render(
      <VideoNotesPanel
        videoId="vid001"
        courseName="Data Structures"
        notes={[
          {
            id: 'n1',
            noteId: 'note-1',
            timestampSeconds: 95,
            body: 'AVL rotation invariant',
            createdAt: '2026-12-01T10:00:00Z',
          },
        ]}
        saving={false}
        onCaptureTimestamp={() => 142}
        onSaveNote={onSaveNote}
        onDeleteNote={vi.fn()}
        onSeekToTimestamp={onSeekToTimestamp}
      />,
    );

    // Click existing timestamp to seek
    await user.click(screen.getByRole('button', { name: /1:35/i }));
    expect(onSeekToTimestamp).toHaveBeenCalledWith(95);

    // Add timestamp & save new note
    await user.click(screen.getByRole('button', { name: /Add timestamp/i }));
    expect(screen.getByText(/Timestamp: 2:22/i)).toBeInTheDocument();

    const textarea = screen.getByPlaceholderText(/Write key concepts/i);
    await user.type(textarea, 'Time complexity is O(log n)');
    await user.click(screen.getByRole('button', { name: /Save note/i }));

    await waitFor(() => {
      expect(onSaveNote).toHaveBeenCalledWith('Time complexity is O(log n)', 142);
    });
    expect(screen.getByText('Saved')).toBeInTheDocument();
  });
});

describe('VideoCard', () => {
  it('renders thumbnail, title, channel name, and description for search results', () => {
    render(
      <MemoryRouter>
        <VideoCard
          video={{
            id: 'vidShsBio1',
            title: 'Photosynthesis Light and Dark Reactions',
            description: 'Clear SHS Biology walkthrough covering chlorophyll and ATP production.',
            channelId: 'UCbio1',
            channelTitle: 'SHS Science Hub',
            durationSeconds: 510,
            thumbnailUrl: 'https://i.ytimg.com/vi/vidShsBio1/hqdefault.jpg',
            publishedAt: '2026-09-01T00:00:00Z',
            courseId: 'c-bio',
            courseLabel: 'Biology',
            reason: 'SHS educational match: "Photosynthesis"',
            sourceType: 'live',
            saved: false,
            progressPercent: 0,
            positionSeconds: 0,
            completed: false,
            watchCount: 0,
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByAltText('Photosynthesis Light and Dark Reactions')).toBeInTheDocument();
    expect(screen.getByText('Photosynthesis Light and Dark Reactions')).toBeInTheDocument();
    expect(screen.getByText('SHS Science Hub')).toBeInTheDocument();
    expect(
      screen.getByText(/Clear SHS Biology walkthrough covering chlorophyll/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/community/videos/vidShsBio1');
  });
});

describe('validateYoutubeSuggestionUrl', () => {
  it('accepts https youtube.com, m.youtube.com, youtu.be URLs and handles', () => {
    expect(validateYoutubeSuggestionUrl('https://www.youtube.com/@khanacademy')).toBeNull();
    expect(validateYoutubeSuggestionUrl('https://m.youtube.com/playlist?list=PL123')).toBeNull();
    expect(validateYoutubeSuggestionUrl('https://youtu.be/abc123def45')).toBeNull();
    expect(validateYoutubeSuggestionUrl('@mitocw')).toBeNull();
  });

  it('rejects empty, http://, and non-YouTube URLs', () => {
    expect(validateYoutubeSuggestionUrl('   ')).not.toBeNull();
    expect(validateYoutubeSuggestionUrl('http://www.youtube.com/@khanacademy')).toContain('https');
    expect(validateYoutubeSuggestionUrl('https://vimeo.com/123456')).toContain('youtube.com');
  });
});
