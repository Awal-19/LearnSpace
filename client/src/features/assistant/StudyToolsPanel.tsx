import {
  AlertCircle,
  BookOpen,
  CheckSquare,
  ClipboardCheck,
  FileText,
  HelpCircle,
  Layers,
  Lightbulb,
  PenTool,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { AnimatePresence, Badge, Button, Input, Modal, motion, MOTION_EASE } from '../../design';
import type { StudyDoc } from '../documents/documentsApi';

export type StudyToolId =
  | 'summarise_notes'
  | 'explain_topics'
  | 'generate_flashcards'
  | 'generate_mcq'
  | 'generate_theory'
  | 'create_exam'
  | 'quiz_me'
  | 'mark_answers'
  | 'explain_mistakes';

export interface StudyToolDefinition {
  id: StudyToolId;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof FileText;
}

export const STUDY_TOOLS: StudyToolDefinition[] = [
  {
    id: 'summarise_notes',
    label: 'Summarise Notes',
    shortLabel: 'Summarise',
    description: 'Distill notes or the selected document into crisp key takeaways',
    icon: FileText,
  },
  {
    id: 'explain_topics',
    label: 'Explain Topics',
    shortLabel: 'Explain',
    description: 'Step-by-step plain explanation with examples and analogies',
    icon: Lightbulb,
  },
  {
    id: 'generate_flashcards',
    label: 'Generate Flashcards',
    shortLabel: 'Flashcards',
    description: 'Build an interactive spaced-repetition deck from your document or topic',
    icon: Layers,
  },
  {
    id: 'generate_mcq',
    label: 'Generate Multiple-Choice Questions',
    shortLabel: 'MCQs',
    description: 'Interactive multiple-choice quiz with instant marking & explanations',
    icon: CheckSquare,
  },
  {
    id: 'generate_theory',
    label: 'Generate Theory Questions',
    shortLabel: 'Theory',
    description: 'Written theory questions with AI marking & suggested model answers',
    icon: PenTool,
  },
  {
    id: 'create_exam',
    label: 'Create Practice Examinations',
    shortLabel: 'Practice Exam',
    description: 'Configure question count, types, and difficulty for a full practice exam',
    icon: ClipboardCheck,
  },
  {
    id: 'quiz_me',
    label: 'Quiz Me',
    shortLabel: 'Quiz Me',
    description: 'Quick interactive revision quiz tailored to your current study context',
    icon: HelpCircle,
  },
  {
    id: 'mark_answers',
    label: 'Mark My Answers',
    shortLabel: 'Mark Answers',
    description: 'Submit your written solutions for grading, score, and rubric feedback',
    icon: BookOpen,
  },
  {
    id: 'explain_mistakes',
    label: 'Explain My Mistakes',
    shortLabel: 'Explain Mistakes',
    description: 'Walk through errors step by step so you never miss them again',
    icon: AlertCircle,
  },
];

interface StudyToolsPanelProps {
  open: boolean;
  selectedDocument: StudyDoc | null;
  disabled?: boolean;
  generatingFlashcards?: boolean;
  onClose: () => void;
  onTriggerTool: (toolId: StudyToolId) => void;
}

export function StudyToolsPanel({
  open,
  selectedDocument,
  disabled = false,
  generatingFlashcards = false,
  onClose,
  onTriggerTool,
}: StudyToolsPanelProps) {
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.section
          key="study-tools-panel"
          aria-label="Study Tools"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: MOTION_EASE }}
          className="border-b border-line/70 bg-surface/88 px-4 py-3 backdrop-blur-xl dark:border-onPrimary/12 dark:bg-primary-950/75 sm:px-6"
        >
          <div className="mx-auto max-w-4xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-fg">
                  Study Tools
                </span>
                {selectedDocument && selectedDocument.status === 'ready' ? (
                  <Badge tone="warning">Source: {selectedDocument.title}</Badge>
                ) : (
                  <span className="text-xs text-muted">
                    Works with your selected document or any topic
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close study tools"
                className="rounded-lg p-1 text-muted hover:bg-surface2 hover:text-fg"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {STUDY_TOOLS.map((tool) => {
                const Icon = tool.icon;
                const busy = tool.id === 'generate_flashcards' && generatingFlashcards;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    disabled={disabled || busy}
                    title={tool.description}
                    onClick={() => onTriggerTool(tool.id)}
                    className="group flex items-start gap-2.5 rounded-xl border border-line/80 bg-surface/95 p-2.5 text-left transition-[transform,border-color,box-shadow] duration-fast ease-soft hover:-translate-y-0.5 hover:border-highlightYellow hover:shadow-sm disabled:opacity-50 dark:border-onPrimary/14 dark:bg-surface2/70"
                  >
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-900 text-highlightYellow dark:bg-highlightYellow/20 dark:text-highlightYellow">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-bold text-fg group-hover:text-primary-600 dark:group-hover:text-highlightYellow">
                        {busy ? 'Generating flashcards…' : tool.label}
                      </span>
                      <span className="mt-0.5 block line-clamp-1 text-[11px] text-muted">
                        {tool.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.section>
      ) : null}
    </AnimatePresence>
  );
}

export interface PracticeExamConfig {
  count: number;
  questionType: 'mixed' | 'single_choice' | 'theory' | 'true_false' | 'fill_blank' | 'short_answer';
  difficulty: 'easy' | 'medium' | 'hard';
  topic: string;
}

interface PracticeExamModalProps {
  open: boolean;
  selectedDocument: StudyDoc | null;
  onClose: () => void;
  onStartExam: (config: PracticeExamConfig) => void;
}

export function PracticeExamModal({
  open,
  selectedDocument,
  onClose,
  onStartExam,
}: PracticeExamModalProps) {
  const [count, setCount] = useState(15);
  const [questionType, setQuestionType] = useState<PracticeExamConfig['questionType']>('mixed');
  const [difficulty, setDifficulty] = useState<PracticeExamConfig['difficulty']>('medium');
  const [topic, setTopic] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDocument && !topic.trim()) return;
    onStartExam({
      count,
      questionType,
      difficulty,
      topic: topic.trim(),
    });
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Create Practice Examination">
      <form onSubmit={handleSubmit} className="space-y-4">
        {selectedDocument && selectedDocument.status === 'ready' ? (
          <div className="rounded-xl border border-highlightYellow/60 bg-highlightYellow/15 px-3 py-2.5 text-xs">
            <p className="font-bold text-fg">Selected source document</p>
            <p className="mt-0.5 text-muted">
              {selectedDocument.title} ({selectedDocument.pageCount || 1} page/slide
              {(selectedDocument.pageCount || 1) === 1 ? '' : 's'})
            </p>
          </div>
        ) : null}

        <Input
          id="practice-exam-topic"
          label={
            selectedDocument
              ? 'Specific topic or chapter focus (optional)'
              : 'Subject or topic for this examination'
          }
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          placeholder={
            selectedDocument
              ? 'Leave blank to cover the whole document'
              : 'e.g. Data Structures, Photosynthesis, Macroeconomics'
          }
          required={!selectedDocument}
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="exam-question-count"
              className="mb-1.5 block text-xs font-semibold text-fg"
            >
              Number of questions
            </label>
            <select
              id="exam-question-count"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg focus:border-primary-600 focus:outline-none"
            >
              {[5, 10, 15, 20, 25, 30].map((n) => (
                <option key={n} value={n}>
                  {n} questions
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="exam-difficulty" className="mb-1.5 block text-xs font-semibold text-fg">
              Difficulty
            </label>
            <select
              id="exam-difficulty"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as PracticeExamConfig['difficulty'])}
              className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg focus:border-primary-600 focus:outline-none"
            >
              <option value="easy">Easy (Foundation)</option>
              <option value="medium">Medium (Standard Exam)</option>
              <option value="hard">Hard (Challenging / Distinction)</option>
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="exam-question-type"
            className="mb-1.5 block text-xs font-semibold text-fg"
          >
            Question types
          </label>
          <select
            id="exam-question-type"
            value={questionType}
            onChange={(e) => setQuestionType(e.target.value as PracticeExamConfig['questionType'])}
            className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg focus:border-primary-600 focus:outline-none"
          >
            <option value="mixed">Mixed Exam (MCQs + Theory + Short Answer)</option>
            <option value="single_choice">Multiple-Choice Questions (Objective)</option>
            <option value="theory">Theory / Essay Questions (with marking scheme)</option>
            <option value="short_answer">Short Answer Questions</option>
            <option value="true_false">True / False Questions</option>
            <option value="fill_blank">Fill in the Blank</option>
          </select>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="yellow">
            <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
            Generate Practice Exam
          </Button>
        </div>
      </form>
    </Modal>
  );
}
