import {
  ArrowDown,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  HelpCircle,
  Layers,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';
import {
  AnimatedProgressBar,
  AnimatePresence,
  Badge,
  Button,
  cn,
  dropdownVariants,
  modalCardVariants,
  motion,
  quizStepVariants,
  useReducedMotion,
  useToast,
} from '../../design';
import {
  createFlashcardsFromMistakes,
  saveChatQuizDraft,
  saveChatQuizToStudy,
  selfMarkChatQuiz,
  submitChatQuiz,
  type PublicChatQuiz,
  type PublicQuizAttemptResult,
  type PublicQuizQuestion,
} from './chatApi';
import { MarkdownContent } from './MarkdownContent';

interface ChatQuizCardProps {
  quiz: PublicChatQuiz;
  onSendFollowUp?: (prompt: string) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function isQuestionAnswered(q: PublicQuizQuestion, val: unknown): boolean {
  if (val === undefined || val === null) return false;
  if (q.type === 'multi_select') return Array.isArray(val) && val.length > 0;
  if (typeof val === 'string') return val.trim().length > 0;
  return true;
}

function formatStudentAnswer(q: PublicQuizQuestion, val: unknown): string {
  if (val === undefined || val === null || val === '') return 'No answer';
  if (q.type === 'single_choice' || q.type === 'true_false') {
    const opt = q.options.find((o) => o.id === val);
    return opt?.text ?? String(val);
  }
  if (q.type === 'multi_select' && Array.isArray(val)) {
    return val.map((id) => q.options.find((o) => o.id === id)?.text ?? String(id)).join(', ');
  }
  return String(val);
}

function formatCorrectAnswer(q: PublicQuizQuestion, key: unknown): string {
  if (!key || typeof key !== 'object') return '—';
  const k = key as Record<string, unknown>;
  if (typeof k.correctText === 'string' && k.correctText) return k.correctText;
  if (Array.isArray(k.correctTexts)) return (k.correctTexts as string[]).join(', ');
  if (Array.isArray(k.acceptedAnswers)) return (k.acceptedAnswers as string[]).join(' / ');
  if (typeof k.sampleAnswer === 'string') return k.sampleAnswer;
  if (typeof k.optionId === 'string') {
    return q.options.find((o) => o.id === k.optionId)?.text ?? k.optionId;
  }
  return '—';
}

export function ChatQuizCard({ quiz, onSendFollowUp }: ChatQuizCardProps) {
  const toast = useToast();
  const path = useAppPath();
  const reduced = useReducedMotion();

  const initialDraft = (quiz.draftAnswers?.answers as Record<string, unknown> | undefined) ?? {};
  const initialElapsed =
    typeof quiz.draftAnswers?.elapsedSeconds === 'number' ? quiz.draftAnswers.elapsedSeconds : 0;

  const [answers, setAnswers] = useState<Record<string, unknown>>(initialDraft);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(initialElapsed);
  const [viewMode, setViewMode] = useState<'all' | 'one'>('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [confirmUnanswered, setConfirmUnanswered] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<PublicQuizAttemptResult | null>(quiz.latestAttempt ?? null);
  const [retryIds, setRetryIds] = useState<Set<string> | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const wrong = new Set<string>();
    for (const r of quiz.latestAttempt?.results ?? []) {
      if (!r.correct) wrong.add(r.questionId);
    }
    return wrong;
  });
  const [savedToStudy, setSavedToStudy] = useState(quiz.savedToStudy);
  const [savingToStudy, setSavingToStudy] = useState(false);
  const [creatingCards, setCreatingCards] = useState(false);
  const [createdDeckId, setCreatedDeckId] = useState<string | null>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeQuestions = useMemo(() => {
    if (!retryIds) return quiz.questions;
    return quiz.questions.filter((q) => retryIds.has(q.id));
  }, [quiz.questions, retryIds]);

  const answeredCount = useMemo(
    () => activeQuestions.filter((q) => isQuestionAnswered(q, answers[q.id])).length,
    [activeQuestions, answers],
  );

  // Elapsed timer while taking quiz
  useEffect(() => {
    if (result) return;
    const id = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [result]);

  // Debounced draft auto-save
  const scheduleDraftSave = useCallback(
    (nextAnswers: Record<string, unknown>, sec: number) => {
      if (result) return;
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
      draftTimerRef.current = setTimeout(() => {
        void saveChatQuizDraft(quiz.id, {
          answers: nextAnswers,
          elapsedSeconds: sec,
        }).catch(() => undefined);
      }, 600);
    },
    [quiz.id, result],
  );

  useEffect(() => {
    return () => {
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    };
  }, []);

  // Track scroll position for floating "scroll down" arrow
  const updateScrollIndicator = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setHasMoreBelow(el.scrollHeight - el.scrollTop - el.clientHeight > 24);
  }, []);

  useEffect(() => {
    updateScrollIndicator();
  }, [activeQuestions.length, viewMode, result, updateScrollIndicator]);

  const setAnswer = (questionId: string, value: unknown) => {
    setConfirmUnanswered(false);
    setAnswers((prev) => {
      const next = { ...prev, [questionId]: value };
      scheduleDraftSave(next, elapsedSeconds);
      return next;
    });
  };

  const toggleMultiOption = (questionId: string, optionId: string) => {
    setConfirmUnanswered(false);
    setAnswers((prev) => {
      const cur = Array.isArray(prev[questionId]) ? (prev[questionId] as string[]) : [];
      const nextList = cur.includes(optionId)
        ? cur.filter((id) => id !== optionId)
        : [...cur, optionId];
      const next = { ...prev, [questionId]: nextList };
      scheduleDraftSave(next, elapsedSeconds);
      return next;
    });
  };

  const handleClear = () => {
    setAnswers({});
    setConfirmUnanswered(false);
    scheduleDraftSave({}, elapsedSeconds);
  };

  const handleSubmit = async (force = false) => {
    if (!force && answeredCount < activeQuestions.length) {
      setConfirmUnanswered(true);
      return;
    }
    setConfirmUnanswered(false);
    setSubmitting(true);
    try {
      const res = await submitChatQuiz(quiz.id, {
        answers,
        durationSeconds: elapsedSeconds,
      });
      setResult(res);
      setRetryIds(null);
      const wrong = new Set<string>();
      for (const r of res.results) {
        if (!r.correct) wrong.add(r.questionId);
      }
      setExpandedIds(wrong);
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not submit quiz',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelfMark = async (questionId: string, isCorrect: boolean) => {
    if (!result) return;
    try {
      const updated = await selfMarkChatQuiz(quiz.id, {
        attemptId: result.attemptId,
        questionId,
        isCorrect,
      });
      setResult(updated);
    } catch {
      toast.show({ kind: 'error', title: 'Could not update mark' });
    }
  };

  const handleRetryWrong = () => {
    if (!result) return;
    const wrong = result.results.filter((r) => !r.correct).map((r) => r.questionId);
    if (wrong.length === 0) return;
    const nextAnswers = { ...answers };
    for (const id of wrong) delete nextAnswers[id];
    setAnswers(nextAnswers);
    setRetryIds(new Set(wrong));
    setResult(null);
    setCurrentIndex(0);
    setElapsedSeconds(0);
  };

  const handleSaveToStudy = async () => {
    setSavingToStudy(true);
    try {
      await saveChatQuizToStudy(quiz.id, quiz.courseId);
      setSavedToStudy(true);
      toast.show({
        kind: 'success',
        title: 'Saved to Study → Quizzes',
        description: 'You can review or retake this quiz anytime in Study.',
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not save quiz',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    } finally {
      setSavingToStudy(false);
    }
  };

  const handleCreateFlashcards = async () => {
    setCreatingCards(true);
    try {
      const res = await createFlashcardsFromMistakes(quiz.id);
      setCreatedDeckId(res.deckId);
      toast.show({
        kind: 'success',
        title: `Created ${res.cardCount} flashcards`,
        description: `Saved deck "${res.title}" in Study → Decks.`,
      });
    } catch (err) {
      toast.show({
        kind: 'error',
        title: 'Could not create flashcards',
        description: err instanceof Error ? err.message : 'Try again.',
      });
    } finally {
      setCreatingCards(false);
    }
  };

  const handleExportPdf = () => {
    const win = window.open('', '_blank', 'width=820,height=900');
    if (!win) {
      window.print();
      return;
    }
    const itemsHtml = result
      ? result.results
          .map(
            (r, i) => `
        <div style="margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid #ddd;">
          <p><strong>${i + 1}. ${r.stem}</strong> — <em>${r.correct ? 'Correct' : 'Incorrect'}</em></p>
          <p>Your answer: ${formatStudentAnswer(quiz.questions[i]!, r.studentAnswer)}<br/>
          Correct answer: ${formatCorrectAnswer(quiz.questions[i]!, r.correctAnswer)}</p>
          <p style="color:#444;font-size:13px;">${r.explanation}</p>
        </div>`,
          )
          .join('')
      : quiz.questions
          .map(
            (q, i) => `
        <div style="margin-bottom:14px;">
          <p><strong>${i + 1}. ${q.stem}</strong></p>
          ${q.options.map((o, oi) => `<div>${OPTION_LETTERS[oi]}. ${o.text}</div>`).join('')}
        </div>`,
          )
          .join('');
    win.document.write(
      `<!doctype html><html><head><title>${quiz.title}</title></head><body style="font-family:system-ui,sans-serif;padding:24px;max-width:740px;margin:auto;"><h1>${quiz.title}</h1>${result ? `<p><strong>Score: ${result.score}/${result.total} (${result.percentage}%)</strong></p>` : ''}${itemsHtml}</body></html>`,
    );
    win.document.close();
    win.focus();
    win.print();
  };

  const handleQuestionKeyDown = (e: React.KeyboardEvent, q: PublicQuizQuestion) => {
    if (q.type !== 'single_choice' && q.type !== 'true_false') return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const keyUpper = e.key.toUpperCase();
    const letterIdx = OPTION_LETTERS.indexOf(keyUpper);
    if (letterIdx >= 0 && q.options[letterIdx]) {
      e.preventDefault();
      setAnswer(q.id, q.options[letterIdx]!.id);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const curIdx = q.options.findIndex((o) => o.id === answers[q.id]);
      const nextIdx =
        e.key === 'ArrowDown'
          ? (curIdx + 1) % q.options.length
          : curIdx <= 0
            ? q.options.length - 1
            : curIdx - 1;
      if (q.options[nextIdx]) setAnswer(q.id, q.options[nextIdx]!.id);
    }
  };

  // RESULTS VIEW
  if (result) {
    const wrongCount = result.results.filter((r) => !r.correct).length;
    return (
      <motion.section
        aria-label={`Quiz results: ${quiz.title}`}
        variants={modalCardVariants}
        initial={reduced ? false : 'initial'}
        animate="animate"
        className="liquid-glass mt-3 w-full overflow-hidden rounded-2xl border border-[rgb(var(--color-input-border))]"
      >
        <div className="space-y-2.5 border-b border-line px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display text-base font-bold text-fg">{quiz.title}</h3>
              <p className="mt-0.5 text-sm font-medium text-muted" aria-live="polite">
                {result.summary}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge
                tone={
                  result.percentage >= 70 ? 'success' : result.percentage >= 50 ? 'yellow' : 'coral'
                }
              >
                {result.score}/{result.total} ({result.percentage}%)
              </Badge>
              {result.durationSeconds !== null ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-muted">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatElapsed(result.durationSeconds)}
                </span>
              ) : null}
            </div>
          </div>
          <AnimatedProgressBar
            percent={result.percentage}
            label="Quiz score percentage"
            className="h-1.5"
            barClassName={
              result.percentage >= 70
                ? 'bg-success'
                : result.percentage >= 50
                  ? 'bg-highlightYellow'
                  : 'bg-accentRedFill'
            }
          />
        </div>

        {/* Weak Topics */}
        {result.weakTopics.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface2/55 px-4 py-2.5 sm:px-5">
            <span className="text-xs font-bold text-fg">Weak topics:</span>
            {result.weakTopics.map((wt) => (
              <span
                key={wt.topic}
                className="inline-flex items-center gap-1.5 rounded-full border border-[rgb(var(--color-input-border))] bg-surface px-2.5 py-0.5 text-xs font-semibold text-fg"
              >
                <span>
                  {wt.topic} ({wt.mistakes}/{wt.total} missed)
                </span>
                {wt.deckId ? (
                  <Link
                    to={path(`/assistant?view=flashcards&deckId=${wt.deckId}`)}
                    className="text-primary-600 hover:underline dark:text-primary-400"
                  >
                    Practise
                  </Link>
                ) : null}
              </span>
            ))}
          </div>
        ) : null}

        {/* Per-question breakdown */}
        <div className="max-h-[28rem] divide-y divide-line overflow-y-auto px-4 sm:px-5">
          {result.results.map((r, idx) => {
            const q =
              quiz.questions.find((item) => item.id === r.questionId) ?? quiz.questions[idx]!;
            const isExpanded = expandedIds.has(r.questionId);
            return (
              <div key={r.questionId} className="py-3.5">
                <button
                  type="button"
                  onClick={() => {
                    setExpandedIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(r.questionId)) next.delete(r.questionId);
                      else next.add(r.questionId);
                      return next;
                    });
                  }}
                  aria-expanded={isExpanded}
                  className="flex w-full items-start justify-between gap-3 text-left"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold',
                          r.correct
                            ? 'bg-successScale-100 text-successScale-700 dark:bg-successScale-900/50 dark:text-success'
                            : 'bg-dangerScale-100 text-danger dark:bg-dangerScale-900/50 dark:text-danger',
                        )}
                      >
                        {r.correct ? (
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{r.correct ? 'Correct' : 'Incorrect'}</span>
                      </span>
                      {r.topic ? (
                        <span className="text-xs font-semibold text-muted">{r.topic}</span>
                      ) : null}
                      {r.sourceRef ? (
                        <span className="text-xs font-medium text-muted">· {r.sourceRef}</span>
                      ) : null}
                    </div>
                    <div className="flex items-start gap-1.5 text-sm font-bold text-fg">
                      <span className="shrink-0">{idx + 1}.</span>
                      <div className="min-w-0 flex-1">
                        <MarkdownContent content={r.stem} />
                      </div>
                    </div>
                  </div>
                  {isExpanded ? (
                    <ChevronUp className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                  )}
                </button>

                {isExpanded ? (
                  <div className="mt-2.5 space-y-2 rounded-xl border border-line bg-surface2/55 p-3 text-sm">
                    <p className="font-medium text-fg">
                      <span className="font-bold">Your answer: </span>
                      {formatStudentAnswer(q, r.studentAnswer)}
                    </p>
                    <p className="font-medium text-fg">
                      <span className="font-bold">Correct answer: </span>
                      {formatCorrectAnswer(q, r.correctAnswer)}
                    </p>
                    <div className="text-muted">
                      <span className="font-bold text-fg">Explanation: </span>
                      <MarkdownContent content={r.explanation} />
                    </div>
                    {r.aiFeedback ? (
                      <p className="text-xs font-medium text-muted">Feedback: {r.aiFeedback}</p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {r.type === 'short_answer' || r.type === 'theory' ? (
                        <>
                          <Button
                            size="sm"
                            variant={r.correct ? 'primary' : 'secondary'}
                            onClick={() => void handleSelfMark(r.questionId, true)}
                          >
                            Mark correct
                          </Button>
                          <Button
                            size="sm"
                            variant={!r.correct ? 'danger' : 'secondary'}
                            onClick={() => void handleSelfMark(r.questionId, false)}
                          >
                            Mark incorrect
                          </Button>
                        </>
                      ) : null}
                      {onSendFollowUp ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            onSendFollowUp(
                              `Explain question ${idx + 1} from "${quiz.title}" step by step: ${r.stem}`,
                            )
                          }
                        >
                          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Explain this question
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* Action buttons footer */}
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 sm:px-5">
          {wrongCount > 0 ? (
            <Button size="sm" variant="primary" pill onClick={handleRetryWrong}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry wrong answers ({wrongCount})
            </Button>
          ) : null}
          {onSendFollowUp ? (
            <>
              <Button
                size="sm"
                variant="secondary"
                pill
                onClick={() =>
                  onSendFollowUp(
                    `Make a new ${quiz.questionCount}-question quiz on ${quiz.topic || quiz.title}`,
                  )
                }
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                New quiz
              </Button>
              <Button
                size="sm"
                variant="secondary"
                pill
                onClick={() => onSendFollowUp('Make it harder')}
              >
                Harder
              </Button>
              <Button
                size="sm"
                variant="secondary"
                pill
                onClick={() => onSendFollowUp('Make it easier')}
              >
                Easier
              </Button>
            </>
          ) : null}
          {wrongCount > 0 ? (
            createdDeckId ? (
              <Button
                size="sm"
                variant="yellow"
                pill
                onClick={() => onSendFollowUp?.('Review my previous flashcards')}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Review flashcards in chat
              </Button>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                pill
                loading={creatingCards}
                onClick={() => void handleCreateFlashcards()}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Make flashcards from mistakes
              </Button>
            )
          ) : null}
          <Button
            size="sm"
            variant={savedToStudy ? 'yellow' : 'secondary'}
            pill
            loading={savingToStudy}
            disabled={savedToStudy}
            onClick={() => void handleSaveToStudy()}
          >
            {savedToStudy ? (
              <BookmarkCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {savedToStudy ? 'Saved to Study' : 'Save to Study'}
          </Button>
          <Button size="sm" variant="secondary" pill onClick={handleExportPdf}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export PDF
          </Button>
        </div>
      </motion.section>
    );
  }

  // TAKING QUIZ VIEW
  const visibleQuestions =
    viewMode === 'one' ? [activeQuestions[currentIndex] ?? activeQuestions[0]!] : activeQuestions;

  return (
    <section
      aria-label={`Interactive quiz: ${quiz.title}`}
      className="liquid-glass relative mt-3 w-full overflow-hidden rounded-2xl border border-[rgb(var(--color-input-border))]"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-display text-base font-bold text-fg">{quiz.title}</h3>
          {quiz.sourceLabel ? (
            <p className="truncate text-xs font-semibold text-muted">Source: {quiz.sourceLabel}</p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <div
            role="group"
            aria-label="Quiz view mode"
            className="inline-flex rounded-lg border border-line bg-surface2/70 p-0.5 text-xs font-semibold"
          >
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={cn(
                'rounded-md px-2 py-1 transition-colors',
                viewMode === 'all' ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg',
              )}
            >
              All questions
            </button>
            <button
              type="button"
              onClick={() => setViewMode('one')}
              className={cn(
                'rounded-md px-2 py-1 transition-colors',
                viewMode === 'one' ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg',
              )}
            >
              One at a time
            </button>
          </div>
          <span
            aria-live="polite"
            className="inline-flex items-center rounded-full border border-[rgb(var(--color-input-border))] bg-surface px-3 py-1 text-xs font-bold text-fg tabular-nums"
          >
            {answeredCount}/{activeQuestions.length} answered
          </span>
        </div>
      </div>

      {/* Questions list */}
      <div
        ref={scrollRef}
        onScroll={updateScrollIndicator}
        className="relative max-h-[30rem] divide-y divide-line overflow-y-auto px-4 sm:px-5"
      >
        {visibleQuestions.map((q, vIdx) => {
          const displayNumber = viewMode === 'one' ? currentIndex + 1 : vIdx + 1;
          const selectedVal = answers[q.id];

          return (
            <motion.div
              key={`${q.id}-${viewMode}`}
              variants={viewMode === 'one' && !reduced ? quizStepVariants : undefined}
              initial={viewMode === 'one' && !reduced ? 'initial' : false}
              animate="animate"
              className="py-4"
            >
              <div className="mb-3 flex items-start gap-2 text-[15px] font-bold leading-snug text-fg">
                <span className="shrink-0">{displayNumber}.</span>
                <div className="min-w-0 flex-1">
                  <MarkdownContent content={q.stem} />
                </div>
              </div>

              {q.type === 'single_choice' || q.type === 'true_false' ? (
                <div
                  role="radiogroup"
                  tabIndex={0}
                  aria-label={`Question ${displayNumber}`}
                  onKeyDown={(e) => handleQuestionKeyDown(e, q)}
                  className="space-y-2 outline-none"
                >
                  {q.options.map((opt, optIdx) => {
                    const selected = selectedVal === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setAnswer(q.id, opt.id)}
                        className={cn(
                          'flex min-h-11 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] transition-colors',
                          selected
                            ? 'border-primary-600 bg-primary-50/90 font-bold text-fg dark:border-primary-400 dark:bg-primary-600/25'
                            : 'border-[rgb(var(--color-input-border))] bg-[rgb(var(--color-input-bg))] font-medium text-fg hover:border-primary-500',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                            selected
                              ? 'border-primary-600 bg-primary-600 dark:border-primary-400 dark:bg-primary-400'
                              : 'border-muted bg-transparent',
                          )}
                        >
                          {selected ? <span className="h-2 w-2 rounded-full bg-onPrimary" /> : null}
                        </span>
                        <span className="shrink-0 text-xs font-bold text-muted">
                          {OPTION_LETTERS[optIdx] ?? ''}
                        </span>
                        <span className="min-w-0 flex-1">
                          <MarkdownContent content={opt.text} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : q.type === 'multi_select' ? (
                <div
                  role="group"
                  aria-label={`Question ${displayNumber} (select all that apply)`}
                  className="space-y-2"
                >
                  {q.options.map((opt, optIdx) => {
                    const chosen = Array.isArray(selectedVal) && selectedVal.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="checkbox"
                        aria-checked={chosen}
                        onClick={() => toggleMultiOption(q.id, opt.id)}
                        className={cn(
                          'flex min-h-11 w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] transition-colors',
                          chosen
                            ? 'border-primary-600 bg-primary-50/90 font-bold text-fg dark:border-primary-400 dark:bg-primary-600/25'
                            : 'border-[rgb(var(--color-input-border))] bg-[rgb(var(--color-input-bg))] font-medium text-fg hover:border-primary-500',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2',
                            chosen
                              ? 'border-primary-600 bg-primary-600 text-onPrimary'
                              : 'border-muted bg-transparent',
                          )}
                        >
                          {chosen ? <Check className="h-3.5 w-3.5" /> : null}
                        </span>
                        <span className="shrink-0 text-xs font-bold text-muted">
                          {OPTION_LETTERS[optIdx] ?? ''}
                        </span>
                        <span className="min-w-0 flex-1">
                          <MarkdownContent content={opt.text} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : q.type === 'fill_blank' ? (
                <input
                  type="text"
                  value={typeof selectedVal === 'string' ? selectedVal : ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Type your answer..."
                  aria-label={`Answer for question ${displayNumber}`}
                  className="h-11 w-full rounded-xl border border-[rgb(var(--color-input-border))] bg-[rgb(var(--color-input-bg))] px-3.5 text-base font-medium text-fg placeholder:text-[rgb(var(--color-placeholder))] focus:border-primary-600 focus:outline-none"
                />
              ) : (
                <textarea
                  rows={3}
                  value={typeof selectedVal === 'string' ? selectedVal : ''}
                  onChange={(e) => setAnswer(q.id, e.target.value)}
                  placeholder="Write your answer..."
                  aria-label={`Answer for question ${displayNumber}`}
                  className="w-full rounded-xl border border-[rgb(var(--color-input-border))] bg-[rgb(var(--color-input-bg))] p-3.5 text-base font-medium text-fg placeholder:text-[rgb(var(--color-placeholder))] focus:border-primary-600 focus:outline-none"
                />
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Floating scroll-down arrow when more questions are below */}
      <AnimatePresence>
        {hasMoreBelow && viewMode === 'all' ? (
          <motion.button
            key="quiz-scroll-down"
            type="button"
            variants={dropdownVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={() => scrollRef.current?.scrollBy({ top: 240, behavior: 'smooth' })}
            aria-label="Scroll down for more questions"
            className="glass-white absolute bottom-16 right-4 z-10 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[rgb(var(--color-input-border))] text-fg shadow-md hover:border-primary-600"
          >
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </motion.button>
        ) : null}
      </AnimatePresence>

      {/* One-at-a-time pagination */}
      {viewMode === 'one' && activeQuestions.length > 1 ? (
        <div className="flex items-center justify-between border-t border-line bg-surface2/45 px-4 py-2 sm:px-5">
          <Button
            size="sm"
            variant="secondary"
            disabled={currentIndex === 0}
            onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            Back
          </Button>
          <span className="text-xs font-bold text-muted tabular-nums">
            Question {currentIndex + 1} of {activeQuestions.length}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={currentIndex >= activeQuestions.length - 1}
            onClick={() => setCurrentIndex((i) => Math.min(activeQuestions.length - 1, i + 1))}
          >
            Next
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ) : null}

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 sm:px-5">
        {confirmUnanswered ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-fg">
              {activeQuestions.length - answeredCount} unanswered question(s). Submit anyway?
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setConfirmUnanswered(false)}>
                Keep answering
              </Button>
              <Button
                size="sm"
                variant="primary"
                pill
                loading={submitting}
                onClick={() => void handleSubmit(true)}
              >
                Submit anyway
              </Button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={handleClear}
              disabled={answeredCount === 0}
              className="text-sm font-semibold text-muted underline-offset-2 hover:text-fg hover:underline disabled:opacity-40"
            >
              Clear
            </button>
            <Button
              size="md"
              variant="primary"
              pill
              loading={submitting}
              onClick={() => void handleSubmit(false)}
            >
              Submit answers
            </Button>
          </>
        )}
      </div>
    </section>
  );
}
