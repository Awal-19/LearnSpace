import { describe, expect, it } from 'vitest';
import {
  createThinkingStreamFilter,
  stripInternalReasoning,
} from '../../src/modules/ai/reasoningSanitizer';

describe('reasoningSanitizer', () => {
  it('strips <think> and <thought> blocks including split streaming chunks', () => {
    const filter = createThinkingStreamFilter();
    const chunks = [
      '<thi',
      'nk>Let me plan what to say. I will blank Builder.</th',
      'ink>\n1. _____ constructs complex objects step by step.\n',
    ];
    let streamed = '';
    for (const c of chunks) {
      streamed += filter.push(c);
    }
    streamed += filter.flush();

    expect(streamed.trim()).toBe('1. _____ constructs complex objects step by step.');
  });

  it('strips inline chain-of-thought drafting monologue like screenshot leak', () => {
    const leaky =
      '8. Builder (Creational): Constructs complex objects step by step. → ✓ (or "without specifying its class"). I\'ll blank "complex" maybe. Let\'s keep it simple: "_____: Constructs complex objects step by step." Actually, the user wants fill-in questions, so likely they need to supply the term. Let me restructure all 20.\n9. Prototype: Clones existing objects.';
    const cleaned = stripInternalReasoning(leaky);
    expect(cleaned).not.toContain("I'll blank");
    expect(cleaned).not.toContain("Let's keep it simple");
    expect(cleaned).not.toContain('Actually, the user wants');
    expect(cleaned).not.toContain('Let me restructure');
    expect(cleaned).toContain('8. Builder (Creational): Constructs complex objects step by step.');
    expect(cleaned).toContain('9. Prototype: Clones existing objects.');
  });

  it('strips leading **Thinking** preamble before **Answer**', () => {
    const raw =
      '**Thinking**\n- Restate problem\n- Step 1\n\n**Answer**\nThe derivative of $x^2$ is $2x$.';
    expect(stripInternalReasoning(raw)).toBe('The derivative of $x^2$ is $2x$.');
  });

  it('preserves normal student-facing text untouched', () => {
    const normal =
      '1. _____ is the powerhouse of the cell.\n2. Osmosis moves water across a membrane.';
    expect(stripInternalReasoning(normal)).toBe(normal);
  });
});
