import { AlertTriangle, ExternalLink, Flag, Play } from 'lucide-react';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Button, Skeleton } from '../../design';
import { formatVideoDuration } from './videosApi';

declare global {
  interface Window {
    YT?: {
      Player: new (
        el: HTMLElement | string,
        opts: {
          videoId: string;
          host?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: (e: { target: YTPlayerInstance }) => void;
            onStateChange?: (e: { data: number; target: YTPlayerInstance }) => void;
            onError?: (e: { data: number }) => void;
          };
        },
      ) => YTPlayerInstance;
      PlayerState?: { PLAYING: number; PAUSED: number; ENDED: number };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface YTPlayerInstance {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState?(): number;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  playVideo?(): void;
  pauseVideo?(): void;
  getIframe?(): HTMLIFrameElement;
  destroy(): void;
}

export interface YoutubePlayerHandle {
  getCurrentTime: () => number;
  seekTo: (seconds: number) => void;
  togglePlayPause: () => void;
}

export interface YoutubePlayerProps {
  videoId: string;
  title: string;
  thumbnailUrl: string;
  durationSeconds: number;
  startSeconds?: number;
  youtubeWatchUrl?: string | null;
  isShs?: boolean;
  onProgress?: (
    positionSeconds: number,
    durationSeconds: number,
    deltaWatchedSeconds: number,
  ) => void;
  onEmbedError?: (errorCode: number) => void;
  onReportClick?: () => void;
}

export function getYoutubeErrorMessage(code: number): string {
  switch (code) {
    case 2:
      return 'This video ID is invalid or malformed.';
    case 5:
      return 'Your browser could not play the HTML5 video player.';
    case 100:
      return 'This video was removed or marked private on YouTube.';
    case 101:
    case 150:
      return 'The video owner has disabled playback on external sites.';
    case 153:
      return 'Video player configuration or referrer check failed (Error 153).';
    default:
      return 'The video player could not be loaded (network, CSP, or ad-blocker restriction).';
  }
}

function loadYoutubeIframeApi(timeoutMs = 10_000): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('YouTube player script timed out'));
      }
    }, timeoutMs);

    const finish = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve();
      }
    };

    const fail = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        reject(new Error('YouTube player script blocked or unreachable'));
      }
    };

    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      finish();
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (existing) {
      existing.addEventListener('error', fail, { once: true });
      return;
    }

    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.async = true;
    s.referrerPolicy = 'strict-origin-when-cross-origin';
    s.onerror = fail;
    document.head.appendChild(s);
  });
}

