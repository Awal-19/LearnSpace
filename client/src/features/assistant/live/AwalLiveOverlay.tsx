import {
  AlertTriangle,
  FileText,
  Hand,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AnimatePresence,
  BrandLogo,
  Button,
  cn,
  dropdownVariants,
  modalCardVariants,
  motion,
  MOTION_EASE,
  useReducedMotion,
} from '../../../design';
import { AWAL_VOICE_PRESETS, type AwalVoicePreset } from './liveVoiceApi';
import { useAwalLiveVoice, type AwalLiveState } from './useAwalLiveVoice';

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

const STATE_PRESENTATION: Record<
  AwalLiveState,
  {
    label: string;
    subtitle: string;
    dotClass: string;
  }
> = {
  connecting: {
    label: 'Connecting',
    subtitle: 'Preparing your live voice session…',
    dotClass: 'bg-primary-500 animate-pulse',
  },
  listening: {
    label: 'Listening',
    subtitle: 'Speak naturally whenever you are ready.',
    dotClass: 'bg-success',
  },
  processing: {
    label: 'Thinking',
    subtitle: 'Working through your question…',
    dotClass: 'bg-primary-500 animate-pulse',
  },
  speaking: {
    label: 'Speaking',
    subtitle: 'Speak anytime or tap Interrupt to jump in.',
    dotClass: 'bg-highlightYellow',
  },
  interrupted: {
    label: 'Listening',
    subtitle: 'Go ahead — listening to you now.',
    dotClass: 'bg-highlightYellow',
  },
  reconnecting: {
    label: 'Reconnecting',
    subtitle: 'Restoring your connection…',
    dotClass: 'bg-warning animate-pulse',
  },
  disconnected: {
    label: 'Disconnected',
    subtitle: 'Voice session ended. Reconnect or return to chat.',
    dotClass: 'bg-muted',
  },
  error: {
    label: 'Connection issue',
    subtitle: 'We could not connect your microphone or audio.',
    dotClass: 'bg-dangerFill',
  },
};

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function PremiumVoiceOrb({
  state,
  audioLevel,
  muted,
}: {
  state: AwalLiveState;
  audioLevel: number;
  muted: boolean;
}) {
  const reduced = useReducedMotion();
  const isSpeaking = state === 'speaking';
  const isThinking = state === 'processing' || state === 'connecting' || state === 'reconnecting';
  const isListening = (state === 'listening' || state === 'interrupted') && !muted;
  const isDormant = state === 'disconnected' || state === 'error';

  const clampedLevel = Math.max(0, Math.min(1, audioLevel));
  const coreScale = reduced
    ? 1
    : isSpeaking
      ? 1.03 + clampedLevel * 0.22
      : isListening
        ? 1 + clampedLevel * 0.14
        : isThinking
          ? 0.99
          : 0.95;

  const waveBars = [0.38, 0.72, 1.0, 0.86, 0.56, 0.82, 0.42];

  return (
    <div
      aria-hidden="true"
      className="relative flex h-52 w-52 shrink-0 items-center justify-center sm:h-72 sm:w-72 md:h-80 md:w-80 landscape:h-40 landscape:w-40 sm:landscape:h-64 sm:landscape:w-64"
    >
      {/* Ambient Outer Glow Aura */}
      <motion.div
        animate={{
          scale: reduced
            ? 1
            : isSpeaking
              ? 1.18 + clampedLevel * 0.36
              : isListening
                ? [
                    1.04 + clampedLevel * 0.14,
                    1.12 + clampedLevel * 0.18,
                    1.04 + clampedLevel * 0.14,
                  ]
                : isThinking
                  ? [1.02, 1.1, 1.02]
                  : 0.95,
          opacity: isDormant
            ? 0.14
            : isSpeaking
              ? 0.52 + clampedLevel * 0.28
              : isListening
                ? 0.34 + clampedLevel * 0.24
                : 0.3,
        }}
        transition={
          isSpeaking
            ? { duration: 0.08, ease: MOTION_EASE }
            : { duration: 2.8, repeat: Infinity, ease: 'easeInOut' }
        }
        className="pointer-events-none absolute inset-0 rounded-full blur-3xl"
        style={{
          background:
            state === 'error'
              ? 'radial-gradient(circle, rgb(var(--color-danger-fill) / 0.45) 0%, transparent 70%)'
              : isSpeaking
                ? 'radial-gradient(circle, rgb(var(--color-highlight-yellow) / 0.55) 0%, rgb(var(--color-primary-500) / 0.42) 48%, transparent 74%)'
                : 'radial-gradient(circle, rgb(var(--color-primary-400) / 0.52) 0%, rgb(var(--color-primary-600) / 0.32) 48%, transparent 74%)',
        }}
      />

      {/* Concentric Outer Audio Halo Ring 1 */}
      <motion.div
        animate={{
          scale: reduced
            ? 1
            : isSpeaking
              ? 1.12 + clampedLevel * 0.28
              : isListening
                ? 1.06 + clampedLevel * 0.2
                : isThinking
                  ? [1.03, 1.11, 1.03]
                  : 0.98,
          opacity: isDormant
            ? 0.12
            : isSpeaking
              ? 0.55
              : isListening
                ? 0.36 + clampedLevel * 0.25
                : 0.28,
        }}
        transition={
          isThinking
            ? { duration: 2.0, repeat: Infinity, ease: 'easeInOut' }
            : { duration: 0.09, ease: MOTION_EASE }
        }
        className={cn(
          'pointer-events-none absolute inset-4 rounded-full border',
          isSpeaking
            ? 'border-highlightYellow/55'
            : state === 'error'
              ? 'border-danger/45'
              : 'border-primary-400/40 dark:border-primary-300/35',
        )}
      />

      {/* Concentric Outer Audio Halo Ring 2 */}
      <motion.div
        animate={{
          scale: reduced
            ? 1
            : isSpeaking
              ? 1.04 + clampedLevel * 0.18
              : isListening
                ? 1.01 + clampedLevel * 0.12
                : 1,
          opacity: isDormant ? 0.08 : isSpeaking ? 0.42 : 0.22,
        }}
        transition={{ duration: 0.1, ease: MOTION_EASE }}
        className={cn(
          'pointer-events-none absolute inset-9 rounded-full border',
          isSpeaking
            ? 'border-highlightYellow/40'
            : 'border-primary-500/35 dark:border-onPrimary/20',
        )}
      />

      {/* Smooth Orbital Shimmer Ring while Thinking / Connecting */}
      {isThinking && !reduced ? (
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'linear' }}
          className="pointer-events-none absolute inset-7 rounded-full"
          style={{
            background:
              'conic-gradient(from 0deg, transparent 0deg, rgb(var(--color-highlight-yellow) / 0.8) 55deg, rgb(var(--color-primary-400) / 0.75) 140deg, transparent 220deg)',
            WebkitMask:
              'radial-gradient(farthest-side, transparent calc(100% - 3px), black calc(100% - 2px))',
            mask: 'radial-gradient(farthest-side, transparent calc(100% - 3px), black calc(100% - 2px))',
          }}
        />
      ) : null}

      {/* Main Sculptural Luminous Sphere */}
      <motion.div
        animate={{
          scale: coreScale,
        }}
        transition={{ duration: 0.08, ease: MOTION_EASE }}
        className={cn(
          'relative flex h-36 w-36 items-center justify-center overflow-hidden rounded-full shadow-2xl sm:h-52 sm:w-52 landscape:h-28 landscape:w-28 sm:landscape:h-44 sm:landscape:w-44',
          isDormant ? 'opacity-75 grayscale-[35%]' : 'opacity-100',
        )}
        style={{
          background:
            state === 'error'
              ? 'radial-gradient(circle at 32% 28%, rgb(var(--color-danger) / 0.78) 0%, rgb(var(--color-primary-950) / 0.96) 76%)'
              : isSpeaking
                ? 'radial-gradient(circle at 30% 26%, rgb(var(--color-highlight-yellow) / 0.95) 0%, rgb(var(--color-primary-500) / 0.92) 44%, rgb(var(--color-primary-950) / 0.98) 92%)'
                : 'radial-gradient(circle at 30% 26%, rgb(var(--color-primary-400) / 0.94) 0%, rgb(var(--color-primary-600) / 0.92) 48%, rgb(var(--color-primary-950) / 0.98) 94%)',
          boxShadow: isSpeaking
            ? '0 24px 64px -16px rgb(var(--color-primary-600) / 0.55), inset 0 2px 18px rgb(var(--color-on-primary) / 0.45)'
            : '0 22px 54px -16px rgb(var(--color-primary-900) / 0.5), inset 0 2px 16px rgb(var(--color-on-primary) / 0.35)',
        }}
      >
        {/* Internal Rotating Liquid-Light Sheen */}
        {!reduced && !isDormant ? (
          <motion.div
            animate={{
              rotate: isSpeaking ? [0, 360] : [0, 360],
              scale: isSpeaking ? 1.08 + clampedLevel * 0.18 : 1.04,
            }}
            transition={{
              rotate: {
                duration: isSpeaking ? 5 : isThinking ? 3.8 : 11,
                repeat: Infinity,
                ease: 'linear',
              },
              scale: { duration: 0.09, ease: MOTION_EASE },
            }}
            className="pointer-events-none absolute -inset-6 opacity-60 blur-xl"
            style={{
              background: isSpeaking
                ? 'conic-gradient(from 45deg, rgb(var(--color-highlight-yellow) / 0.85), rgb(var(--color-primary-400) / 0.6), rgb(var(--color-primary-900) / 0.2), rgb(var(--color-highlight-yellow) / 0.85))'
                : 'conic-gradient(from 0deg, rgb(var(--color-primary-300) / 0.7), rgb(var(--color-highlight-yellow) / 0.32), rgb(var(--color-primary-800) / 0.2), rgb(var(--color-primary-300) / 0.7))',
            }}
          />
        ) : null}

        {/* Soft Top Specular Glass Highlight */}
        <div
          className="pointer-events-none absolute inset-x-7 top-3 h-14 rounded-full opacity-45 blur-md"
          style={{
            background:
              'linear-gradient(180deg, rgb(var(--color-on-primary) / 0.85) 0%, transparent 100%)',
          }}
        />

        {/* Subtle Inner Audio Waveform / State Expression */}
        <div className="relative z-10 flex items-center justify-center">
          {state === 'error' ? (
            <AlertTriangle className="h-9 w-9 text-onPrimary/90" />
          ) : muted && state === 'listening' ? (
            <MicOff className="h-9 w-9 text-onPrimary/80" />
          ) : isSpeaking || isListening ? (
            <div className="flex h-12 items-center gap-1.5">
              {waveBars.map((weight, idx) => {
                const targetScale = reduced
                  ? 0.42
                  : isSpeaking
                    ? Math.max(0.22, Math.min(1, 0.24 + clampedLevel * weight * 1.25))
                    : Math.max(0.18, Math.min(0.92, 0.2 + clampedLevel * weight * 1.1));
                return (
                  <motion.span
                    key={idx}
                    animate={{ scaleY: targetScale }}
                    transition={{ duration: 0.055, ease: 'easeOut' }}
                    className={cn(
                      'h-11 w-1.5 origin-center rounded-full shadow-xs',
                      isSpeaking ? 'bg-onPrimary' : 'bg-onPrimary/85',
                    )}
                  />
                );
              })}
            </div>
          ) : isThinking ? (
            /* Smooth breathing concentric light dots instead of a basic spinner */
            <div className="flex items-center gap-2">
              {[0, 1, 2].map((idx) => (
                <motion.span
                  key={idx}
                  animate={
                    reduced
                      ? { opacity: 0.8 }
                      : {
                          scale: [0.75, 1.25, 0.75],
                          opacity: [0.45, 1, 0.45],
                        }
                  }
                  transition={{
                    duration: 1.2,
                    delay: idx * 0.2,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                  className="h-2.5 w-2.5 rounded-full bg-onPrimary shadow-sm"
                />
              ))}
            </div>
          ) : null}
        </div>
      </motion.div>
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
  const prevOpenRef = useRef(false);
  const reduced = useReducedMotion();

  const live = useAwalLiveVoice({
    conversationId,
    studyDocumentId: studyDocument?.status === 'ready' ? studyDocument.id : null,
    courseId,
    onConversationResolved,
    onSessionSaved,
  });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      void live.start();
    } else if (!open && prevOpenRef.current) {
      void live.endSession();
    }
    prevOpenRef.current = open;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleEndAndReturn = async () => {
    const resolvedId = await live.endSession();
    onClose(resolvedId);
  };

  const presentation = STATE_PRESENTATION[live.state];
  const displayLabel = live.muted && live.state === 'listening' ? 'Muted' : presentation.label;
  const displaySubtitle =
    live.muted && live.state === 'listening'
      ? 'Tap the microphone below whenever you are ready to speak.'
      : presentation.subtitle;

  const overlayContent = (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="awal-live-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="AWAL Live Voice Conversation"
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.99 }}
          transition={{ duration: 0.18, ease: MOTION_EASE }}
          className="fixed inset-0 z-[100] flex h-dvh w-screen flex-col overflow-hidden bg-app/95 backdrop-blur-3xl dark:bg-primary-950/96"
        >
          {/* Subtle Full-Canvas Ambient Lighting Backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-70 dark:opacity-55"
            style={{
              background:
                'radial-gradient(circle at 50% 42%, rgb(var(--color-primary-400) / 0.14) 0%, transparent 56%), radial-gradient(circle at 80% 14%, rgb(var(--color-highlight-yellow) / 0.12) 0%, transparent 40%)',
            }}
          />

          {/* Minimal Top Bar — Zero Technical Model/Provider Labels */}
          <header
            className="relative z-10 flex shrink-0 items-center justify-between gap-2 px-3 pb-2.5 pt-3 sm:gap-3 sm:px-8 sm:py-4"
            style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top))' }}
          >
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <BrandLogo variant="lockup" size="sm" badge="LIVE" />
              <span
                role="status"
                aria-live="polite"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line/70 bg-surface/80 px-2.5 py-1 text-xs font-semibold text-fg shadow-xs backdrop-blur-md dark:border-onPrimary/14 dark:bg-onPrimary/[0.08] dark:text-onPrimary sm:gap-2 sm:px-3"
              >
                <span className={cn('h-2 w-2 rounded-full', presentation.dotClass)} />
                <span>{displayLabel}</span>
                {live.elapsedSeconds > 0 ? (
                  <span className="border-l border-line/70 pl-1.5 font-mono text-[11px] text-muted tabular-nums dark:border-onPrimary/15 sm:pl-2">
                    {formatDuration(live.elapsedSeconds)}
                  </span>
                ) : null}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {studyDocument && studyDocument.status === 'ready' ? (
                <span
                  title={`Active study document: ${studyDocument.title}`}
                  className="hidden items-center gap-1.5 rounded-full border border-highlightYellow/55 bg-highlightYellow/15 px-3 py-1.5 text-xs font-semibold text-fg backdrop-blur-md md:inline-flex dark:text-onPrimary"
                >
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
                className="min-h-[44px] px-3 text-xs font-semibold shadow-xs sm:min-h-[40px] sm:px-4"
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Back to chat</span>
                <span className="sm:hidden">Chat</span>
              </Button>
            </div>
          </header>

          {/* Immersive Full-Canvas Center Stage (Responsive to Portrait & Landscape Rotation) */}
          <main className="relative z-10 flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-3 text-center sm:px-6">
            {studyDocument && studyDocument.status === 'ready' ? (
              <div className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-highlightYellow/55 bg-highlightYellow/15 px-3 py-1 text-xs font-semibold text-fg md:hidden dark:text-onPrimary">
                <FileText className="h-3.5 w-3.5 text-highlightYellowText dark:text-highlightYellow" />
                <span className="max-w-[230px] truncate">{studyDocument.title}</span>
              </div>
            ) : null}

            <PremiumVoiceOrb state={live.state} audioLevel={live.audioLevel} muted={live.muted} />

            <motion.div
              key={displayLabel}
              initial={{ opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.12, ease: MOTION_EASE }}
              className="mt-6 max-w-md space-y-1.5"
            >
              <h2 className="font-display text-2xl font-bold tracking-tight text-fg sm:text-3xl dark:text-onPrimary">
                {displayLabel}
              </h2>
              <p className="text-sm font-medium text-muted sm:text-[15px]">{displaySubtitle}</p>
            </motion.div>

            {/* Reconnecting subtle indicator */}
            {live.state === 'reconnecting' ? (
              <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-warning/40 bg-warning/10 px-3.5 py-1.5 text-xs font-semibold text-warning">
                <span className="h-2 w-2 animate-pulse rounded-full bg-warning" />
                Reconnecting to AWAL Live…
              </div>
            ) : null}

            {/* Clean Error / Disconnected Recovery Actions */}
            <AnimatePresence mode="wait">
              {live.state === 'error' && live.error ? (
                <motion.div
                  key="awal-live-error"
                  role="alert"
                  variants={modalCardVariants}
                  initial={reduced ? false : 'initial'}
                  animate="animate"
                  exit="exit"
                  className="mt-6 w-full max-w-md space-y-2.5 rounded-2xl border border-danger/35 bg-surface/90 p-4 text-left text-sm shadow-lg backdrop-blur-xl dark:bg-surface2/80"
                >
                  <p className="font-bold text-danger">{live.error.message}</p>
                  {live.error.recoverySteps ? (
                    <p className="text-xs leading-relaxed text-muted">{live.error.recoverySteps}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button size="sm" variant="yellow" pill onClick={() => void live.start()}>
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Retry
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      pill
                      onClick={() => void handleEndAndReturn()}
                    >
                      Back to chat
                    </Button>
                  </div>
                </motion.div>
              ) : live.state === 'disconnected' ? (
                <motion.div
                  key="awal-live-disconnected"
                  variants={modalCardVariants}
                  initial={reduced ? false : 'initial'}
                  animate="animate"
                  exit="exit"
                  className="mt-6 flex flex-wrap justify-center gap-2.5"
                >
                  <Button size="md" variant="yellow" pill onClick={() => void live.start()}>
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Reconnect
                  </Button>
                  <Button
                    size="md"
                    variant="secondary"
                    pill
                    onClick={() => void handleEndAndReturn()}
                  >
                    Back to chat
                  </Button>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </main>

          {/* Floating Glass Audio & Male Voice Settings Popover */}
          <AnimatePresence>
            {devicesOpen ? (
              <motion.div
                variants={dropdownVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                className="relative z-20 mx-auto mb-2 max-h-[58dvh] w-[calc(100%-1.5rem)] max-w-sm overflow-y-auto overscroll-contain rounded-3xl border border-line/80 bg-surface/95 p-4 shadow-2xl backdrop-blur-2xl dark:border-onPrimary/16 dark:bg-primary-950/95 sm:mb-3 sm:p-5"
              >
                <div className="mb-3.5 flex items-center justify-between">
                  <span className="font-display text-sm font-bold text-fg dark:text-onPrimary">
                    Audio & Voice Settings
                  </span>
                  <button
                    type="button"
                    onClick={() => setDevicesOpen(false)}
                    aria-label="Close audio settings"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface2 hover:text-fg sm:h-7 sm:w-7"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="space-y-3.5 text-xs">
                  <div>
                    <label
                      htmlFor="awal-live-voice"
                      className="mb-1.5 block font-semibold text-fg dark:text-onPrimary"
                    >
                      AWAL Voice
                    </label>
                    <select
                      id="awal-live-voice"
                      value={live.voicePreset}
                      onChange={(e) => live.setVoicePreset(e.target.value as AwalVoicePreset)}
                      className="min-h-[44px] w-full rounded-xl border border-line bg-app px-3 py-2 text-base font-medium text-fg focus:border-primary-500 focus:outline-none dark:bg-surface2 sm:min-h-0 sm:text-xs"
                    >
                      {AWAL_VOICE_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name} — {preset.description}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="awal-live-volume"
                        className="font-semibold text-fg dark:text-onPrimary"
                      >
                        Speaker volume
                      </label>
                      <span className="font-mono text-[11px] font-semibold text-muted tabular-nums">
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
                      <label
                        htmlFor="awal-live-mic"
                        className="mb-1.5 block font-semibold text-fg dark:text-onPrimary"
                      >
                        Microphone
                      </label>
                      <select
                        id="awal-live-mic"
                        value={live.selectedInputId}
                        onChange={(e) => live.setSelectedInputId(e.target.value)}
                        className="w-full rounded-xl border border-line bg-app px-3 py-2 text-xs font-medium text-fg focus:border-primary-500 focus:outline-none dark:bg-surface2"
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
                        className="mb-1.5 block font-semibold text-fg dark:text-onPrimary"
                      >
                        Speaker output
                      </label>
                      <select
                        id="awal-live-speaker"
                        value={live.selectedOutputId}
                        onChange={(e) => void live.setOutputDevice(e.target.value)}
                        className="w-full rounded-xl border border-line bg-app px-3 py-2 text-xs font-medium text-fg focus:border-primary-500 focus:outline-none dark:bg-surface2"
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

          {/* Ultra-Premium Floating Controls Dock */}
          <footer
            className="relative z-10 flex shrink-0 flex-col items-center gap-2.5 px-3 pt-2 sm:px-4"
            style={{ paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}
          >
            <AnimatePresence>
              {live.liveChoices.length >= 2 && live.engine === 'learnspace_live' ? (
                <motion.div
                  key="live-choices"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.14, ease: MOTION_EASE }}
                  role="group"
                  aria-label="Quick choices from AWAL"
                  className="flex max-w-xl flex-wrap items-center justify-center gap-2"
                >
                  {live.liveChoices.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      onClick={() => live.selectLiveChoice(choice)}
                      className="min-h-[40px] rounded-full border border-line/80 bg-surface/90 px-3.5 py-2 text-xs font-medium text-fg shadow-md backdrop-blur-xl transition-all duration-fast hover:-translate-y-0.5 hover:border-primary-400 hover:bg-primary-50/90 hover:text-primary-700 active:scale-95 dark:border-onPrimary/20 dark:bg-onPrimary/12 dark:text-onPrimary dark:hover:border-primary-400/60 dark:hover:bg-primary-500/20"
                    >
                      {choice}
                    </button>
                  ))}
                </motion.div>
              ) : null}
            </AnimatePresence>
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-line/80 bg-surface/85 px-2.5 py-2 shadow-xl backdrop-blur-2xl dark:border-onPrimary/16 dark:bg-onPrimary/[0.08] sm:gap-3 sm:px-3.5 sm:py-2.5">
              {/* Mute / Unmute Microphone */}
              <button
                type="button"
                disabled={live.state === 'disconnected' || live.state === 'error'}
                onClick={live.toggleMute}
                aria-pressed={live.muted}
                aria-label={live.muted ? 'Unmute microphone' : 'Mute microphone'}
                title={live.muted ? 'Unmute microphone' : 'Mute microphone'}
                className={cn(
                  'inline-flex h-12 w-12 items-center justify-center rounded-full transition-[transform,background-color,color] duration-fast active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  live.muted
                    ? 'bg-surface2 text-danger hover:bg-danger/15 dark:bg-onPrimary/15 dark:text-danger'
                    : 'bg-primary-900 text-onPrimary hover:bg-primary-800 dark:bg-onPrimary/18 dark:hover:bg-onPrimary/25',
                )}
              >
                {live.muted ? (
                  <MicOff className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Mic className="h-5 w-5" aria-hidden="true" />
                )}
              </button>

              {/* Interrupt AWAL (appears cleanly while speaking) */}
              <AnimatePresence initial={false}>
                {live.state === 'speaking' ? (
                  <motion.button
                    key="interrupt-btn"
                    type="button"
                    initial={{ opacity: 0, scale: 0.85 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.85 }}
                    transition={{ duration: 0.1, ease: MOTION_EASE }}
                    onClick={live.interrupt}
                    aria-label="Interrupt AWAL"
                    title="Interrupt AWAL"
                    className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-highlightYellow text-onYellow shadow-md transition-transform hover:scale-105 hover:bg-highlightYellowHover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlightYellow"
                  >
                    <Hand className="h-5 w-5" aria-hidden="true" />
                  </motion.button>
                ) : null}
              </AnimatePresence>

              {/* Speaker Volume Quick Mute / Unmute */}
              <button
                type="button"
                onClick={() => live.setVolume(live.volume > 0 ? 0 : 0.92)}
                aria-label={live.volume === 0 ? 'Unmute speaker' : 'Mute speaker'}
                title={
                  live.volume === 0
                    ? 'Unmute speaker'
                    : `Mute speaker (${Math.round(live.volume * 100)}%)`
                }
                className={cn(
                  'inline-flex h-12 w-12 items-center justify-center rounded-full transition-[transform,background-color,color] duration-fast active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  live.volume === 0
                    ? 'bg-surface2 text-muted hover:text-fg dark:bg-onPrimary/12'
                    : 'bg-surface2 text-fg hover:bg-surface dark:bg-onPrimary/12 dark:text-onPrimary dark:hover:bg-onPrimary/20',
                )}
              >
                {live.volume === 0 ? (
                  <VolumeX className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-5 w-5" aria-hidden="true" />
                )}
              </button>

              {/* Audio & Voice Settings */}
              <button
                type="button"
                onClick={() => setDevicesOpen((v) => !v)}
                aria-expanded={devicesOpen}
                aria-label="Audio and voice settings"
                title="Audio and voice settings"
                className={cn(
                  'inline-flex h-12 w-12 items-center justify-center rounded-full transition-[transform,background-color,color] duration-fast active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                  devicesOpen
                    ? 'bg-primary-600 text-onPrimary shadow-sm'
                    : 'bg-surface2 text-fg hover:bg-surface dark:bg-onPrimary/12 dark:text-onPrimary dark:hover:bg-onPrimary/20',
                )}
              >
                <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
              </button>

              {/* Distinctive Red End Conversation Button */}
              <button
                type="button"
                onClick={() => void handleEndAndReturn()}
                aria-label="End voice conversation"
                title="End voice conversation"
                className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-dangerFill text-onPrimary shadow-lg transition-transform hover:scale-105 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
              >
                <PhoneOff className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          </footer>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(overlayContent, document.body);
  }
  return overlayContent;
}
