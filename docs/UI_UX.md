# UI / UX

Goal: **simple, clean, fast, reliable.** Calm and friendly; one primary colour plus neutrals; generous spacing; subtle motion.

## 1. Sitemap

```mermaid
flowchart TD
  P[Public] --> L[/login/]
  P --> S[/signup/]
  P --> F[/forgot-password/]
  P --> R[/reset-password?token/]
  P --> V[/verify-email?token/]
  P --> GC[/auth/callback/]
  A[App, authenticated] --> D[/ Dashboard & Analytics/]
  A --> CR[/courses, /courses/:id/]
  A --> C[/chat, /chat/:id/]
  A --> N[/notes, /notes/:id/]
  A --> DC[/documents, /documents/:id/]
  A --> T[/planner/]
  A --> TT[/timetable/]
  A --> EX[/exams/]
  A --> FO[/focus/]
  A --> ST[/study: SM-2 flashcards, quizzes/]
  ST --> DK[/study/decks/:id/]
  ST --> QZ[/study/quizzes/:id/]
  A --> GR[/grades: GPA calculator/]
  A --> PR[/profile/]
  A --> SE[/settings: preferences & export/]
  A --> MR[/more/]
  A --> AD[/admin/*/]
  A --> NF[404 Not found]
```

Navigation: left sidebar on ≥ 1024 px (`Dashboard`, `Courses`, `Assistant`, `Notes`, `Documents`, `Planner`, `Timetable`, `Exams`, `Focus`, `Study`, `Grades`, plus `Profile`/`Settings` at bottom); bottom tab bar on mobile (`Home`, `Assistant`, `Notes`, `Documents`, `Planner`, `More` — where `/more` links cleanly to `Courses`, `Timetable`, `Exams`, `Focus`, `Study`, `Grades`, `Profile`, `Settings`, and `Admin` for admins). Top bar: page title, notification bell, theme toggle, avatar menu.

## 2. Key user flows

**New user:** Sign up → dashboard with verify-email banner → empty states point to "Ask the tutor", "Create a note", "Start a focus session".

**Login:** `/login` → (validation inline) → dashboard or the `?next=` page. Failure shows a form-level alert; locked accounts show a countdown.

**Ask the tutor:** Assistant → New chat → type → tokens stream → copy / quick actions under reply → conversation appears in the list, renamed from first message.

**Notes to practice:** Notes → open note → "Summarize" / "Make flashcards" / "Make quiz" → result page → study → score saved.

**Focus:** Focus → pick task (optional) → Start → complete → toast "25 min logged" → streak updates.

```mermaid
flowchart LR
  N[Note] -->|Summarize| SUM[Summary panel]
  N -->|Make flashcards| DK[Deck]
  N -->|Make quiz| QZ[Quiz]
  QZ --> RES[Results + explanations] --> HIST[Score history]
  DK --> STUDY[Flip through cards]
```

## 3. Wireframes (low fidelity)

### Login / Sign-up (≥ 1024 px)

```
┌───────────────────────────────┬──────────────────────────────────┐
│  ░░ animated gradient ░░░░░░  │  LearnSpace ◐                    │
│  ░  floating shapes     ░░░░  │                                  │
│  ░  "Learn better,      ░░░░  │  Welcome back                    │
│  ░   together with AI"  ░░░░  │  Log in to continue              │
│  ░  • tutor • notes     ░░░░  │  [ Continue with Google ]        │
│  ░  • quizzes • focus   ░░░░  │  ───────── or ─────────          │
│  ░░░░░░░░░░░░░░░░░░░░░░░░░░░  │  Email    [______________]       │
│                               │  Password [__________] 👁        │
│                               │  ☐ Remember me   Forgot password?│
│                               │  [        Log in         ]       │
│                               │  New here? Create an account     │
└───────────────────────────────┴──────────────────────────────────┘
```

Mobile: gradient becomes a short header strip; form below. Sign-up adds Name and a live password-strength/requirements checklist.

### Dashboard