export const YoutubePlayer = forwardRef<YoutubePlayerHandle, YoutubePlayerProps>(
  function YoutubePlayer(
    {
      videoId,
      title,
      thumbnailUrl,
      durationSeconds,
      startSeconds = 0,
      youtubeWatchUrl,
      isShs = false,
      onProgress,
      onEmbedError,
      onReportClick,
    },
    ref,
  ) {
    const [active, setActive] = useState(false);
    const [loading, setLoading] = useState(false);
    const [errorCode, setErrorCode] = useState<number | null>(null);
    const hostRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayerInstance | null>(null);
    const lastPosRef = useRef(startSeconds);
    const onProgressRef = useRef(onProgress);
    const onEmbedErrorRef = useRef(onEmbedError);
    onProgressRef.current = onProgress;
    onEmbedErrorRef.current = onEmbedError;

    useEffect(() => {
      setActive(false);
      setLoading(false);
      setErrorCode(null);
      lastPosRef.current = startSeconds;
    }, [videoId, startSeconds]);

    useImperativeHandle(ref, () => ({
      getCurrentTime() {
        return Math.floor(playerRef.current?.getCurrentTime?.() ?? lastPosRef.current ?? 0);
      },
      seekTo(seconds: number) {
        lastPosRef.current = seconds;
        if (!active) {
          setActive(true);
        }
        playerRef.current?.seekTo?.(seconds, true);
      },
      togglePlayPause() {
        const p = playerRef.current;
        if (!p) {
          setActive(true);
          return;
        }
        const st = p.getPlayerState?.();
        if (st === 1) p.pauseVideo?.();
        else p.playVideo?.();
      },
    }));

    useEffect(() => {
      if (!active || !hostRef.current) return;
      let cancelled = false;
      let intervalId: number | undefined;

      setLoading(true);
      setErrorCode(null);

      const emitProgress = (deltaSeconds: number) => {
        const p = playerRef.current;
        if (!p) return;
        const pos = Math.floor(p.getCurrentTime?.() ?? 0);
        const dur = Math.floor(p.getDuration?.() ?? durationSeconds ?? 0);
        lastPosRef.current = pos;
        onProgressRef.current?.(pos, dur, deltaSeconds);
      };

      void loadYoutubeIframeApi()
        .then(() => {
          if (cancelled || !hostRef.current || !window.YT?.Player) return;
          const mountNode = document.createElement('div');
          mountNode.className = 'h-full w-full';
          hostRef.current.replaceChildren(mountNode);

          playerRef.current = new window.YT.Player(mountNode, {
            videoId,
            host: 'https://www.youtube-nocookie.com',
            playerVars: {
              autoplay: 1,
              rel: 0,
              modestbranding: 1,
              playsinline: 1,
              enablejsapi: 1,
              origin: window.location.origin,
              start: lastPosRef.current > 5 ? Math.floor(lastPosRef.current) : 0,
            },
            events: {
              onReady: (ev) => {
                if (cancelled) return;
                setLoading(false);
                const iframe = ev.target.getIframe?.();
                if (iframe) {
                  iframe.setAttribute(
                    'allow',
                    'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
                  );
                  iframe.setAttribute('allowfullscreen', '');
                  iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
                  iframe.className = 'h-full w-full';
                }
              },
              onStateChange: (ev) => {
                if (ev.data === 1) {
                  setLoading(false);
                  if (!intervalId) {
                    intervalId = window.setInterval(() => emitProgress(15), 15_000);
                  }
                } else if (ev.data === 2 || ev.data === 0) {
                  if (intervalId) {
                    window.clearInterval(intervalId);
                    intervalId = undefined;
                  }
                  emitProgress(ev.data === 0 ? 5 : 2);
                }
              },
              onError: (ev) => {
                if (cancelled) return;
                const code = typeof ev.data === 'number' ? ev.data : 0;
                console.warn('[YoutubePlayer] Embed error code:', code, 'videoId:', videoId);
                setLoading(false);
                setErrorCode(code);
                onEmbedErrorRef.current?.(code);
              },
            },
          });

          // Ensure iframe attributes & skeleton dismissal even if onReady is slow
          const createdIframe = hostRef.current.querySelector('iframe');
          if (createdIframe) {
            createdIframe.setAttribute(
              'allow',
              'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share',
            );
            createdIframe.setAttribute('allowfullscreen', '');
            createdIframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
            createdIframe.className = 'h-full w-full';
            createdIframe.addEventListener('load', () => {
              if (!cancelled) setLoading(false);
            });
          }
        })
        .catch((err) => {
          if (cancelled) return;
          console.warn('[YoutubePlayer] Failed to load IFrame API:', err);
          setLoading(false);
          setErrorCode(0);
          onEmbedErrorRef.current?.(0);
        });

      return () => {
        cancelled = true;
        if (intervalId) window.clearInterval(intervalId);
        playerRef.current?.destroy?.();
        playerRef.current = null;
      };
    }, [active, videoId, durationSeconds]);

    if (errorCode !== null) {
      return (
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-primary-950">
          <img
            src={thumbnailUrl}
            alt={title}
            className="h-full w-full object-cover opacity-25 blur-sm"
          />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-coral-500/20 text-accentRed">
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="max-w-md space-y-1">
              <p className="font-display text-sm font-semibold text-onPrimary sm:text-base">
                Video unavailable in embedded player
              </p>
              <p className="text-xs text-onPrimary/80">{getYoutubeErrorMessage(errorCode)}</p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {youtubeWatchUrl && !isShs ? (
                <a
                  href={youtubeWatchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-highlightYellow px-4 py-2 text-xs font-semibold text-onYellow shadow-sm hover:bg-highlightYellowHover"
                >
                  Watch on YouTube
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              ) : null}
              {onReportClick ? (
                <Button size="sm" variant="whiteOutline" onClick={onReportClick}>
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  Report problem
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      );
    }

    if (!active) {
      return (
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-primary-950">
          <button
            type="button"
            onClick={() => setActive(true)}
            aria-label={`Play ${title}`}
            className="group relative h-full w-full text-left"
          >
            <img src={thumbnailUrl} alt={title} className="h-full w-full object-cover" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-primary-950/35 transition-colors group-hover:bg-primary-950/50">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-highlightYellow text-onYellow shadow-xl transition-transform group-hover:scale-105">
                <Play className="ml-1 h-7 w-7 fill-current" aria-hidden="true" />
              </span>
              <span className="rounded-full bg-primary-950/85 px-3.5 py-1 text-xs font-semibold text-onPrimary">
                Tap to play · {formatVideoDuration(durationSeconds)}
              </span>
            </div>
          </button>
        </div>
      );
    }

    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-primary-950">
        {loading ? <Skeleton className="absolute inset-0 z-10 h-full w-full rounded-none" /> : null}
        <div ref={hostRef} className="h-full w-full" />
      </div>
    );
  },
);
