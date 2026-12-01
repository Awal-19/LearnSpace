import { z } from 'zod';
import type { LLMProvider, TokenUsage } from '../../lib/llm/provider';
import { stripInternalReasoning } from './reasoningSanitizer';

export type StructuredTaskKind = 'fill_in_blank' | 'quiz' | 'flashcards' | 'list';

export interface StructuredCountRequest {
  kind: StructuredTaskKind;
  count: number;
  wantsAnswers: boolean;
}

/**
 * Detects whether the user's message asks for a quiz, flashcards, fill-in-the-blank set,
 * or numbered list with an explicit item count (between 2 and 50).
 */
export function detectStructuredCountRequest(content: string): StructuredCountRequest | null {
  const text = content.trim();
  if (!text) return null;

  const wantsAnswers = /\b(with\s+answers?|answer\s+key|include\s+answers?|solutions?)\b/i.test(
    text,
  );

  // Match explicit count + target type, or follow-up "make it 10"
  const fillMatch =
    /\b(\d{1,2})\s+(?:[a-z-]+\s+){0,2}fill[\s-]+in[\s-]+(?:the[\s-]+)?blanks?\b/i.exec(text);
  if (fillMatch?.[1]) {
    const count = Number(fillMatch[1]);
    if (count >= 2 && count <= 50) {
      return { kind: 'fill_in_blank', count, wantsAnswers };
    }
  }

  const flashMatch = /\b(\d{1,2})\s+(?:[a-z-]+\s+){0,2}flashcards?\b/i.exec(text);
  if (flashMatch?.[1]) {
    const count = Number(flashMatch[1]);
    if (count >= 2 && count <= 50) {
      return { kind: 'flashcards', count, wantsAnswers };
    }
  }

  const quizMatch =
    /\b(\d{1,2})\s+(?:[a-z-]+\s+){0,2}(?:questions?|mcq|multiple[\s-]+choice|practice\s+questions?|quiz\s+questions?)\b/i.exec(
      text,
    );
  if (quizMatch?.[1]) {
    const count = Number(quizMatch[1]);
    if (count >= 2 && count <= 50) {
      return { kind: 'quiz', count, wantsAnswers };
    }
  }

  const followUpCountMatch = /^(?:make\s+it|give\s+me|reduce\s+to|change\s+to)\s+(\d{1,2})\b/i.exec(
    text,
  );
  if (followUpCountMatch?.[1]) {
    const count = Number(followUpCountMatch[1]);
    if (count >= 2 && count <= 50) {
      return { kind: 'quiz', count, wantsAnswers };
    }
  }

  const listMatch =
    /\b(?:list|give\s+me)\s+(\d{1,2})\s+(?:key\s+points?|points?|items?|facts?|examples?|reasons?|steps?)\b/i.exec(
      text,
    );
  if (listMatch?.[1]) {
    const count = Number(listMatch[1]);
    if (count >= 2 && count <= 50) {
      return { kind: 'list', count, wantsAnswers };
    }
  }

  return null;
}

const structuredItemSchema = z.object({
  prompt: z.string().trim().min(1),
  answer: z.string().trim().optional(),
  options: z.array(z.string().trim().min(1)).optional(),
});

const structuredOutputSchema = z.object({
  items: z.array(structuredItemSchema),
});

export type StructuredOutput = z.infer<typeof structuredOutputSchema>;

function extractJsonObject(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const slice = start !== -1 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  return JSON.parse(slice);
}

/**
 * Validates that a parsed structured output has the exact requested item count.
 */
export function validateStructuredCount(
  raw: unknown,
  expectedCount: number,
): { ok: true; data: StructuredOutput } | { ok: false; error: string } {
  const parsed = structuredOutputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: 'Output did not match { items: [...] } schema' };
  }
  if (parsed.data.items.length !== expectedCount) {
    return {
      ok: false,
      error: `Expected exactly ${expectedCount} items, got ${parsed.data.items.length}`,
    };
  }
  return { ok: true, data: parsed.data };
}

/**
 * Formats validated structured items into clean Markdown without any deliberation text.
 */
export function formatStructuredItems(data: StructuredOutput, req: StructuredCountRequest): string {
  if (req.kind === 'flashcards') {
    return data.items
      .map(
        (item, idx) =>
          `${idx + 1}. **Front:** ${stripInternalReasoning(item.prompt)}\n   **Back:** ${stripInternalReasoning(item.answer ?? '')}`,
      )
      .join('\n\n');
  }

  const lines = data.items.map((item, idx) => {
    let prompt = stripInternalReasoning(item.prompt);
    if (req.kind === 'fill_in_blank' && !prompt.includes('______')) {
      prompt = prompt.replace(/_{2,}/g, '______');
    }
    const opts =
      item.options && item.options.length > 0
        ? '\n' + item.options.map((o, i) => `   ${String.fromCharCode(65 + i)}. ${o}`).join('\n')
        : '';
    return `${idx + 1}. ${prompt}${opts}`;
  });

  if (req.wantsAnswers) {
    const answers = data.items
      .map((item, idx) => `${idx + 1}. ${stripInternalReasoning(item.answer ?? '')}`)
      .filter((line) => !line.endsWith('. '));
    if (answers.length > 0) {
      lines.push('', '**Answer Key**', ...answers);
    }
  }

  return lines.join('\n');
}

/**
 * Calls the LLM to produce a JSON list with an exact item count, validating and retrying once
 * if the count or schema is wrong.
 */
export async function generateStructuredCountResponse(
  llm: LLMProvider,
  opts: {
    userPrompt: string;
    contextText: string;
    systemPrompt: string;
    req: StructuredCountRequest;
    signal?: AbortSignal;
  },
): Promise<{ formatted: string; usage?: TokenUsage }> {
  const { req } = opts;
  const blankRule =
    req.kind === 'fill_in_blank' ? 'Use exactly six underscores ______ for each blank.' : '';
  const schemaInstruction = `Return ONLY valid JSON matching: {"items":[{"prompt":"...","answer":"..."}]}.
Rules:
- "items" MUST contain EXACTLY ${req.count} items.
- Do NOT include numbering prefixes like "1." inside "prompt".
- ${blankRule}
- No introduction, no commentary, no internal thinking.`;

  const basePrompt = `${opts.contextText ? `${opts.contextText}\n\n` : ''}User request: ${opts.userPrompt}\n\n${schemaInstruction}`;

  let lastErr = '';
  let lastUsage: TokenUsage | undefined;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prompt =
      attempt === 0
        ? basePrompt
        : `${basePrompt}\n\nPrevious attempt failed validation (${lastErr}). Return valid JSON with EXACTLY ${req.count} items.`;

    const res = await llm.generateText(prompt, {
      systemPrompt: opts.systemPrompt,
      responseMimeType: 'application/json',
      temperature: 0.2,
      maxOutputTokens: 4096,
      signal: opts.signal,
    });
    lastUsage = res.usage;

    try {
      const json = extractJsonObject(res.text);
      const checked = validateStructuredCount(json, req.count);
      if (checked.ok) {
        return {
          formatted: formatStructuredItems(checked.data, req),
          usage: lastUsage,
        };
      }
      lastErr = checked.error;
    } catch {
      lastErr = 'Invalid JSON';
    }
  }

  // Fallback if both JSON attempts failed: return empty so caller can fall back to normal stream
  return { formatted: '', usage: lastUsage };
}
