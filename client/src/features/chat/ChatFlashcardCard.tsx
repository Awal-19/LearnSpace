import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Layers,
  RotateCw,
} from 'lucide-react';
import { useState } from 'react';
import {
  AnimatedProgressBar,
  AnimatePresence,
  Badge,
  Button,
  cn,
  collapseVariants,
  flashcardFlipVariants,
  motion,
  useReducedMotion,
  useToast,
} from '../../design';
import { ApiError } from '../../lib/apiClient';
import { reviewCard, type ReviewRating } from '../study/studyApi';
import type { PublicChatFlashcardDeck } from './chatApi';
import { MarkdownContent } from './MarkdownContent';

interface ChatFlashcardCardProps {
  deck: PublicChatFlashcardDeck;
  onSendFollowUp?: (prompt: string) => void;
}

const RATINGS: Array<{
  rating: ReviewRating;
  label: string;
  toneClass: string;
}> = [
  {
    rating: 'again',
    label: 'Again',
    toneClass:
      'border-dangerScale-200 bg-dangerScale-50/80 text-dangerScale-700 hover:bg-dangerScale-100 dark:border-dangerScale-500/30 dark:bg-dangerScale-500/12 dark:text-dangerScale-300',
  },
  {
    rating: 'hard',
    label: 'Hard',
    toneClass:
      'border-yellow-200 bg-yellow-50/80 text-highlightYellowText hover:bg-yellow-100 dark:border-yellow-500/30 dark:bg-yellow-500/12 dark:text-highlightYellow',
  },
  {
    rating: 'good',
    label: 'Good',
    toneClass:
      'border-primary-200 bg-primary-50/80 text-primary-700 hover:bg-primary-100 dark:border-primary-500/30 dark:bg-primary-500/15 dark:text-primary-300',
  },
  {
    rating: 'easy',
    label: 'Easy',
    toneClass:
      'border-successScale-200 bg-successScale-50/80 text-success hover:bg-successScale-100 dark:border-successScale-500/30 dark:bg-successScale-500/12 dark:text-success',
  },
];

