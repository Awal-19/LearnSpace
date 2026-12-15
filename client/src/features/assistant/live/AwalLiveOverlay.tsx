import {
  AlertTriangle,
  FileText,
  Hand,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  Badge,
  BrandLogo,
  Button,
  cn,
  motion,
  MOTION_EASE,
  useReducedMotion,
} from '../../../design';
import { MarkdownContent } from '../../chat/MarkdownContent';
import { AWAL_VOICE_PRESETS, type AwalVoicePreset } from './liveVoiceApi';
import { useAwalLiveVoice, type AwalLiveState, type LiveTranscriptItem } from './useAwalLiveVoice';

interface AwalLiveOverlayProps {
  open: boolean;
  conversationId: string | null;
  studyDocument: {
    id: string;
    title: string;
    pageCount: number;
    status: string;
  } | null;
  courseId?: string | null;
  onClose: (resolvedConversationId: string | null) => void;
  onConversationResolved?: (conversationId: string) => void;
  onSessionSaved?: (conversationId: string) => void;
}

const STATE_META: Record<
  AwalLiveState,
  {
    label: string;
    hint: string;
    tone: 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
  }
> = {
  connecting: {
    label: 'Connecting',
    hint: 'Setting up your microphone and live voice session…',
    tone: 'primary',
  },
  listening: {
    label: 'Listening',
    hint: 'Speak naturally — AWAL will respond automatically when you pause.',
    tone: 'success',
  },
  processing: {
    label: 'Processing',
    hint: 'Thinking through your question…',
    tone: 'primary',
  },
  speaking: {
    label: 'Speaking',
    hint: 'Speak anytime or tap Interrupt to jump in.',
    tone: 'warning',
  },
  interrupted: {
    label: 'Interrupted',
    hint: 'Stopped — listening to you now.',
    tone: 'warning',
  },
  reconnecting: {
    label: 'Reconnecting',
    hint: 'Connection interrupted — restoring live audio…',
    tone: 'warning',
  },
  disconnected: {
    label: 'Disconnected',
    hint: 'Voice session ended. Tap Start to reconnect or return to text chat.',
    tone: 'neutral',
  },
  error: {
    label: 'Error',
    hint: 'Could not connect live audio.',
    tone: 'danger',
  },
};

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function VoiceOrb({
  state,
  audioLevel,
  muted,
}: {
  state: AwalLiveState;
  audioLevel: number;
  muted: boolean;
}) {
  const reduced = useReducedMotion();
  const isActive =
    !muted && (state === 'listening' || state === 'speaking' || state === 'processing');
  const scale = reduced ? 1 : 1 + Math.min(0.24, audioLevel * 0.28);
  const ringScale = reduced ? 1 : 1.12 + Math.min(0.32, audioLevel * 0.42);

  const barMultipliers = [0.45, 0.78, 1.0, 0.82, 0.5];

  return (
    <div className="relative flex h-44 w-44 items-center justify-center sm:h-52 sm:w-52">
      {/* Soft reactive outer aura */}
      <motion.div
        aria-hidden="true"
        animate={{
          scale: isActive ? ringScale : 1,
          opacity:
            state === 'error'
              ? 0.25
              : state === 'speaking'
                ? 0.55
                : state === 'listening' && !muted
                  ? 0.35 + audioLevel * 0.35
                  : 0.16,
        }}
        transition={{ duration: 0.14, ease: MOTION_EASE }}
        className={cn(
          'pointer-events-none absolute inset-2 rounded-full blur-2xl',
          state === 'speaking'
            ? 'bg-highlightYellow'
            : state === 'error'
              ? 'bg-dangerFill'
              : state === 'reconnecting' || state === 'interrupted'
                ? 'bg-warning'
                : 'bg-primary-500',
        )}
      />

      {/* Secondary pulse ring */}
      <motion.div
        aria-hidden="true"
        animate={{
          scale: isActive ? 1 + audioLevel * 0.18 : 1,
          opacity: isActive ? 0.5 : 0.2,
        }}
        transition={{ duration: 0.12, ease: MOTION_EASE }}
        className={cn(
          'pointer-events-none absolute inset-4 rounded-full border-2',
          state === 'speaking'
            ? 'border-highlightYellow/75'
            : state === 'error'
              ? 'border-danger/60'
              : 'border-primary-400/55',
        )}
      />

      {/* Core Voice Orb */}
      <motion.div
        animate={{ scale }}
        transition={{ duration: 0.12, ease: MOTION_EASE }}
        className={cn(
          'relative flex h-32 w-32 flex-col items-center justify-center rounded-full border shadow-xl sm:h-36 sm:w-36',
          state === 'speaking'
            ? 'border-highlightYellow bg-primary-900 text-highlightYellow'
            : state === 'error'
              ? 'border-danger/60 bg-danger/15 text-danger'
              : 'border-primary-400/50 bg-primary-950 text-onPrimary dark:border-onPrimary/25',
        )}
      >
        {state === 'connecting' || state === 'processing' || state === 'reconnecting' ? (
          <Loader2 className="h-8 w-8 animate-spin text-highlightYellow" aria-hidden="true" />
        ) : state === 'error' ? (
          <AlertTriangle className="h-8 w-8 text-danger" aria-hidden="true" />
        ) : state === 'disconnected' ? (
          <WifiOff className="h-7 w-7 text-onPrimary/70" aria-hidden="true" />
        ) : muted ? (
          <MicOff className="h-8 w-8 text-onPrimary/75" aria-hidden="true" />
        ) : (
          <div className="flex h-12 items-center gap-1.5" aria-hidden="true">
            {barMultipliers.map((mult, idx) => {
              const barScale = reduced
                ? 0.45
                : Math.max(0.22, Math.min(1, 0.24 + audioLevel * mult * 1.15));
              return (
                <motion.span
                  key={idx}
                  animate={{ scaleY: barScale }}
                  transition={{ duration: 0.1, ease: 'easeOut' }}
                  className={cn(
                    'h-10 w-1.5 origin-center rounded-full',
                    state === 'speaking' ? 'bg-highlightYellow' : 'bg-onPrimary',
                  )}
                />
              );
            })}
          </div>
        )}
      </motion.div>
    </div>
  );
}

