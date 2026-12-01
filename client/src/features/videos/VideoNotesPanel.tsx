import { Check, Clock, Trash2 } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';
import { Badge, Button, GlassCard } from '../../design';
import { formatVideoDuration, type VideoNoteEntry } from './videosApi';

export interface VideoNotesPanelProps {
  videoId: string;
  courseName?: string | null;
  notes: VideoNoteEntry[];
  saving: boolean;
  onCaptureTimestamp: () => number;
  onSaveNote: (body: string, timestampSeconds: number | null) => Promise<void> | void;
  onDeleteNote: (noteEntryId: string) => void;
  onSeekToTimestamp: (seconds: number) => void;
  inputRef?: RefObject<HTMLTextAreaElement>;
  externalTimestamp?: number | null;
  onClearExternalTimestamp?: () => void;
}

export function VideoNotesPanel({
  videoId,
  courseName,
  notes,
  saving,
  onCaptureTimestamp,
  onSaveNote,
  onDeleteNote,
  onSeekToTimestamp,
  inputRef,
  externalTimestamp,
  onClearExternalTimestamp,
}: VideoNotesPanelProps) {
  const draftKey = `ls-video-note-draft:${videoId}`;
  const [body, setBody] = useState(() => {
    try {
      return localStorage.getItem(draftKey) ?? '';
    } catch {
      return '';
    }
  });
  const [timestamp, setTimestamp] = useState<number | null>(externalTimestamp ?? null);
  const [saveState, setSaveState] = useState<'idle' | 'draft' | 'saved'>('idle');

  useEffect(() => {
    if (externalTimestamp !== undefined && externalTimestamp !== null) {
      setTimestamp(externalTimestamp);
    }
  }, [externalTimestamp]);

  // Auto-save draft locally so work is never lost while watching
  useEffect(() => {
    try {
      if (body.trim()) {
        localStorage.setItem(draftKey, body);
        setSaveState('draft');
      } else {
        localStorage.removeItem(draftKey);
      }
    } catch {
      /* ignore storage errors */
    }
  }, [body, draftKey]);

  const handleAddTimestamp = () => {
    const t = onCaptureTimestamp();
    setTimestamp(t);
    inputRef?.current?.focus();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) return;
    await onSaveNote(trimmed, timestamp);
    setBody('');
    setTimestamp(null);
    onClearExternalTimestamp?.();
    try {
      localStorage.removeItem(draftKey);
    } catch {
      /* ignore */
    }
    setSaveState('saved');
  };

  return (
    <GlassCard className="w-full space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold text-fg">My notes</h2>
          <p className="mt-0.5 text-xs text-muted">
            Saved automatically to your Notes
            {courseName ? ` under ${courseName}` : ''}.
          </p>
        </div>
        {saveState === 'saved' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-0.5 text-[11px] font-semibold text-success">
            <Check className="h-3 w-3" aria-hidden="true" />
            Saved
          </span>
        ) : saveState === 'draft' ? (
          <span className="text-[11px] text-muted">Draft saved</span>
        ) : null}
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        {timestamp !== null ? (
          <div className="flex items-center justify-between rounded-xl bg-highlightYellow/20 px-3 py-1.5 text-xs font-medium text-fg">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Timestamp: {formatVideoDuration(timestamp)}
            </span>
            <button
              type="button"
              onClick={() => {
                setTimestamp(null);
                onClearExternalTimestamp?.();
              }}
              className="text-xs text-muted hover:text-fg"
            >
              Remove
            </button>
          </div>
        ) : null}

        <textarea
          ref={inputRef}
          rows={4}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Write key concepts, formulas, or questions from the video..."
          className="w-full rounded-xl border border-line bg-surface/90 p-3 text-sm text-fg placeholder:text-muted focus:border-primary-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={handleAddTimestamp}>
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            Add timestamp
          </Button>
          <Button type="submit" size="sm" variant="yellow" loading={saving} disabled={!body.trim()}>
            Save note
          </Button>
        </div>
      </form>

      <div className="space-y-2.5 border-t border-line/60 pt-3">
        {notes.length === 0 ? (
          <p className="text-xs text-muted">
            No notes for this video yet. Tap &ldquo;Add timestamp&rdquo; to mark a moment.
          </p>
        ) : (
          notes.map((n) => (
            <div key={n.id} className="rounded-xl border border-line/60 bg-surface/65 p-3 text-xs">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                {n.timestampSeconds !== null ? (
                  <button
                    type="button"
                    onClick={() => onSeekToTimestamp(n.timestampSeconds!)}
                    className="inline-flex items-center gap-1 rounded-full bg-highlightYellow px-2.5 py-0.5 text-[11px] font-semibold text-onYellow hover:bg-highlightYellowHover"
                    title="Jump video to this timestamp"
                  >
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    {formatVideoDuration(n.timestampSeconds)}
                  </button>
                ) : (
                  <Badge tone="neutral">Note</Badge>
                )}
                <button
                  type="button"
                  aria-label="Delete note"
                  onClick={() => onDeleteNote(n.id)}
                  className="rounded p-1 text-muted hover:text-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <p className="whitespace-pre-line text-sm leading-relaxed text-fg">{n.body}</p>
            </div>
          ))
        )}
      </div>
    </GlassCard>
  );
}
