import { Moon, Sun } from 'lucide-react';
import { useTheme } from './ThemeProvider';

export function ThemeToggle() {
  const { resolved, toggle } = useTheme();
  const isDark = resolved === 'dark';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={isDark}
      className="glass-white inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition duration-fast ease-soft hover:border-highlightYellow hover:text-fg"
    >
      {isDark ? (
        <Sun className="h-4 w-4 text-highlightYellow" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 text-primary-700" aria-hidden="true" />
      )}
    </button>
  );
}