function TranscriptBubble({ item }: { item: LiveTranscriptItem }) {
  const isUser = item.role === 'user';
  return (
    <div className={cn('flex flex-col gap-1', isUser ? 'items-end' : 'items-start')}>
      <span className="px-1 text-[11px] font-semibold text-muted">{isUser ? 'You' : 'AWAL'}</span>
      <div
        className={cn(
          'max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm shadow-xs',
          isUser
            ? 'bg-primary-900 font-medium text-onPrimary dark:bg-primary-600'
            : 'border border-line/80 bg-surface text-fg dark:border-onPrimary/14 dark:bg-surface2/80',
        )}
      >
        {isUser ? (
          <p className="leading-relaxed">{item.content}</p>
        ) : (
          <MarkdownContent content={item.content} isStreaming={!item.isFinal} />
        )}
        {item.sources && item.sources.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1 border-t border-line/60 pt-1.5 text-[11px] text-muted">
            {item.sources.slice(0, 3).map((s, idx) => (
              <span
                key={`${s.filename}-${s.section}-${idx}`}
                className="rounded-md bg-surface2 px-1.5 py-0.5 font-medium text-fg"
              >
                {s.filename} (§{s.section})
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AwalLiveOverlay({
  open,
  conversationId,
  studyDocument,
  courseId = null,
  onClose,
  onConversationResolved,
  onSessionSaved,
}: AwalLiveOverlayProps) {
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [transcriptVisible, setTranscriptVisible] = useState(true);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const prevOpenRef = useRef(false);

  const live = useAwalLiveVoice({
    conversationId,
    studyDocumentId: studyDocument?.status === 'ready' ? studyDocument.id : null,
    courseId,
    onConversationResolved,
    onSessionSaved,
  });

  // Automatically start when opened from user click on AWAL Live button
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      void live.start();
    } else if (!open && prevOpenRef.current) {
      void live.endSession();
    }
    prevOpenRef.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep transcript scrolled to newest line
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [live.transcript, live.interimUserText]);

  const handleEndAndReturn = async () => {
    const resolvedId = await live.endSession();
    onClose(resolvedId);
  };

  const meta = STATE_META[live.state];

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="awal-live-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="AWAL Live Voice Conversation"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: MOTION_EASE }}
          className="fixed inset-0 z-50 flex flex-col bg-app/95 backdrop-blur-2xl dark:bg-primary-950/96"
        >
          {/* Top Bar */}
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line/70 bg-surface/80 px-4 py-3 backdrop-blur-xl dark:border-onPrimary/12 dark:bg-primary-950/80 sm:px-6">
            <div className="flex items-center gap-3">
              <BrandLogo variant="lockup" size="sm" badge="LIVE" />
              <Badge tone={meta.tone}>{meta.label}</Badge>
              {live.elapsedSeconds > 0 ? (
                <span className="font-mono text-xs font-semibold text-muted tabular-nums">
                  {formatDuration(live.elapsedSeconds)}
                </span>
              ) : null}
              {live.engine === 'openai_realtime' ? (
                <span className="hidden rounded-full border border-line/80 bg-surface2 px-2 py-0.5 text-[10px] font-semibold text-muted sm:inline-block">
                  WebRTC Speech-to-Speech
                </span>
              ) : live.ttsProvider !== 'browser' ? (
                <span className="hidden rounded-full border border-line/80 bg-surface2 px-2 py-0.5 text-[10px] font-semibold text-muted sm:inline-block">
                  {live.activeVoiceLabel ||
                    (live.ttsProvider === 'deepgram'
                      ? 'Neural Voice · Deepgram'
                      : live.ttsProvider === 'gemini'
                        ? 'Neural Voice · Gemini'
                        : 'Neural Voice · Magpie')}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-2">
              {studyDocument && studyDocument.status === 'ready' ? (
                <span className="hidden items-center gap-1.5 rounded-full border border-highlightYellow/60 bg-highlightYellow/15 px-3 py-1 text-xs font-semibold text-fg md:inline-flex">
                  <FileText className="h-3.5 w-3.5 text-highlightYellowText dark:text-highlightYellow" />
                  <span className="max-w-[200px] truncate">{studyDocument.title}</span>
                </span>
              ) : null}

              <Button
                type="button"
                size="sm"
                variant="secondary"
                pill
                onClick={() => void handleEndAndReturn()}
                className="min-h-[38px] px-3.5 text-xs font-semibold"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                Back to text chat
              </Button>
            </div>
          </header>

          {/* Main Split Body: Voice Orb Stage + Live Transcript */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
            {/* Left / Center Voice Stage */}
            <div className="flex flex-1 flex-col items-center justify-center px-4 py-6 text-center sm:px-8">
              {studyDocument && studyDocument.status === 'ready' ? (
                <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-highlightYellow/60 bg-highlightYellow/15 px-3 py-1 text-xs font-semibold text-fg md:hidden">
                  <FileText className="h-3.5 w-3.5" />
                  <span className="max-w-[220px] truncate">{studyDocument.title}</span>
                </div>
              ) : null}

              <VoiceOrb state={live.state} audioLevel={live.audioLevel} muted={live.muted} />

              <h2 className="mt-4 font-display text-xl font-bold tracking-tight text-fg sm:text-2xl">
                {live.muted && live.state === 'listening' ? 'Microphone muted' : meta.label}
              </h2>
              <p className="mt-1.5 max-w-md text-sm font-medium text-muted">
                {live.muted && live.state === 'listening'
                  ? 'Tap Unmute whenever you are ready to speak.'
                  : meta.hint}
              </p>

              {/* Interim spoken preview while speaking */}
              {live.interimUserText ? (
                <div className="mt-4 max-w-lg rounded-2xl border border-line/80 bg-surface/90 px-4 py-2 text-sm font-medium text-fg shadow-xs dark:bg-surface2/80">
                  “{live.interimUserText}”
                </div>
              ) : null}

              {/* Error Recovery Card */}
              {live.state === 'error' && live.error ? (
                <div
                  role="alert"
                  className="mt-5 w-full max-w-md space-y-2.5 rounded-2xl border border-danger/40 bg-danger/10 p-4 text-left text-sm"
                >
                  <p className="font-bold text-danger">{live.error.message}</p>
                  {live.error.recoverySteps ? (
                    <p className="text-xs leading-relaxed text-fg">{live.error.recoverySteps}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button size="sm" variant="yellow" onClick={() => void live.start()}>
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry connection
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => void handleEndAndReturn()}>
                      Return to text chat
                    </Button>
                  </div>
                </div>
              ) : null}

              {live.state === 'disconnected' ? (
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Button size="md" variant="yellow" pill onClick={() => void live.start()}>
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    Start AWAL Live
                  </Button>
                </div>
              ) : null}

              {/* Mobile transcript toggle */}
              <button
                type="button"
                onClick={() => setTranscriptVisible((v) => !v)}
                className="mt-5 text-xs font-semibold text-primary-600 hover:underline dark:text-highlightYellow lg:hidden"
              >
                {transcriptVisible ? 'Hide live transcript' : 'Show live transcript'} (
                {live.transcript.length})
              </button>
            </div>

            {/* Right Live Transcript Panel */}
            <aside
              aria-label="Live conversation transcript"
              className={cn(
                'flex flex-col border-t border-line/70 bg-surface/75 backdrop-blur-xl dark:border-onPrimary/12 dark:bg-primary-950/75 lg:w-[400px] lg:border-l lg:border-t-0 xl:w-[440px]',
                transcriptVisible ? 'h-[36vh] min-h-[200px] lg:h-auto' : 'hidden lg:flex',
              )}
            >
              <div className="flex items-center justify-between border-b border-line/60 px-4 py-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-fg">
                  Live Transcript
                </span>
                <span className="text-[11px] font-medium text-muted">
                  Saved to your conversation
                </span>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
                {live.transcript.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center py-8 text-center text-xs text-muted">
                    <p className="font-semibold text-fg">Start speaking to AWAL</p>
                    <p className="mt-1 max-w-xs leading-relaxed">
                      {studyDocument && studyDocument.status === 'ready'
                        ? `Try asking: "AWAL, explain the main concepts in ${studyDocument.title}."`
                        : 'Ask any academic question, request a definition, or talk through a tough concept.'}
                    </p>
                  </div>
                ) : (
                  live.transcript.map((item) => <TranscriptBubble key={item.id} item={item} />)
                )}
                <div ref={transcriptEndRef} />
              </div>
            </aside>
          </div>

          {/* Device & Audio Settings Popover */}
          <AnimatePresence>
            {devicesOpen ? (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.15, ease: MOTION_EASE }}
                className="mx-auto mb-2 w-[calc(100%-2rem)] max-w-lg rounded-2xl border border-line bg-surface p-4 shadow-xl dark:border-onPrimary/15 dark:bg-primary-950"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold text-fg">Audio & Devices</span>
                  <button
                    type="button"
                    onClick={() => setDevicesOpen(false)}
                    aria-label="Close audio settings"
                    className="rounded-lg p-1 text-muted hover:bg-surface2 hover:text-fg"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label htmlFor="awal-live-voice" className="mb-1 block font-semibold text-fg">
                      AWAL Voice
                    </label>
                    <select
                      id="awal-live-voice"
                      value={live.voicePreset}
                      onChange={(e) => live.setVoicePreset(e.target.value as AwalVoicePreset)}
                      className="w-full rounded-xl border border-line bg-app px-3 py-2 text-xs text-fg"
                    >
                      {AWAL_VOICE_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name} — {preset.description}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label htmlFor="awal-live-volume" className="font-semibold text-fg">
                        Speaker volume
                      </label>
                      <span className="font-mono text-muted tabular-nums">
                        {Math.round(live.volume * 100)}%
                      </span>
                    </div>
                    <input
                      id="awal-live-volume"
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(live.volume * 100)}
                      onChange={(e) => live.setVolume(Number(e.target.value) / 100)}
                      className="w-full accent-primary-600"
                    />
                  </div>

                  {live.inputDevices.length > 0 ? (
                    <div>
                      <label htmlFor="awal-live-mic" className="mb-1 block font-semibold text-fg">
                        Microphone
                      </label>
                      <select
                        id="awal-live-mic"
                        value={live.selectedInputId}
                        onChange={(e) => live.setSelectedInputId(e.target.value)}
                        className="w-full rounded-xl border border-line bg-app px-3 py-2 text-xs text-fg"
                      >
                        <option value="">System default microphone</option>
                        {live.inputDevices.map((d) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}

                  {live.outputDevices.length > 0 ? (
                    <div>
                      <label
                        htmlFor="awal-live-speaker"
                        className="mb-1 block font-semibold text-fg"
                      >
                        Speaker output
                      </label>
                      <select
                        id="awal-live-speaker"
                        value={live.selectedOutputId}
                        onChange={(e) => void live.setOutputDevice(e.target.value)}
                        className="w-full rounded-xl border border-line bg-app px-3 py-2 text-xs text-fg"
                      >
                        <option value="">System default speaker</option>
                        {live.outputDevices.map((d) => (
                          <option key={d.deviceId} value={d.deviceId}>
                            {d.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : null}
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>

          {/* Bottom Voice Controls Bar */}
          <footer
            className="shrink-0 border-t border-line/70 bg-surface/85 px-4 py-3 backdrop-blur-xl dark:border-onPrimary/12 dark:bg-primary-950/85"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          >
            <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-center gap-2.5">
              {/* Mute / Unmute */}
              <Button
                type="button"
                variant={live.muted ? 'secondary' : 'primary'}
                pill
                disabled={live.state === 'disconnected' || live.state === 'error'}
                onClick={live.toggleMute}
                aria-pressed={live.muted}
                className="min-h-[44px] px-4 font-bold"
              >
                {live.muted ? (
                  <MicOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Mic className="h-4 w-4" aria-hidden="true" />
                )}
                {live.muted ? 'Unmute' : 'Mute'}
              </Button>

              {/* Interrupt AWAL when speaking */}
              {live.state === 'speaking' ? (
                <Button
                  type="button"
                  variant="yellow"
                  pill
                  onClick={live.interrupt}
                  className="min-h-[44px] px-4 font-bold"
                >
                  <Hand className="h-4 w-4" aria-hidden="true" />
                  Interrupt
                </Button>
              ) : null}

              {/* Speaker quick mute/unmute */}
              <Button
                type="button"
                variant="secondary"
                pill
                onClick={() => live.setVolume(live.volume > 0 ? 0 : 0.9)}
                aria-label={live.volume === 0 ? 'Unmute speaker' : 'Mute speaker'}
                title={live.volume === 0 ? 'Unmute speaker' : 'Mute speaker'}
                className="min-h-[44px] px-3.5 font-semibold"
              >
                {live.volume === 0 ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {live.volume === 0 ? 'Speaker off' : `${Math.round(live.volume * 100)}%`}
                </span>
              </Button>

              {/* Audio & device selector toggle */}
              <Button
                type="button"
                variant={devicesOpen ? 'primary' : 'secondary'}
                pill
                onClick={() => setDevicesOpen((v) => !v)}
                aria-expanded={devicesOpen}
                aria-label="Audio settings and devices"
                title="Volume and audio devices"
                className="min-h-[44px] px-3.5 font-semibold"
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Audio</span>
              </Button>

              {/* End Voice Conversation */}
              <Button
                type="button"
                variant="danger"
                pill
                onClick={() => void handleEndAndReturn()}
                className="min-h-[44px] px-4 font-bold"
              >
                <PhoneOff className="h-4 w-4" aria-hidden="true" />
                End
              </Button>
            </div>
          </footer>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
