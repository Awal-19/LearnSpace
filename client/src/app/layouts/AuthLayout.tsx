import { BookOpen, ShieldCheck, TrendingUp, Trophy } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { BrandLogo } from '../../design';
import { ThemeToggle } from '../ThemeToggle';

const featureCards = [
  {
    icon: BookOpen,
    title: 'Access Learning Materials',
    description: 'Explore lecture notes, syllabus lessons, and quality study resources.',
    iconBg: 'bg-primary-100 text-primary-700 dark:bg-primary-800/70 dark:text-primary-300',
  },
  {
    icon: TrendingUp,
    title: 'Track Your Progress',
    description: 'Monitor study streaks, quiz scores, and academic milestones.',
    iconBg: 'bg-highlightYellow text-onYellow',
  },
  {
    icon: Trophy,
    title: 'Achieve Your Goals',
    description: 'Stay focused, prepare with confidence, and excel in every exam.',
    iconBg:
      'bg-primary-900 text-highlightYellow dark:bg-highlightYellow/20 dark:text-highlightYellow',
  },
] as const;

export interface AuthLayoutProps {
  /** Optional direct child used when rendering WelcomePage on `/` without nested routes. */
  children?: ReactNode;
}

/**
 * Unified public Welcome & Authentication layout set over the UCC Sam Jonah Library backdrop.
 * Uses token-driven frosted glass panels that adapt cleanly between light and dark modes.
 */
export function AuthLayout({ children }: AuthLayoutProps) {
  const { pathname } = useLocation();
  const isWelcomeRoute = pathname === '/' || pathname === '/welcome';

  return (
    <div className="auth-canvas relative flex min-h-dvh flex-col overflow-x-clip text-fg">
      {/* Top Header Bar: LearnSpace brand on left, theme toggle on top right */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 pt-5 sm:px-8 sm:pt-7">
        <Link
          to="/"
          aria-label="LearnSpace Home"
          className="inline-flex items-center rounded-2xl bg-surface/90 px-3 py-1.5 shadow-sm ring-1 ring-line/60 transition-opacity hover:opacity-95 dark:bg-transparent dark:p-0 dark:shadow-none dark:ring-0"
        >
          <BrandLogo variant="full" size="md" />
        </Link>

        <ThemeToggle />
      </header>

      {/* Main Responsive Two-Column Split Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-5 sm:px-8 sm:py-8 lg:py-10">
        <div className="grid items-center gap-6 sm:gap-8 lg:grid-cols-[1.12fr_0.88fr] lg:gap-12">
          {/* Left Section — Welcome Introduction & Feature Cards (below auth form on small login/signup screens so inputs are above the fold) */}
          <section
            aria-label="About LearnSpace"
            className={`space-y-5 sm:space-y-6 ${!isWelcomeRoute ? 'order-2 lg:order-1' : 'order-1'}`}
          >
            <div className="space-y-3.5 sm:space-y-4">
              {/* Eyebrow badge */}
              <div className="inline-flex items-center gap-2 rounded-full border border-onPrimary/30 bg-primary-950/55 px-3.5 py-1.5 text-xs font-bold tracking-wide text-onPrimary shadow-md backdrop-blur-md sm:px-4">
                <span className="h-2 w-2 rounded-full bg-highlightYellow" aria-hidden="true" />
                <span>Your Smart Learning Companion</span>
              </div>

              <div className="space-y-2.5 sm:space-y-3">
                {isWelcomeRoute ? (
                  <h1 className="auth-hero-text-shadow font-display text-3xl font-bold leading-[1.08] tracking-[-0.03em] text-onPrimary sm:text-[46px] xl:text-[52px]">
                    Welcome to <span className="text-highlightYellow">LearnSpace!</span>
                  </h1>
                ) : (
                  <h2 className="auth-hero-text-shadow font-display text-3xl font-bold leading-[1.08] tracking-[-0.03em] text-onPrimary sm:text-[46px] xl:text-[52px]">
                    Welcome to <span className="text-highlightYellow">LearnSpace!</span>
                  </h2>
                )}

                <p className="auth-hero-text-shadow max-w-lg text-sm font-semibold leading-relaxed text-onPrimary/95 sm:text-lg">
                  Access quality learning materials, track your progress and achieve more.
                </p>
              </div>
            </div>

            {/* 3 Glassmorphism Feature Cards (stacked on small phones, 3-across on tablet & desktop) */}
            <div className="grid gap-3 sm:grid-cols-3 sm:gap-3.5">
              {featureCards.map(({ icon: Icon, title, description, iconBg }) => (
                <div
                  key={title}
                  className="auth-feature-card group rounded-2xl p-3.5 transition duration-base ease-soft hover:-translate-y-1 hover:shadow-lg sm:p-4"
                >
                  <span
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-xl shadow-sm transition-transform duration-base group-hover:scale-105 ${iconBg}`}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-2.5 font-display text-sm font-bold leading-snug text-fg sm:mt-3">
                    {title}
                  </h3>
                  <p className="mt-1 text-xs font-medium leading-relaxed text-muted">
                    {description}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* Right Section — Translucent Authentication / Welcome Glass Card */}
          <main
            className={`flex w-full justify-center lg:justify-end ${!isWelcomeRoute ? 'order-1 lg:order-2' : 'order-2'}`}
          >
            <div className="auth-form-glass w-full max-w-[440px] rounded-[24px] p-5 sm:rounded-[28px] sm:p-8">
              {children ?? <Outlet />}
            </div>
          </main>
        </div>

        {/* Clean Frosted Footer */}
        <footer className="auth-footer-glass mt-8 flex flex-col gap-3 rounded-2xl px-4 py-3.5 text-xs font-semibold text-muted sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5 lg:mt-10">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-fg">
              <ShieldCheck
                className="h-4 w-4 shrink-0 text-primary-600 dark:text-highlightYellow"
                aria-hidden="true"
              />
              <span>Secure • Reliable • Always Free</span>
            </span>
            <span className="hidden text-line sm:inline" aria-hidden="true">
              |
            </span>
            <span className="inline-flex items-center gap-2">
              <BrandLogo variant="mark" size="xs" decorative />
              <span>LearnSpace – Built for ambitious students.</span>
            </span>
          </div>

          <nav aria-label="Legal documents" className="flex flex-wrap items-center gap-4">
            <Link
              to="/terms-and-conditions"
              className="text-fg/90 underline-offset-4 transition-colors hover:text-primary-600 hover:underline dark:hover:text-highlightYellow"
            >
              Terms and Conditions
            </Link>
            <Link
              to="/privacy-policy"
              className="text-fg/90 underline-offset-4 transition-colors hover:text-primary-600 hover:underline dark:hover:text-highlightYellow"
            >
              Privacy Policy
            </Link>
          </nav>
        </footer>
      </div>
    </div>
  );
}
