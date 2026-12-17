/**
 * Area-based background photo configuration.
 * IMPORTANT: The photo is chosen ONLY by application area, never by light/dark theme.
 * Both light and dark mode display the exact same image, crop, and position.
 * Only the separate tint layer and glass panel tokens change between modes.
 */

import type { InstitutionCategory } from './institutionCatalog';

export type BackdropArea = 'university' | 'shs' | 'admin' | 'auth';

export interface BackdropConfig {
  id: BackdropArea;
  alt: string;
  /** Primary fallback URL (WebP or JPEG). */
  fallbackSrc: string;
  /** AVIF srcset for modern browsers. */
  avifSrcSet?: string;
  /** WebP srcset for wide browser support. */
  webpSrcSet?: string;
  /** Responsive sizes hint. */
  sizes: string;
  /** CSS object-position shared across both modes. */
  objectPosition: string;
  /**
   * Optional calmer filter for admin area (never darkens/whitens differently by mode).
   */
  filter?: string;
}

export const BACKDROP_CONFIG: Record<BackdropArea, BackdropConfig> = {
  university: {
    id: 'university',
    alt: '',
    fallbackSrc: '/brand/bg-university-1280.webp',
    avifSrcSet:
      '/brand/bg-university-768.avif 768w, /brand/bg-university-1280.avif 1280w, /brand/bg-university-1920.avif 1920w',
    webpSrcSet:
      '/brand/bg-university-768.webp 768w, /brand/bg-university-1280.webp 1280w, /brand/bg-university-1920.webp 1920w',
    sizes: '100vw',
    objectPosition: 'center center',
  },
  shs: {
    id: 'shs',
    alt: '',
    fallbackSrc: '/brand/bg-shs-1280.webp',
    avifSrcSet:
      '/brand/bg-shs-768.avif 768w, /brand/bg-shs-1280.avif 1280w, /brand/bg-shs-1920.avif 1920w',
    webpSrcSet:
      '/brand/bg-shs-768.webp 768w, /brand/bg-shs-1280.webp 1280w, /brand/bg-shs-1920.webp 1920w',
    sizes: '100vw',
    objectPosition: 'center center',
  },
  admin: {
    id: 'admin',
    alt: '',
    fallbackSrc: '/brand/bg-admin-1280.webp',
    avifSrcSet:
      '/brand/bg-admin-768.avif 768w, /brand/bg-admin-1280.avif 1280w, /brand/bg-admin-1920.avif 1920w',
    webpSrcSet:
      '/brand/bg-admin-768.webp 768w, /brand/bg-admin-1280.webp 1280w, /brand/bg-admin-1920.webp 1920w',
    sizes: '100vw',
    objectPosition: 'center center',
    filter: 'saturate(0.88)',
  },
  auth: {
    id: 'auth',
    alt: 'University of Cape Coast Sam Jonah Library',
    fallbackSrc: '/brand/sam-jonah-library.jpg',
    avifSrcSet: '/brand/sam-jonah-library-768.avif 768w, /brand/sam-jonah-library-1280.avif 1024w',
    webpSrcSet: '/brand/sam-jonah-library-768.webp 768w, /brand/sam-jonah-library-1280.webp 1024w',
    sizes: '100vw',
    objectPosition: 'center 22%',
  },
};

const AUTH_PATHS = new Set([
  '/welcome',
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/accept-admin-invite',
  '/auth/callback',
  '/terms-and-conditions',
  '/privacy-policy',
  '/guardian-consent',
  '/guardian-consent-required',
]);

export function resolveBackdropArea(
  pathname: string,
  learnerType?: InstitutionCategory | null,
  isAuthenticated = true,
): BackdropArea {
  if (pathname.startsWith('/admin')) return 'admin';
  if (AUTH_PATHS.has(pathname)) return 'auth';
  if (pathname === '/' && !isAuthenticated) return 'auth';
  if (learnerType === 'shs') return 'shs';
  return 'university';
}
