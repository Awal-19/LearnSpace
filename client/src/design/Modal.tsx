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
 * Compact floating modal built on the native <dialog> element:
 * centred on desktop (~480px max width) and mobile (16px edge margins),
 * content-sized up to 80dvh with independent inner scrolling and subtle backdrop.
 */
export function Modal({ open, onClose, title, children, className }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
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

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const handleBackdropClick = (e: MouseEvent) => {
      if (e.target === dialog) {
        onCloseRef.current();
      }
    };
    dialog.addEventListener('click', handleBackdropClick);
    return () => dialog.removeEventListener('click', handleBackdropClick);
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className={cn(
        'fixed inset-0 m-auto h-fit max-h-[80dvh] w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-[rgb(var(--glass-border))] bg-surface p-0 text-fg shadow-2xl dark:border-onPrimary/20 sm:w-[calc(100vw-3rem)]',
        !className?.includes('max-w-') && 'max-w-[480px]',
        'backdrop:bg-primary-950/45 backdrop:backdrop-blur-[2px]',
        className,
      )}
    >
      <motion.div
        key={open ? 'modal-open' : 'modal-closed'}
        initial={open && !reduced ? 'initial' : false}
        animate="animate"
        variants={modalCardVariants}
        className="flex max-h-[80dvh] flex-col overflow-hidden"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line/60 bg-surface px-5 py-3.5 sm:px-6">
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
    </dialog>
  );
}
