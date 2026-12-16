import { forwardRef, useId, type InputHTMLAttributes } from 'react';
import { cn } from './cn';
import { motion, MOTION_SPRING_SNAPPY, useReducedMotion } from './motion';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'type'> {
  id?: string;
  label: string;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { id, label, className, checked, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const reduced = useReducedMotion();

  return (
    <label
      htmlFor={inputId}
      className={cn(
        'inline-flex cursor-pointer select-none items-center gap-2 text-[13px] text-fg/90 transition-colors hover:text-fg',
        className,
      )}
    >
      <motion.span
        whileTap={reduced ? undefined : { scale: 0.9 }}
        animate={checked && !reduced ? { scale: [1, 1.12, 1] } : { scale: 1 }}
        transition={MOTION_SPRING_SNAPPY}
        className="inline-flex items-center justify-center"
      >
        <input
          ref={ref}
          id={inputId}
          type="checkbox"
          checked={checked}
          className="h-4 w-4 rounded border-line bg-surface2/50 accent-primary-600 text-primary-600 transition-colors focus:ring-primary-500"
          {...rest}
        />
      </motion.span>
      <span>{label}</span>
    </label>
  );
});
