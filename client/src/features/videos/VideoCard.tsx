import { Bookmark, CheckCircle2, Clock, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppPath } from '../../app/basePath';
import { Badge, GlassCard } from '../../design';
import { formatVideoDuration, type VideoCardItem } from './videosApi';

export function VideoCard({ video }: { video: VideoCardItem }) {
  const path = useAppPath();

  return (
    <Link
      to={path(`/learning/resources/${video.id}`)}
      className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focusRing"
    >
      <GlassCard className="flex h-full flex-col overflow-hidden transition-all duration-fast hover:-translate-y-0.5 hover:border-highlightYellow/60">
        <div className="relative aspect-video w-full overflow-hidden bg-primary-950/80">
          <img
            src={video.thumbnailUrl}
            alt={video.title}
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition-transform duration-base group-hover:scale-[1.03]"
          />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-primary-950/25 transition-colors group-hover:bg-primary-950/40">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-highlightYellow text-onYellow shadow-lg transition-transform group-hover:scale-105">
              <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
            </span>
          </div>
          {video.durationSeconds > 0 ? (
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-primary-950/85 px-2 py-0.5 text-[11px] font-semibold text-onPrimary tabular-nums">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {formatVideoDuration(video.durationSeconds)}
            </span>
          ) : null}
          {video.saved ? (
            <span
              className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-primary-950/85 px-2 py-0.5 text-[10px] font-semibold text-highlightYellow"
              title="Saved for later"
            >
              <Bookmark className="h-3 w-3 fill-current" aria-hidden="true" />
              Saved
            </span>
          ) : null}
          {video.progressPercent > 0 ? (
            <div className="absolute inset-x-0 bottom-0 h-1 bg-onPrimary/20">
              <div
                className="h-full bg-highlightYellow transition-all"
                style={{ width: `${Math.min(100, video.progressPercent)}%` }}
              />
            </div>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
          <div className="space-y-1.5">
            <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-fg group-hover:text-primary-600 dark:group-hover:text-highlightYellow">
              {video.title}
            </h3>
            <p className="truncate text-xs font-medium text-muted">{video.channelTitle}</p>
            {video.description ? (
              <p className="line-clamp-2 text-xs leading-relaxed text-muted/90">
                {video.description}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {video.courseLabel ? <Badge tone="primary">{video.courseLabel}</Badge> : null}
              {video.completed ? (
                <Badge tone="yellow">
                  <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                  Watched
                </Badge>
              ) : null}
            </div>
            <p className="truncate text-[11px] text-muted">{video.reason}</p>
          </div>
        </div>
      </GlassCard>
    </Link>
  );
}
