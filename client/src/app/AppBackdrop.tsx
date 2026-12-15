import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { BACKDROP_CONFIG, resolveBackdropArea } from './backdropConfig';

/**
 * Single fixed background layer mounted ONCE behind the entire application.
 * - Theme changes NEVER remount, reload, crop, or reposition the photo.
 * - Area changes (university / shs / admin / auth) swap the photo independently of theme.
 * - Includes a solid gradient fallback underneath so the app stays usable without the photo.
 */
export function AppBackdrop() {
  const { pathname } = useLocation();
  const { status, user } = useAuth();
  const area = resolveBackdropArea(pathname, user?.learnerType, status === 'authenticated');
  const config = BACKDROP_CONFIG[area];

  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const isSaveData =
    typeof navigator !== 'undefined' &&
    Boolean((navigator as { connection?: { saveData?: boolean } }).connection?.saveData);

  const showImage = !isSaveData && failedSrc !== config.fallbackSrc;
  const isLoaded = loadedSrc === config.fallbackSrc;

  useEffect(() => {
    if (failedSrc && failedSrc !== config.fallbackSrc) {
      setFailedSrc(null);
    }
  }, [config.fallbackSrc, failedSrc]);

  return (
    <div
      aria-hidden="true"
      data-testid="app-backdrop"
      data-backdrop-area={area}
      className="app-backdrop-root"
    >
      {/* Solid gradient fallback (always rendered underneath) */}
      <div className="app-backdrop-fallback" />

      {/* Single fixed photo layer — identical image, crop & position in both modes */}
      {showImage ? (
        <picture key={area} className="app-backdrop-picture">
          {config.avifSrcSet ? (
            <source type="image/avif" srcSet={config.avifSrcSet} sizes={config.sizes} />
          ) : null}
          {config.webpSrcSet ? (
            <source type="image/webp" srcSet={config.webpSrcSet} sizes={config.sizes} />
          ) : null}
          <img
            src={config.fallbackSrc}
            alt=""
            decoding="async"
            loading="eager"
            {...({ fetchpriority: 'high' } as Record<string, string>)}
            onLoad={() => setLoadedSrc(config.fallbackSrc)}
            onError={() => setFailedSrc(config.fallbackSrc)}
            className="app-backdrop-img"
            style={{
              objectPosition: config.objectPosition,
              filter: config.filter,
              opacity: isLoaded ? 1 : 0,
            }}
          />
        </picture>
      ) : null}

      {/* Separate thin tint & RYWB ambient glow layer — ONLY this layer fades on theme toggle */}
      <div className="app-backdrop-tint" />
    </div>
  );
}
