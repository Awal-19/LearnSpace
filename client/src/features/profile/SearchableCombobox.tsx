import { Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '../../design';

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string | null;
  id?: string;
}

interface SearchableComboboxProps {
  label: string;
  value: string;
  onChange: (nextValue: string) => void;
  onSelectOption?: (option: SearchableOption) => void;
  onRequestMissing?: (query: string) => void;
  fetchOptions: (query: string) => Promise<SearchableOption[]>;
  placeholder?: string;
  error?: string;
  emptyMessage?: string;
  allowManualEntry?: boolean;
  disabled?: boolean;
}

export function SearchableCombobox({
  label,
  value,
  onChange,
  onSelectOption,
  onRequestMissing,
  fetchOptions,
  placeholder,
  error,
  emptyMessage = 'No matching results found.',
  allowManualEntry = true,
  disabled = false,
}: SearchableComboboxProps) {
  const inputId = useId();
  const listId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const fetchRef = useRef(fetchOptions);
  fetchRef.current = fetchOptions;

  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<SearchableOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetchRef.current(value);
        if (!cancelled) {
          setOptions(res);
          setActiveIndex(-1);
        }
      } catch {
        if (!cancelled) setOptions([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [value, open]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  const trimmed = value.trim();
  const exactMatch = options.some((o) => o.value.toLowerCase() === trimmed.toLowerCase());
  const showManualOption = allowManualEntry && trimmed.length > 0 && !exactMatch;
  const totalItems = options.length + (showManualOption ? 1 : 0);

  const selectValue = (next: string, option?: SearchableOption) => {
    onChange(next);
    if (option && onSelectOption) {
      onSelectOption(option);
    }
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalItems > 0) {
        setActiveIndex((prev) => (prev + 1) % totalItems);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalItems > 0) {
        setActiveIndex((prev) => (prev <= 0 ? totalItems - 1 : prev - 1));
      }
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      if (activeIndex < options.length) {
        const chosen = options[activeIndex]!;
        selectValue(chosen.value, chosen);
      } else if (showManualOption) {
        selectValue(trimmed);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative space-y-1 text-xs">
      <label htmlFor={inputId} className="block font-medium text-fg">
        {label}
      </label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          disabled={disabled}
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          autoComplete="off"
          className={cn(
            'h-11 w-full rounded-full border border-[rgb(var(--glass-border))] bg-[rgb(var(--glass-bg))] pl-10 pr-9 text-sm text-fg placeholder:text-muted shadow-sm focus:border-primary-500 focus:outline-none disabled:opacity-60',
            error && 'border-danger',
          )}
        />
        {value && !disabled ? (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onClick={() => {
              onChange('');
              setOpen(true);
            }}
            className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-surface2 hover:text-fg"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {error ? <p className="px-1 text-xs text-danger">{error}</p> : null}

      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute left-0 right-0 z-50 mt-1 max-h-64 overflow-y-auto rounded-2xl border border-[rgb(var(--glass-border))] bg-surface p-1.5 shadow-xl backdrop-blur-xl"
        >
          {loading ? (
            <li className="px-3 py-2.5 text-xs text-muted">Searching...</li>
          ) : options.length === 0 && !showManualOption ? (
            <li className="px-3 py-2.5 text-xs text-muted">{emptyMessage}</li>
          ) : (
            <>
              {options.map((opt, idx) => (
                <li
                  key={opt.id ?? opt.value}
                  role="option"
                  aria-selected={opt.value.toLowerCase() === trimmed.toLowerCase()}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectValue(opt.value, opt);
                  }}
                  className={cn(
                    'flex min-h-[44px] cursor-pointer flex-col justify-center rounded-xl px-3 py-2 text-left transition-colors',
                    idx === activeIndex
                      ? 'bg-primary-600/15 text-primary-700 dark:text-primary-300'
                      : 'text-fg hover:bg-surface2/80',
                  )}
                >
                  <span className="text-sm font-medium leading-snug">{opt.label}</span>
                  {opt.sublabel ? (
                    <span className="text-[11px] text-muted">{opt.sublabel}</span>
                  ) : null}
                </li>
              ))}
              {options.length === 0 && trimmed.length > 0 ? (
                <li className="px-3 py-1.5 text-[11px] text-muted">{emptyMessage}</li>
              ) : null}
              {showManualOption ? (
                <li
                  role="option"
                  aria-selected={false}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectValue(trimmed);
                  }}
                  className={cn(
                    'mt-0.5 flex min-h-[44px] cursor-pointer items-center rounded-xl border-t border-line/60 px-3 py-2 text-xs font-medium text-primary-700 dark:text-primary-300',
                    activeIndex === options.length ? 'bg-primary-600/15' : 'hover:bg-surface2/80',
                  )}
                >
                  Use &ldquo;{trimmed}&rdquo; manually
                </li>
              ) : null}
              {onRequestMissing ? (
                <li className="mt-0.5 border-t border-line/60 pt-1">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setOpen(false);
                      onRequestMissing(trimmed);
                    }}
                    className="flex min-h-[40px] w-full items-center rounded-xl px-3 py-2 text-left text-xs font-medium text-primary-700 hover:bg-surface2/80 dark:text-primary-300"
                  >
                    Can&apos;t find your institution? Request to add it
                  </button>
                </li>
              ) : null}
            </>
          )}
        </ul>
      ) : null}
    </div>
  );
}
