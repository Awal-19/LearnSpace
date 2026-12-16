import {
  AnimatePresence,
  motion,
  MotionConfig,
  useReducedMotion,
  type HTMLMotionProps,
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

export const MOTION_WORKSPACE: Transition = {
  duration: 0.28,
  ease: MOTION_EASE,
};

export const MOTION_SPRING: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.75,
};

export const MOTION_SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 36,
  mass: 0.6,
};

/** Page transitions across all LearnSpace routes (GPU-only transform + opacity). */
export const pageTransitionVariants: Variants = {
  initial: { opacity: 0, y: 10, scale: 0.994 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.24, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    y: -6,
    scale: 0.996,
    transition: { duration: 0.14, ease: MOTION_EASE },
  },
};

/** Full-screen workspace transitions (Assistant, Admin Console, full-canvas sections). */
export const workspaceTransitionVariants: Variants = {
  initial: { opacity: 0, scale: 0.988, y: 6 },
  animate: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: MOTION_WORKSPACE,
  },
  exit: {
    opacity: 0,
    scale: 0.992,
    y: -4,
    transition: { duration: 0.16, ease: MOTION_EASE },
  },
};

/** Slide-over navigation drawer backdrop & panel. */
export const drawerBackdropVariants: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.18, ease: MOTION_EASE } },
  exit: { opacity: 0, transition: { duration: 0.14, ease: MOTION_EASE } },
};

export const drawerPanelVariants: Variants = {
  initial: { x: -296, opacity: 0.96 },
  animate: {
    x: 0,
    opacity: 1,
    transition: { duration: 0.24, ease: MOTION_EASE },
  },
  exit: {
    x: -296,
    opacity: 0.96,
    transition: { duration: 0.18, ease: MOTION_EASE },
  },
};

/** Collapsible panels, alerts, and expandable explanations. */
export const collapseVariants: Variants = {
  initial: { opacity: 0, y: -6, scale: 0.99 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.18, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    y: -4,
    scale: 0.99,
    transition: { duration: 0.12, ease: MOTION_EASE },
  },
};

export const staggerContainerVariants: Variants = {
  hidden: { opacity: 1 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.04,
      delayChildren: 0.015,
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

/** Lightweight GPU-only entrance for Assistant & user chat messages (zero layout shift). */
export const messageVariants: Variants = {
  initial: { opacity: 0, y: 8 },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: MOTION_EASE },
  },
};

/** Smooth quiz step & results transitions. */
export const quizStepVariants: Variants = {
  initial: { opacity: 0, x: 14 },
  animate: {
    opacity: 1,
    x: 0,
    transition: { duration: 0.2, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    x: -14,
    transition: { duration: 0.14, ease: MOTION_EASE },
  },
};

/** Flashcard flip transition (smooth 3D rotateY with subtle lift). */
export const flashcardFlipVariants: Variants = {
  initial: { opacity: 0, rotateY: -72, scale: 0.97 },
  animate: {
    opacity: 1,
    rotateY: 0,
    scale: 1,
    transition: { duration: 0.28, ease: MOTION_EASE },
  },
  exit: {
    opacity: 0,
    rotateY: 72,
    scale: 0.97,
    transition: { duration: 0.16, ease: MOTION_EASE },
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
 * Gentle GPU-accelerated fade + slide + micro-scale page transition keyed by route path.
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

/**
 * Smooth full-screen workspace entrance wrapper (used for Assistant & full-canvas workspaces).
 */
export function WorkspaceTransition({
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
      variants={workspaceTransitionVariants}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Staggered entrance wrapper for dashboard widgets, course cards, posts, and lists. */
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

/**
 * Interactive motion card wrapper with subtle hover elevation and responsive tap feedback.
 * Automatically disables transform motion when `prefers-reduced-motion` is enabled.
 */
export function MotionCard({
  className,
  children,
  interactive = true,
  ...rest
}: HTMLMotionProps<'div'> & { interactive?: boolean }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      whileHover={interactive && !reduced ? { y: -2 } : undefined}
      whileTap={interactive && !reduced ? { scale: 0.992 } : undefined}
      transition={MOTION_FAST}
      className={className}
      {...rest}
    >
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

/** Subtle animated numeric counter for metrics, scores, and live participant counts. */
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
 * Lightweight GPU-only typing/thinking indicator for AWAL Assistant responses.
 * Respects reduced-motion preferences automatically.
 */
export function TypingDots({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  return (
    <span aria-hidden="true" className={cn('inline-flex items-center gap-1', className)}>
      {[0, 1, 2].map((idx) => (
        <motion.span
          key={idx}
          className="h-1.5 w-1.5 rounded-full bg-primary-500 dark:bg-highlightYellow"
          animate={
            reduced
              ? { opacity: 0.7 }
              : {
                  opacity: [0.35, 1, 0.35],
                  scale: [0.85, 1.15, 0.85],
                }
          }
          transition={
            reduced
              ? { duration: 0 }
              : {
                  duration: 0.9,
                  delay: idx * 0.16,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }
          }
        />
      ))}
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
