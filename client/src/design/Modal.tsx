import { X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from './cn';
import {
  AnimatePresence,
  drawerBackdropVariants,
  modalCardVariants,
  motion,
  MOTION_EASE,
  useReducedMotion,
} from './motion';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}

const bottomSheetVariants = {
  initial: { y: '100%', opacity: 0.96 },
  animate: {
    y: 0,
    opacity: 1,
    transition: { duration: 0.22, ease: MOTION_EASE },
  },
  exit: {
    y: '100%',
    opacity: 0.96,
    transition: { duration: 0.16, ease: MOTION_EASE },
  },
};

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setIsMobile(window.innerWidth < 640);
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return isMobile;
}

/**
 * Responsive compact popup panel:
 * - Mobile (<640px): compact bottom sheet sliding up smoothly from the bottom edge,
 *   rounded top corners, content-sized up to 80dvh, safe-area aware, subtle dimmed backdrop.
 * - Desktop (>=640px): compact centred modal (~480px max width, up to 80dvh).
 */
export function Modal({ open, onClose, title, children, className }: ModalProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();
  const reduced = useReducedMotion();
  const isMobile = useIsMobileViewport();

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const content = (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center px-2 pt-12 sm:items-center sm:p-4">
          {/* Subtle dimmed overlay; tapping outside dismisses */}
          <motion.button
            key="modal-backdrop"
            type="button"
            tabIndex={-1}
            aria-label="Dismiss dialog"
            variants={drawerBackdropVariants}
            initial={reduced ? { opacity: 1 } : 'initial'}
            animate="animate"
            exit="exit"
            onClick={onClose}
            className="fixed inset-0 cursor-default bg-primary-950/45 backdrop-blur-[2px]"
          />

          <motion.div
            key={isMobile ? 'modal-sheet-mobile' : 'modal-card-desktop'}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            variants={isMobile ? bottomSheetVariants : modalCardVariants}
            initial={reduced ? { opacity: 0 } : 'initial'}
            animate="animate"
            exit={reduced ? { opacity: 0 } : 'exit'}
            className={cn(
              'relative z-10 flex max-h-[80dvh] w-full flex-col overflow-hidden rounded-t-[24px] rounded-b-none border border-b-0 border-[rgb(var(--glass-border))] bg-surface text-fg shadow-2xl dark:border-onPrimary/20 sm:rounded-2xl sm:border-b',
              !className?.includes('max-w-') && 'max-w-[480px]',
              className,
            )}
            style={isMobile ? { paddingBottom: 'env(safe-area-inset-bottom, 0px)' } : undefined}
          >
            {/* Subtle mobile grab handle */}
            <div className="flex shrink-0 justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <span className="h-1 w-10 rounded-full bg-line/90" />
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line/60 bg-surface px-5 pb-3 pt-2.5 sm:px-6 sm:py-3.5">
              <h2
                id={titleId}
                className="min-w-0 truncate font-display text-base font-bold text-fg sm:text-lg"
              >
                {title}
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close dialog"
                className="-mr-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface2 hover:text-fg"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6 sm:py-5">
              {children}
            </div>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return content;
  return createPortal(content, document.body);
}
