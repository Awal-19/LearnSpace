/**
 * Shared design-token palette references for charts, course badges, and SVG graphics.
 * All CSS colours flow from src/design/tokens.css so there are zero ad-hoc component hexes.
 */

export const CHART_SERIES = [
  'var(--chart-1)', // Primary Blue / Sky Blue
  'var(--chart-2)', // Sun Yellow
  'var(--chart-3)', // Coral Red
  'var(--chart-4)', // Sky / Mid Blue
  'var(--chart-5)', // Neutral Ink
] as const;

export const CHART_GRID_STROKE = 'rgb(var(--color-border))';
export const CHART_SURFACE = 'rgb(var(--color-surface))';

export const DEFAULT_SUBJECT_COLOR = '#1769E8';

export const META_THEME_COLORS = {
  light: '#071F55',
  dark: '#051233',
} as const;

/** Ordered LearnSpace brand subject/course tag swatches (Blue, Sky, Navy, Yellow, Amber, Brand Red, Deep Navy, Slate). */
export const RYBW_SUBJECT_SWATCHES = [
  '#1769E8', // Brand Blue
  '#60A5FA', // Sky Blue
  '#071F55', // Deep Navy
  '#FFC107', // Brand Yellow
  '#F59E0B', // Amber
  '#E52525', // Brand Red
  '#1254C2', // Royal Blue
  '#475569', // Neutral Slate
] as const;
