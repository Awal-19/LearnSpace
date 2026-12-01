const THINKING_TAG_OPEN = /<(?:think|thinking|thought)>/i;
const THINKING_TAG_CLOSE = /<\/(?:think|thinking|thought)>/i;

const SELF_TALK_PATTERNS: RegExp[] = [
  /<(?:think|thinking|thought)>/i,
  /^\s*(?:\*\*Thinking\*\*|#{1,3}\s*Thinking\b)/im,
  /(?:^|[\n.!?]\s*|\(\s*)Actually,\s+/i,
  /(?:^|[\n.!?]\s*)Wait,\s*(?:the user|let(?:'s| me)|no,|actually)/i,
  /(?:^|[\n.!?]\s*)Hmm[,.\s]/i,
  /(?:^|[\n.!?]\s*)Let\s+me\s+(?:think|check|restructure|see|keep|blank|re-?read|adjust|redo|rewrite|verify|make)\b/i,
  /(?:^|[\n.!?]\s*)Let's\s+(?:keep it simple|see|check|restructure|think|try|do)\b/i,
  /(?:^|[\n.!?]\s*)I(?:'ll| will)\s+(?:do|blank|make\s+the|just|restructure|check|try|use|keep|write)\b/i,
  /\s*→\s*(?:✓|but\s+(?:the\s+)?(?:PDF|text|image|doc)\b|blank:)/i,
];

/**
 * Detects whether an AI response contains internal deliberation, planning text, or self-talk
 * at the start or middle of the answer.
 */
export function detectSelfTalk(text: string): { detected: boolean; matches: string[] } {
  if (!text) return { detected: false, matches: [] };
  const matches: string[] = [];
  for (const pattern of SELF_TALK_PATTERNS) {
    const m = pattern.exec(text);
    if (m) {
      matches.push(m[0].trim());
    }
  }
  return { detected: matches.length > 0, matches };
}

/**
 * Strips XML thinking blocks (`<think>...</think>`, `<thought>...</thought>`, `<thinking>...</thinking>`),
 * leading `**Thinking**` working preambles, and inline chain-of-thought drafting monologue
 * so only the clean user-facing answer remains.
 */
export function stripInternalReasoning(raw: string): string {
  if (!raw) return '';

  let text = raw
    // Complete XML thinking/thought blocks
    .replace(/<(?:think|thinking|thought)>[\s\S]*?<\/(?:think|thinking|thought)>/gi, '')
    // Unclosed trailing thinking block (if stream ended/aborted mid-tag)
    .replace(/<(?:think|thinking|thought)>[\s\S]*$/gi, '');

  // Strip explicit "**Thinking** ... **Answer**" preamble if a model still emits one
  text = text.replace(
    /^\s*(?:\*\*Thinking\*\*|#{1,3}\s*Thinking\b)[\s\S]*?(?=(?:\*\*Answer\*\*|#{1,3}\s*Answer\b))/i,
    '',
  );
  text = text.replace(/^\s*(?:\*\*Answer\*\*|#{1,3}\s*Answer\b)\s*:?\s*/i, '');

  // Strip inline chain-of-thought drafting monologue leaks
  text = stripInlineMonologue(text);

  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripInlineMonologue(text: string): string {
  return (
    text
      // Drafting self-correction arrows (e.g. ". → ✓ (...)" or "→ but PDF doesn't have that.")
      .replace(/\s*→\s*✓[^.\n]*(?:\([^)]*\))?\.?/gi, '')
      .replace(/\s*→\s*but\s+(?:the\s+)?(?:PDF|text|image|doc)\b[^.\n]*\.?/gi, '')
      .replace(/\s*→\s*blank:[^.\n]*\.?/gi, '')
      // First-person AI drafting / planning self-talk
      .replace(
        /\bI(?:'ll| will)\s+(?:do|blank|just:|make\s+the\s+(?:blank|question)|restructure|keep\s+it|try\s+to)\b[^.\n]*(?:[.)]|$)/gi,
        '',
      )
      .replace(
        /\bLet(?:'s| me)\s+(?:keep it simple|restructure|think|check|re-?read|adjust|redo)\b[^.\n]*(?:[:.)]|$)/gi,
        '',
      )
      .replace(/\bActually,\s+(?:the user|let(?:'s| me)|I\b)[^.\n]*(?:[.)]|$)/gi, '')
      .replace(/\bso likely they need to\b[^.\n]*(?:[.)]|$)/gi, '')
      .replace(/\bWait,\s+(?:the user|let(?:'s| me)|no,|actually)\b[^.\n]*(?:[.)]|$)/gi, '')
      .replace(/(?:^|\n)\s*Hmm[,.\s][^\n]*/gi, '')
      // Stray empty arrow/parenthesis leftovers
      .replace(/\s*→\s*(?=\n|$)/g, '')
      .replace(/ {2,}/g, ' ')
  );
}

/**
 * Stateful streaming filter that suppresses `<think>` / `<thinking>` / `<thought>` blocks
 * across chunk boundaries and cleans inline monologue at line boundaries before emitting deltas.
 */
export function createThinkingStreamFilter() {
  let inTag = false;
  let tagBuf = '';
  let lineBuf = '';

  function filterXmlTags(chunk: string, isFinal: boolean): string {
    tagBuf += chunk;
    let out = '';

    while (tagBuf.length > 0) {
      if (inTag) {
        const closeMatch = THINKING_TAG_CLOSE.exec(tagBuf);
        if (closeMatch) {
          tagBuf = tagBuf.slice(closeMatch.index + closeMatch[0].length);
          inTag = false;
          continue;
        }
        if (!isFinal && tagBuf.length > 16) {
          tagBuf = tagBuf.slice(-16);
        } else if (isFinal) {
          tagBuf = '';
        }
        break;
      }

      const openMatch = THINKING_TAG_OPEN.exec(tagBuf);
      if (openMatch) {
        out += tagBuf.slice(0, openMatch.index);
        tagBuf = tagBuf.slice(openMatch.index + openMatch[0].length);
        inTag = true;
        continue;
      }

      if (!isFinal) {
        const lastLt = tagBuf.lastIndexOf('<');
        if (lastLt !== -1 && tagBuf.length - lastLt < 12) {
          out += tagBuf.slice(0, lastLt);
          tagBuf = tagBuf.slice(lastLt);
          break;
        }
      }

      out += tagBuf;
      tagBuf = '';
    }

    return out;
  }

  return {
    push(delta: string): string {
      const cleanTags = filterXmlTags(delta, false);
      if (!cleanTags) return '';
      lineBuf += cleanTags;

      const lastNewline = lineBuf.lastIndexOf('\n');
      if (lastNewline === -1) {
        return '';
      }
      const completeLines = lineBuf.slice(0, lastNewline + 1);
      lineBuf = lineBuf.slice(lastNewline + 1);
      return stripInlineMonologue(completeLines);
    },

    flush(): string {
      const tail = filterXmlTags('', true);
      lineBuf += tail;
      const finalOut = stripInlineMonologue(lineBuf);
      lineBuf = '';
      return finalOut;
    },
  };
}