export function ChatFlashcardCard({ deck, onSendFollowUp }: ChatFlashcardCardProps) {
  const toast = useToast();
  const reduced = useReducedMotion();
  const [viewMode, setViewMode] = useState<'flip' | 'all'>('flip');
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [ratedIds, setRatedIds] = useState<Set<string>>(() => new Set());
  const [submitting, setSubmitting] = useState(false);

  const cards = deck.cards;
  const current = cards[index] ?? cards[0];
  if (!current) return null;

  const progressPct =
    cards.length > 0
      ? Math.round((Math.max(ratedIds.size, index + (flipped ? 1 : 0)) / cards.length) * 100)
      : 0;

  const handleRate = async (rating: ReviewRating) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await reviewCard(current.id, rating);
      setRatedIds((prev) => new Set(prev).add(current.id));
      if (index < cards.length - 1) {
        setIndex((i) => i + 1);
        setFlipped(false);
      } else {
        toast.show({
          kind: 'success',
          title: 'Flashcard review saved',
          description: `Reviewed "${deck.title}".`,
        });
      }
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not save review',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label={`Interactive flashcards: ${deck.title}`}
      data-testid="chat-flashcard-deck"
      className="liquid-glass mt-3 w-full overflow-hidden rounded-2xl border border-[rgb(var(--color-input-border))]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-highlightYellow text-onYellow shadow-xs">
            <Layers className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="truncate font-display text-sm font-bold text-fg sm:text-base">
              {deck.title}
            </h3>
            <p className="truncate text-[11px] font-medium text-muted">
              {deck.sourceLabel ? `${deck.sourceLabel} · ` : ''}
              {cards.length} flashcard{cards.length === 1 ? '' : 's'} · Saved to account
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div className="inline-flex rounded-lg border border-line bg-surface2/70 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setViewMode('flip')}
              className={cn(
                'rounded-md px-2 py-1 transition-colors',
                viewMode === 'flip' ? 'bg-surface text-fg shadow-xs' : 'text-muted hover:text-fg',
              )}
            >
              Flip
            </button>
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={cn(
                'rounded-md px-2 py-1 transition-colors',
                viewMode === 'all' ? 'bg-surface text-fg shadow-xs' : 'text-muted hover:text-fg',
              )}
            >
              All ({cards.length})
            </button>
          </div>
          <Badge tone="neutral" className="tabular-nums">
            {index + 1}/{cards.length}
          </Badge>
        </div>
      </div>

      {/* Progress */}
      <div className="px-4 pt-3 sm:px-5">
        <AnimatedProgressBar
          percent={progressPct}
          label="Flashcard deck progress"
          className="h-1.5"
        />
      </div>

      {viewMode === 'flip' ? (
        <div className="space-y-3 p-4 sm:p-5">
          <div style={{ perspective: '1000px' }}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.button
                key={`${current.id}-${flipped ? 'back' : 'front'}`}
                type="button"
                variants={reduced ? undefined : flashcardFlipVariants}
                initial={reduced ? { opacity: 0 } : 'initial'}
                animate={reduced ? { opacity: 1 } : 'animate'}
                exit={reduced ? { opacity: 0 } : 'exit'}
                onClick={() => setFlipped((f) => !f)}
                aria-label={flipped ? 'Show question side' : 'Reveal answer side'}
                className="flex min-h-48 w-full flex-col items-center justify-center gap-3 rounded-2xl border border-line/85 bg-surface/90 p-5 text-center shadow-xs transition-colors hover:border-primary-400 focus:border-primary-500 focus:outline-none dark:bg-surface2/80"
              >
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-primary-600 dark:text-highlightYellow">
                    {flipped ? 'Answer' : 'Question'}
                  </span>
                  {current.topic ? <Badge tone="neutral">{current.topic}</Badge> : null}
                  {ratedIds.has(current.id) || current.mastered ? (
                    <Badge tone="success">
                      <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                      Reviewed
                    </Badge>
                  ) : null}
                </div>

                <div className="max-w-xl text-sm font-semibold leading-relaxed text-fg sm:text-base">
                  <MarkdownContent content={flipped ? current.back : current.front} />
                </div>

                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <RotateCw className="h-3 w-3" aria-hidden="true" />
                  {flipped
                    ? 'Tap to see question · Rate recall below'
                    : 'Tap card to reveal answer'}
                </span>
              </motion.button>
            </AnimatePresence>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {flipped ? (
              <motion.div
                key="card-ratings"
                variants={collapseVariants}
                initial={reduced ? false : 'initial'}
                animate="animate"
                exit="exit"
                className="grid grid-cols-2 gap-2 sm:grid-cols-4"
              >
                {RATINGS.map((r) => (
                  <button
                    key={r.rating}
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleRate(r.rating)}
                    className={cn(
                      'flex flex-col items-center justify-center rounded-xl border px-2.5 py-2 text-xs font-semibold transition-[transform,background-color] duration-fast hover:-translate-y-[1px] active:scale-[0.98] disabled:opacity-50',
                      r.toneClass,
                    )}
                  >
                    <span>{r.label}</span>
                    <span className="text-[10px] font-normal opacity-80">
                      {current.intervalHints[r.rating]}
                    </span>
                  </button>
                ))}
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* Navigation & Follow-up Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                disabled={index === 0}
                onClick={() => {
                  setIndex((i) => Math.max(0, i - 1));
                  setFlipped(false);
                }}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={index >= cards.length - 1}
                onClick={() => {
                  setIndex((i) => Math.min(cards.length - 1, i + 1));
                  setFlipped(false);
                }}
              >
                Next
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>

            {onSendFollowUp ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  pill
                  onClick={() =>
                    onSendFollowUp(
                      `Explain this flashcard in simple terms with an example:\nQuestion: ${current.front}\nAnswer: ${current.back}`,
                    )
                  }
                >
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Explain card
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  pill
                  onClick={() => onSendFollowUp(`Quiz me on "${deck.title}" with 10 MCQs.`)}
                >
                  Quiz me on this
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="max-h-96 divide-y divide-line/70 overflow-y-auto px-4 py-2 sm:px-5">
          {cards.map((c, idx) => (
            <div key={c.id} className="space-y-1 py-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-primary-600 dark:text-highlightYellow">
                  Card {idx + 1}
                </span>
                {c.topic ? <Badge tone="neutral">{c.topic}</Badge> : null}
              </div>
              <p className="text-sm font-semibold text-fg">{c.front}</p>
              <p className="text-xs leading-relaxed text-muted">{c.back}</p>
            </div>
          ))}
        </div>
      )}

      {/* Quick switch to other saved decks if present */}
      {deck.savedDecks && deck.savedDecks.length > 1 && onSendFollowUp ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line/70 bg-surface2/45 px-4 py-2.5 sm:px-5">
          <span className="text-[11px] font-semibold text-muted">Other saved decks:</span>
          {deck.savedDecks
            .filter((d) => d.id !== deck.deckId)
            .slice(0, 4)
            .map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onSendFollowUp(`Review my flashcards on "${d.title}"`)}
                className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-fg transition-colors hover:border-primary-400 hover:text-primary-600"
              >
                {d.title} ({d.cardCount})
              </button>
            ))}
        </div>
      ) : null}
    </section>
  );
}
