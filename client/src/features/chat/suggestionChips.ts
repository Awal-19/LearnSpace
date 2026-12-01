export type AttachmentCategory = 'image_question' | 'past_paper' | 'slides_notes' | 'other';

export interface SuggestionChip {
  id: string;
  label: string;
  /** Prompt text to send (or prefill when `prefillOnly` is true). */
  prompt: string;
  /** If true, populates/focuses the composer input instead of sending immediately. */
  prefillOnly?: boolean;
}

export interface ClassifiableAttachment {
  originalName: string;
  mimeType: string;
  kind: 'image' | 'document';
}

const PAST_PAPER_RE =
  /\b(past[\s_-]?paper|exam|wassce|bece|novdec|mock|quiz|test|questions?|midterm|final|paper[\s_-]?\d+)\b/i;

const SLIDES_NOTES_RE =
  /\b(slides?|lectures?|notes?|chapters?|topics?|handouts?|week[\s_-]?\d+|module[\s_-]?\d+|unit[\s_-]?\d+|summary|outline)\b/i;

/**
 * Classifies a single attachment into one of the four AWAL suggestion-chip categories.
 */
export function classifyAttachment(att: ClassifiableAttachment): AttachmentCategory {
  if (att.kind === 'image' || att.mimeType.startsWith('image/')) {
    return 'image_question';
  }

  const name = (att.originalName || '').replace(/[_-]+/g, ' ');
  const isPptx =
    att.mimeType.includes('presentation') ||
    att.mimeType.includes('powerpoint') ||
    /\.pptx?$/i.test(name);

  if (PAST_PAPER_RE.test(name)) {
    return 'past_paper';
  }
  if (isPptx || SLIDES_NOTES_RE.test(name)) {
    return 'slides_notes';
  }
  return 'other';
}

const CHIPS_BY_CATEGORY: Record<AttachmentCategory, SuggestionChip[]> = {
  image_question: [
    {
      id: 'solve',
      label: 'Solve it',
      prompt: 'Solve the question in this image clearly, showing the working and final answer.',
    },
    {
      id: 'explain_solve',
      label: 'Explain how to solve it',
      prompt: 'Explain step by step how to solve the question in this image.',
    },
    {
      id: 'check_working',
      label: 'Check my working',
      prompt: 'Check my working in this image and point out any mistakes or missing steps.',
    },
    {
      id: 'extract_text',
      label: 'Extract the text',
      prompt: 'Extract the exact text from this image without adding commentary.',
    },
    {
      id: 'similar_questions',
      label: 'Make similar practice questions',
      prompt: 'Create 3 similar practice questions based on the question in this image.',
    },
  ],
  past_paper: [
    {
      id: 'answer_all',
      label: 'Answer all questions',
      prompt: 'Answer all the questions in this paper clearly and concisely.',
    },
    {
      id: 'answer_specific',
      label: 'Answer specific questions',
      prompt: 'Answer ',
      prefillOnly: true,
    },
    {
      id: 'marking_scheme',
      label: 'Give marking-scheme style answers',
      prompt: 'Provide concise, marking-scheme style answers for the questions in this paper.',
    },
    {
      id: 'list_questions',
      label: 'List the questions',
      prompt: 'List the questions in this paper without answering them.',
    },
  ],
  slides_notes: [
    {
      id: 'summarise',
      label: 'Summarise',
      prompt: 'Summarise this material concisely.',
    },
    {
      id: 'key_points',
      label: 'Key points',
      prompt: 'List the key points from this material.',
    },
    {
      id: 'make_quiz',
      label: 'Make a quiz',
      prompt:
        'Make a short quiz from this material. Ask me how many questions and what type I want if needed.',
    },
    {
      id: 'make_flashcards',
      label: 'Make flashcards',
      prompt: 'Make 8 concise flashcards (front and back) from this material.',
    },
    {
      id: 'explain_section',
      label: 'Explain a section',
      prompt: 'Explain ',
      prefillOnly: true,
    },
    {
      id: 'ask_about',
      label: 'Answer my question about it',
      prompt: '',
      prefillOnly: true,
    },
  ],
  other: [
    {
      id: 'summarise',
      label: 'Summarise',
      prompt: 'Summarise this file concisely.',
    },
    {
      id: 'extract_text',
      label: 'Extract the text',
      prompt: 'Extract the text from this file cleanly.',
    },
    {
      id: 'ask_about',
      label: 'Ask a question about it',
      prompt: '',
      prefillOnly: true,
    },
  ],
};

/**
 * Returns the suggestion chips for a set of uploaded attachments.
 */
export function getSuggestionChipsForAttachments(
  attachments: ClassifiableAttachment[],
): SuggestionChip[] {
  const primary = attachments[0];
  if (!primary) return [];
  return CHIPS_BY_CATEGORY[classifyAttachment(primary)];
}

/**
 * Post-answer follow-up chips shown compactly below the latest completed assistant message.
 */
export const FOLLOW_UP_CHIPS: Array<{ id: string; label: string; prompt: string }> = [
  { id: 'shorter', label: 'Shorter', prompt: 'Make your previous answer shorter.' },
  {
    id: 'more_detail',
    label: 'More detail',
    prompt: 'Explain your previous answer in more detail.',
  },
  {
    id: 'make_quiz',
    label: 'Make a quiz',
    prompt: 'Make a 5-question quiz based on this.',
  },
];
