/**
 * Central TypeScript mirrors of design tokens in `src/design/tokens.css`
 * for third-party canvas/SVG APIs (Recharts, `<meta name="theme-color">`, course swatches).
 */

export const CHART_SERIES = [
  'var(--chart-1)', // 1. Primary Blue (#2563EB / #3B82F6)
  'var(--chart-2)', // 2. Sun Yellow (#FFC83D)
  'var(--chart-3)', // 3. Coral Red (#E63946)
  'var(--chart-4)', // 4. Sky Blue (#60A5FA)
  'var(--chart-5)', // 5. Deep Navy / Soft White (#0F1B3D / #F7F9FC)
] as const;

export const CHART_GRID_STROKE = 'rgb(var(--color-border))';
export const CHART_TICK_FILL = 'rgb(var(--color-text-muted))';
export const CHART_SURFACE = 'rgb(var(--color-surface))';
export const CHART_TEXT = 'rgb(var(--color-text))';

export const DEFAULT_SUBJECT_COLOR = '#2563EB';

export const META_THEME_COLORS = {
  light: '#EEF4FC',
  dark: '#0B1220',
} as const;

/** Approved Red / Yellow / Blue / White course & subject colour picker swatches */
export const RYBW_SUBJECT_SWATCHES = [
  '#2563EB', // Primary Blue
  '#FFC83D', // Sun Yellow
  '#E63946', // Coral Red
  '#60A5FA', // Sky Blue
  '#F59E0B', // Warm Amber
  '#0F1B3D', // Deep Navy
  '#1D4ED8', // Royal Blue
  '#475569', // Neutral Slate
] as const;
