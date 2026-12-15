import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
  type Transition,
  type Variants,
} from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from './cn';

/** Crisp ease-out curve for LearnSpace transitions (fluid, never bouncy or distracting). */
export const MOTION_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const MOTION_FAST: Transition = {
  duration: 0.16,
  ease: MOTION_EASE,
};

export const MOTION_BASE: Transition = {
  duration: 0.24,
  ease: MOTION_EASE,
};

export const MOTION_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.75,
};

export const pageTransitionVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: 0.12, ease: MOTION_EASE },
  },
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 1 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

export const staggerItemVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.24, ease: MOTION_EASE },
  },
};

export const dropdownVariants: Variants = {
  initial: { opacity: 0, y: -6, scale: 0.97 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.16, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    y: -4,
    scale: 0.98,
    transition: { duration: 0.12, ease: MOTION_EASE },
  },
};

export const modalCardVariants: Variants = {
  initial: { opacity: 0, y: 12, scale: 0.97 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.2, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    y: 8,
    scale: 0.98,
    transition: { duration: 0.14, ease: MOTION_EASE },
  },
};

export const toastItemVariants: Variants = {
  initial: { opacity: 0, y: 16, scale: 0.96 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: MOTION_SPRING,
  },
  exit: {
    opacity: 0,
    y: 8,
    scale: 0.96,
    transition: { duration: 0.15, ease: MOTION_EASE },
  },
};

export const roomTileVariants: Variants = {
  initial: { opacity: 0, scale: 0.96 },
  animate: {
    opacity: 1,
    scale: 1,
    transition: { duration: 0.2, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    scale: 0.94,
    transition: { duration: 0.15, ease: MOTION_EASE },
  },
};

/**
 * Wraps the entire app in MotionConfig with `reducedMotion="user"` so every
 * Motion animation automatically respects OS/browser reduced-motion preferences.
 */
export function AppMotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user" transition={MOTION_BASE}>
      {children}
    </MotionConfig>
  );
}

/**
 * Gentle GPU-accelerated fade + slide-up page transition keyed by route path.
 */
export function PageTransition({
  routeKey,
  className,
  children,
}: {
  routeKey: string;
  className?: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      key={routeKey}
      initial={reduced ? { opacity: 1 } : 'initial'}
      animate="animate"
      variants={pageTransitionVariants}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Staggered entrance wrapper for dashboard widgets, course cards, and study groups. */
export function StaggerContainer({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? 'visible' : 'hidden'}
      animate="visible"
      variants={staggerContainerVariants}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <motion.div variants={staggerItemVariants} className={className}>
      {children}
    </motion.div>
  );
}

/** Smooth GPU-only scaleX progress indicator that animates cleanly whenever value changes. */
export function AnimatedProgressBar({
  percent,
  className,
  barClassName,
  label,
}: {
  percent: number;
  className?: string;
  barClassName?: string;
  label?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const reduced = useReducedMotion();

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-surface2', className)}
    >
      <motion.div
        initial={{ scaleX: reduced ? clamped / 100 : 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={reduced ? { duration: 0 } : { duration: 0.45, ease: MOTION_EASE }}
        className={cn('h-full w-full origin-left rounded-full bg-primary-600', barClassName)}
      />
    </div>
  );
}

/** Subtle animated participant count badge for live study rooms. */
export function AnimatedCount({ value, className }: { value: number; className?: string }) {
  const reduced = useReducedMotion();
  return (
    <span className={cn('inline-flex overflow-hidden align-middle', className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
          transition={{ duration: 0.16, ease: MOTION_EASE }}
          className="inline-block tabular-nums"
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Lightweight GPU-only speaking equalizer bars for active speakers in study rooms.
 * Runs only while `active` is true and pauses automatically when reduced motion is enabled.
 */
export function SpeakingBars({ active, className }: { active: boolean; className?: string }) {
  const reduced = useReducedMotion();
  if (!active) return null;

  const heights = [
    [0.35, 1, 0.45],
    [0.6, 0.3, 1],
    [0.4, 0.85, 0.35],
  ];

  return (
    <span aria-hidden="true" className={cn('inline-flex h-3 items-end gap-[2px]', className)}>
      {heights.map((seq, idx) => (
        <motion.span
          key={idx}
          className="h-full w-[2.5px] origin-bottom rounded-full bg-success"
          animate={reduced ? { scaleY: 0.75 } : { scaleY: seq }}
          transition={
            reduced
              ? { duration: 0 }
              : {
                  duration: 0.55 + idx * 0.08,
                  repeat: Infinity,
                  repeatType: 'mirror',
                  ease: 'easeInOut',
                }
          }
        />
      ))}
    </span>
  );
}

export { AnimatePresence, motion, useReducedMotion };
