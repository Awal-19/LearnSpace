import { act, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as dictationApi from './dictationApi';
import { DictationStatusBar } from './DictationControls';
import {
  applyMathsDictation,
  applySpokenPunctuation,
  DEFAULT_DICTATION_LANGUAGE,
  getWhisperLanguageCode,
  insertAtCursor,
  mergeTranscriptSegment,
} from './mathsDictation';
import { useDictation } from './useDictation';

describe('mathsDictation & transcript helpers', () => {
  it('applies spoken punctuation keywords', () => {
    expect(
      applySpokenPunctuation('Hello world comma how are you question mark new line Next'),
    ).toBe('Hello world, how are you?\nNext');
  });

  it('converts spoken maths phrases into readable expressions', () => {
    expect(applyMathsDictation('x squared plus two x equals eight')).toBe('x^2 + 2x = 8');
    expect(applyMathsDictation('square root of x minus three greater than zero')).toBe(
      'sqrt(x) - 3 > 0',
    );
  });

  it('deduplicates repeated/overlapping transcript segments', () => {
    expect(mergeTranscriptSegment('Solve x squared', 'Solve x squared')).toBe('Solve x squared');
    expect(mergeTranscriptSegment('Solve the equation', 'the equation for x')).toBe(
      'Solve the equation for x',
    );
  });

  it('inserts dictated text at cursor position without erasing existing text', () => {
    const res = insertAtCursor('Hello world', 'my', 6, 6);
    expect(res.nextValue).toBe('Hello my world');
  });

  it('defaults dictation language to auto-detect and migrates legacy EN-GH preferences', () => {
    expect(DEFAULT_DICTATION_LANGUAGE).toBe('auto');
    expect(getWhisperLanguageCode('auto')).toBe('auto');
    expect(getWhisperLanguageCode('')).toBe('auto');

    window.localStorage.setItem(
      'learnspace:dictation-prefs',
      JSON.stringify({ language: 'en-GH', highAccuracy: false }),
    );
    const migrated = dictationApi.loadDictationPreferences();
    expect(migrated.language).toBe('auto');
    expect(migrated.highAccuracy).toBe(true);
    window.localStorage.removeItem('learnspace:dictation-prefs');
  });
});

describe('DictationStatusBar', () => {
  it('renders cleanly when idle with no fixed Voice: EN-GH label or language selector', () => {
    const { result } = renderHook(() => useDictation({ value: '', onChange: vi.fn() }));
    const { container } = render(<DictationStatusBar dictation={result.current} />);
    expect(container.textContent).not.toMatch(/Voice:\s*EN-GH/i);
    expect(container.textContent).toBe('');
  });
});

describe('useDictation hook', () => {
  let latestInstance: {
    onresult: ((e: unknown) => void) | null;
    onerror: ((e: unknown) => void) | null;
    onend: (() => void) | null;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    abort: ReturnType<typeof vi.fn>;
  } | null = null;

  beforeEach(() => {
    window.localStorage.setItem('learnspace:mic-explained', '1');
    Object.defineProperty(window, 'isSecureContext', { value: true, configurable: true });

    const instance = {
      continuous: false,
      interimResults: false,
      lang: '',
      onresult: null as ((e: unknown) => void) | null,
      onerror: null as ((e: unknown) => void) | null,
      onend: null as (() => void) | null,
      start: vi.fn(),
      stop: vi.fn(() => {
        instance.onend?.();
      }),
      abort: vi.fn(),
    };
    latestInstance = instance;

    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = function MockSR() {
      return instance;
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: vi.fn() }],
        }),
      },
      configurable: true,
    });
  });

  afterEach(() => {
    latestInstance = null;
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  });

  it('starts, commits deduplicated speech, stops, and cancels restoring pre-dictation text', async () => {
    let current = 'Initial: ';
    const onChange = vi.fn((next: string) => {
      current = next;
    });

    const { result, rerender } = renderHook(({ val }) => useDictation({ value: val, onChange }), {
      initialProps: { val: current },
    });

    await act(async () => {
      await result.current.start();
    });

    expect(result.current.status).toBe('listening');
    expect(latestInstance?.start).toHaveBeenCalled();

    act(() => {
      latestInstance?.onresult?.({
        resultIndex: 0,
        results: {
          length: 1,
          0: { isFinal: true, length: 1, 0: { transcript: 'x squared plus two x equals eight' } },
        },
      });
    });
    rerender({ val: current });
    expect(current).toBe('Initial: x^2 + 2x = 8');

    act(() => {
      result.current.cancel();
    });
    rerender({ val: current });
    expect(result.current.status).toBe('idle');
    expect(current).toBe('Initial: ');
  });

  it('uses automatic multilingual server transcription and preserves non-English transcripts verbatim', async () => {
    const transcribeSpy = vi.spyOn(dictationApi, 'transcribeAudio').mockResolvedValueOnce({
      text: "C'est plus grand que deux",
      language: 'fr',
      detectedLanguage: 'fr',
      duration: 2,
    });

    class MockMediaRecorder {
      mimeType = 'audio/webm';
      state: 'inactive' | 'recording' = 'inactive';
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      static isTypeSupported = () => true;
      start() {
        this.state = 'recording';
        this.ondataavailable?.({ data: new Blob(['audio-bytes'], { type: 'audio/webm' }) });
      }
      stop() {
        this.state = 'inactive';
        this.onstop?.();
      }
    }

    const originalMediaRecorder = (globalThis as { MediaRecorder?: unknown }).MediaRecorder;
    (globalThis as { MediaRecorder?: unknown }).MediaRecorder = MockMediaRecorder;

    try {
      let current = '';
      const onChange = vi.fn((next: string) => {
        current = next;
      });
      const { result } = renderHook(({ val }) => useDictation({ value: val, onChange }), {
        initialProps: { val: current },
      });

      await act(async () => {
        await result.current.start();
      });
      expect(result.current.engine).toBe('server');
      expect(result.current.status).toBe('listening');

      await act(async () => {
        result.current.stop();
        await Promise.resolve();
      });

      expect(transcribeSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          language: 'auto',
        }),
      );
      // French word "plus" must NOT be rewritten into "+" by English maths dictation
      expect(current).toBe("C'est plus grand que deux");
      expect(result.current.detectedLanguage).toBe('fr');
    } finally {
      transcribeSpy.mockRestore();
      if (originalMediaRecorder === undefined) {
        delete (globalThis as { MediaRecorder?: unknown }).MediaRecorder;
      } else {
        (globalThis as { MediaRecorder?: unknown }).MediaRecorder = originalMediaRecorder;
      }
    }
  });
});
