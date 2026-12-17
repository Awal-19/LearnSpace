import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { cn } from './cn';
import { modalCardVariants, motion, useReducedMotion } from './motion';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  className?: string;
}

/**
 * Built on the native <dialog> element: focus is trapped, Escape closes,
 * and focus returns to the trigger, with no extra dependency.
 */
export function Modal({ open, onClose, title, children, className }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const reduced = useReducedMotion();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
    if (!open && dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className={cn(
        'max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[rgb(var(--glass-border))] bg-surface p-0 text-fg shadow-lg dark:border-onPrimary/20 sm:w-[calc(100%-2rem)]',
        !className?.includes('max-w-') && 'max-w-md',
        'backdrop:bg-primary-950/70 backdrop:backdrop-blur-sm',
        className,
      )}
    >
      <motion.div
        key={open ? 'modal-open' : 'modal-closed'}
        initial={open && !reduced ? 'initial' : false}
        animate="animate"
        variants={modalCardVariants}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 bg-surface p-4 pb-2 sm:p-6 sm:pb-0">
          <h2 id={titleId} className="text-lg">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="-m-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface2 hover:text-fg"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="p-4 pt-3 sm:p-6">{children}</div>
      </motion.div>
    </dialog>
  );
}