```
┌ Sidebar ┬────────────────────────────────────────────────────────┐
│ ◼ Home  │ Good evening, Ama 👋              🔔  ◐  (avatar)       │
│ 💬 Chat │ ┌ Streak ─┐ ┌ This week ┐ ┌ Quick links ──────────────┐ │
│ 📝 Notes│ │ 🔥 5 day│ │ 6.3 hours │ │ [New chat][New note]      │ │
│ ✅ Plan │ └─────────┘ └───────────┘ │ [Start focus][Make quiz]  │ │
│ ⏱ Focus │ ┌ Today's tasks ─────────┐└───────────────────────────┘ │
│ 🎓 Study│ │ ☐ Read ch.4  (due 5pm) │ ┌ Recent chats ────────────┐  │
│         │ │ ☑ Lab report           │ │ Recursion basics         │  │
│ Profile │ │ + Add task             │ │ Organic chem reactions   │  │
└─────────┴────────────────────────────────────────────────────────┘
```

### AI Assistant

````
┌ Conversations ──┬─────────────────────────────────────────────┐
│ [+ New chat]    │ Recursion basics            ✎ rename  🗑      │
│ 🔍 search       │ ──────────────────────────────────────────  │
│ ▸ Recursion     │            You: Explain recursion           │
│   Organic chem  │ Tutor: Think of Russian dolls… ⧉ copy       │
│                 │   ```python … ```  ⧉                         │
│                 │   [Explain simply][Example][Quiz me][Summarize]│
│                 │ ┌──────────────────────────────────┐ ⏹/➤    │
│                 │ │ Ask anything…  (Enter to send)   │ 12k/100k│
│                 │ └──────────────────────────────────┘ tokens  │
└─────────────────┴─────────────────────────────────────────────┘
````

Mobile: conversation list is a drawer.

### Profile

```
[Avatar ⬆]  Ama Mensah  · ama@uni.edu ✓
┌ Stats ────────────────────────────────────────────────┐
│ 🔥 5-day streak │ ⏱ 38.5 h │ 📝 14 notes │ 🎯 9 quizzes │
└───────────────────────────────────────────────────────┘
Tabs: Details | Security
Details: Name, Student ID, Programme, Level, University, Bio  [Save]
Security: Change password · Log out everywhere · Danger zone: Delete account
```

### Notes / Planner / Focus / Study (summaries)

- **Notes:** left course list + search; middle note list; right editor (Markdown write/preview tabs, course select, Summarize / Flashcards / Quiz buttons). Mobile: stacked views.
- **Planner:** tabs Today · Upcoming · Overdue · Done; task rows with checkbox, due chip, course chip, priority dot; "+ Add task" opens a drawer with reminder select.
- **Focus:** large circular timer, Focus/Short/Long tabs, Start/Pause/Reset, optional task select, today's total below.
- **Study:** Decks and Quizzes tabs; deck study mode is a single flip card with "Again / Got it"; quiz is one question per screen with progress bar; results show score ring, per-question explanations, and a line chart of past scores.

## 4. Screen states (required for every screen)

| State          | Pattern                                                                                                                            |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Loading        | Skeletons shaped like final content (no spinners over blank pages); button-level spinners for submits                              |
| Empty          | Friendly illustration/emoji, one sentence, one primary action                                                                      |
| Error          | Inline `ErrorState` with message and **Retry**; form errors next to fields + a summary `role="alert"`; toasts for transient errors |
| Offline / slow | Banner "You're offline" when `navigator.onLine` is false; retries via TanStack Query                                               |
| Unverified     | Dismissible banner with "Resend email"; AI buttons show a tooltip explaining why disabled                                          |

## 5. Design tokens (single source of truth)

