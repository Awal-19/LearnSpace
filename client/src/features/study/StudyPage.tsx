import { CheckCircle2, Layers } from 'lucide-react';
import { useState } from 'react';
import { useInRouterContext, useSearchParams } from 'react-router-dom';
import { DecksTab } from './DecksTab';
import { QuizzesTab } from './QuizzesTab';

function StudyPageContent({
  tab,
  onTabChange,
  initialDeckId,
}: {
  tab: 'decks' | 'quizzes';
  onTabChange: (next: 'decks' | 'quizzes') => void;
  initialDeckId: string | null;
}) {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="study-hero-warm specular-rim flex flex-col gap-4 rounded-[24px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-onPrimary/20 text-onPrimary ring-1 ring-onPrimary/35 shadow-sm dark:bg-highlightYellow dark:text-onYellow dark:ring-0">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-onPrimary dark:text-fg">
              Study Tools
            </h1>
            <p className="mt-0.5 text-sm text-onPrimary/90 dark:text-muted">
              Master concepts with spaced-repetition flashcards and interactive practice quizzes.
            </p>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Study tools"
          className="inline-flex w-fit rounded-full bg-onPrimary/20 p-1 ring-1 ring-onPrimary/30 backdrop-blur-sm dark:bg-surface2/80 dark:ring-line/60"
        >
          {(
            [
              { id: 'decks', label: 'Flashcards', icon: Layers },
              { id: 'quizzes', label: 'Quizzes', icon: CheckCircle2 },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onTabChange(item.id)}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition-all duration-base ease-soft ${
                  active
                    ? 'bg-surface text-primary-950 shadow-sm dark:text-primary-400'
                    : 'text-onPrimary hover:bg-onPrimary/15 dark:text-muted dark:hover:text-fg'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      <div role="tabpanel">
        {tab === 'decks' ? <DecksTab initialDeckId={initialDeckId} /> : <QuizzesTab />}
      </div>
    </div>
  );
}

function StudyPageWithRouter() {
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const tab: 'decks' | 'quizzes' = rawTab === 'quizzes' ? 'quizzes' : 'decks';
  const deckIdParam = searchParams.get('deckId');

  const handleTabChange = (next: 'decks' | 'quizzes') => {
    const updated = new URLSearchParams(searchParams);
    updated.set('tab', next);
    if (next === 'quizzes') updated.delete('deckId');
    setSearchParams(updated, { replace: true });
  };

  return <StudyPageContent tab={tab} onTabChange={handleTabChange} initialDeckId={deckIdParam} />;
}

function StudyPageStandalone() {
  const [tab, setTab] = useState<'decks' | 'quizzes'>('decks');
  return <StudyPageContent tab={tab} onTabChange={setTab} initialDeckId={null} />;
}

export function StudyPage() {
  return useInRouterContext() ? <StudyPageWithRouter /> : <StudyPageStandalone />;
}