Defined once in `client/src/design/tokens.css` as CSS RGB channel variables, consumed by Tailwind in `client/tailwind.config.ts` and documented in full in [`docs/DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md). Components never use raw hex values.

The palette aligns directly with the official LearnSpace brand logo: **Deep Navy (`#071F55`)**, **Brand Blue (`#1769E8` / `#60A5FA`)**, **Brand Red (`#E52525` / `#C81E1E` / `#FF6B6B`)**, **Brand Yellow (`#FFC107`)**, and **White (`#FFFFFF` / `#F7F9FC`)**, while keeping **Danger Red (`#B91C1C` / `#F87171`)** strictly separate for errors and destructive actions. Text on yellow is always Deep Navy (`#071F55`).

```css
:root {
  /* Key semantic brand channels (full 50–950/900 scales live in client/src/design/tokens.css) */
  --color-primary-400: 96 165 250; /* #60A5FA Sky Blue */
  --color-primary-600: 23 105 232; /* #1769E8 Brand Interactive Blue */
  --color-primary-900: 7 31 85; /* #071F55 Brand Deep Navy */
  --color-yellow-400: 255 193 7; /* #FFC107 Brand Yellow */
  --color-coral-500: 229 37 37; /* #E52525 Brand Red */
  --color-bg: 247 249 252; /* #F7F9FC Soft White */
  --color-surface: 255 255 255; /* #FFFFFF Pure White */
  --color-surface-2: 241 245 249; /* #F1F5F9 */
  --color-border: 217 226 236; /* #D9E2EC */
  --color-text: 7 31 85; /* #071F55 Deep Navy Ink */
  --color-text-muted: 71 85 105; /* #475569 */
  --color-on-primary: 255 255 255; /* #FFFFFF */
  --color-on-yellow: 7 31 85; /* #071F55 */
  --color-accent-red: 200 30 30; /* #C81E1E Text-safe brand red */
  --color-accent-red-fill: 200 30 30; /* #C81E1E CTA-safe brand red */
  --color-success: 21 128 61; /* #15803D */
  --color-warning: 180 83 9; /* #B45309 */
  --color-danger: 185 28 28; /* #B91C1C Separate Danger Red */
  --color-info: 23 105 232; /* #1769E8 */

  /* Typography */
  --font-sans: 'Inter Variable', 'Inter', system-ui, sans-serif;
  --font-display: 'Poppins', 'Inter Variable', sans-serif;
  --text-xs: 0.75rem;
  --text-sm: 0.875rem;
  --text-base: 1rem;
  --text-lg: 1.125rem;
  --text-xl: 1.25rem;
  --text-2xl: 1.5rem;
  --text-3xl: 1.875rem;

  /* Spacing (4px base) */
  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 0.75rem;
  --space-4: 1rem;
  --space-6: 1.5rem;
  --space-8: 2rem;
  --space-12: 3rem;

  /* Shape and depth */
  --radius-sm: 0.5rem;
  --radius-md: 0.75rem;
  --radius-lg: 1rem;
  --radius-xl: 1.5rem;
  --radius-full: 9999px;
  --shadow-sm: 0 1px 3px rgb(11 18 32 / 0.06);
  --shadow-md: 0 8px 24px -6px rgb(15 27 61 / 0.1);
  --shadow-lg: 0 18px 44px -10px rgb(15 27 61 / 0.16);

  /* Motion */
  --ease: cubic-bezier(0.2, 0.8, 0.2, 1);
  --dur-fast: 120ms;
  --dur-base: 200ms;
  --dur-slow: 400ms;
  /* Layout */
  --sidebar-w: 16rem;
  --content-max: 72rem;
}
.dark {
  --color-bg: 5 18 51; /* #051233 Deep Navy Canvas */
  --color-surface: 7 31 85; /* #071F55 Brand Deep Navy Glass Surface */
  --color-surface-2: 12 43 115; /* #0C2B73 */
  --color-border: 148 163 184 / 0.24;
  --color-text: 255 255 255; /* #FFFFFF Crisp White */
  --color-text-muted: 203 213 225; /* #CBD5E1 */
  --color-primary-50: 7 31 85;
  --color-primary-100: 13 55 138;
  --color-primary-500: 96 165 250; /* #60A5FA Sky Blue accent on dark */
  --color-accent-red: 255 107 107; /* #FF6B6B */
  --color-danger: 248 113 113; /* #F87171 */
  --color-success: 74 222 128; /* #4ADE80 */
  --color-warning: 255 193 7; /* #FFC107 */
}
@media (prefers-reduced-motion: reduce) {
  :root {
    --dur-fast: 0ms;
    --dur-base: 0ms;
    --dur-slow: 0ms;
  }
}
@media (prefers-reduced-transparency: reduce) {
  :root {
    --glass-bg: 255 255 255 / 0.99;
    --backdrop-blur: 0px;
  }
  .dark {
    --glass-bg: 15 27 61 / 0.99;
    --backdrop-blur: 0px;
  }
}
```

Contrast: verified automatically by `client/src/design/colorTokens.test.ts` (all Light & Dark semantic pairs `>= 4.5:1` WCAG AA). Breakpoints (Tailwind): `sm 640`, `md 768`, `lg 1024`, `xl 1280`.

## 6. Components (design system, Phase 1)

Button (primary/secondary/ghost/danger, loading), IconButton, Input, PasswordInput, Textarea, Select, Checkbox, Switch, Field (label + hint + error), Card, Badge, Avatar, Tabs, Modal/Drawer (focus trap), Toast, Tooltip, Skeleton, EmptyState, ErrorState, Spinner, ProgressRing, ThemeToggle, Markdown.

## 7. Motion and microinteractions

Fade/slide-up on page enter (200 ms); button press scale 0.98; input focus ring grows; error shake once (disabled with reduced motion); animated gradient background on the auth panel (CSS only, GPU-friendly, paused under reduced motion); streaming text appears without layout jump; checkbox completion animates strike-through.

## 8. Accessibility checklist

Visible labels on all inputs · `aria-invalid` + `aria-describedby` for errors · focus-visible rings (2 px primary) · skip-to-content link · logical heading order · modals trap focus and restore it · `aria-live="polite"` for streamed replies and toasts · icons have text or `aria-label` · targets ≥ 44 px on mobile · works with keyboard only (including chat, timer, tabs) · colour is never the only signal · timer announces completion.

## 9. Admin Console UI

- **Layout:** Dedicated collapsible sidebar (`Overview`, `Users`, `AI Usage`, `Content`, `Learning`, `Announcements`, `Feedback`, `Audit Log`, `System`, `Settings`, `Reports`, plus `Team` and `Platform Settings` for `super_admin`), top bar with search, light/dark toggle, and admin profile menu.
- **Data & Feedback:** Tables include sticky headers, filters, sorting, loading skeletons, empty states, and confirmation modals for destructive or moderation actions. Charts use `recharts` and display empty states when no data exists. `AdminLearningPage` aggregates platform-wide academic counts (courses, timetable classes, exams, revision plans, quizzes, SM-2 card reviews, study documents, GPA records, notes, tasks, study hours) without exposing private student records.
- **Student Integration:** `AppLayout` surfaces active announcements, maintenance mode banners, and a floating **Feedback** modal for bug, suggestion, and abuse reports.

## Community & Collaboration UI

- **Navigation & Dashboard:** Accessible via **Community** in the desktop sidebar and mobile **More** menu, plus a **Course Community** liquid-glass card on the Dashboard showing recent activity, unanswered questions, and study groups.
- **Screens:** `CommunityHomePage`, `CourseCommunityPage` (Q&A feed, Ask AWAL first, threaded post detail, Study Groups, Shared Resources, Classmates), and `StudyGroupPage` (pinned composer chat, math rendering, shared tasks with Planner sync, Focus timer).

## Ghanaian SHS Experience Architecture

- **Central Config (`client/src/app/experience.ts`):** `EXPERIENCE_CONFIG` + `useExperience()` drive navigation (`Sidebar`, `BottomNav`, `MorePage`, `TopBar`), wording (`Subjects`, `Teacher`, `Term 1–3`, `SHS 1–3`, `Class notes and handouts`, `Exam Prep (WASSCE)`), feature visibility (hiding GPA, credits, course codes), and AI quick actions (`Test me`) from the server-authenticated `learnerType`.
- **Dedicated SHS Dashboard (`ShsDashboardPage`):** Replaces the university dashboard for SHS students with greeting + streak + getting-started checklist, quick actions, WASSCE countdown ring, My Subjects tiles, Today's Study Plan, Daily Challenge, Weak Topics, Continue Studying, Focus & Badges, and Tip of the Day.
- **Admin Preview:** Admins can preview the SHS dashboard read-only via `/?preview=shs` from **Admin -> SHS & Safety**.
