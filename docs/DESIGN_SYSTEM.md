# LearnSpace Design System — Official Brand Identity

LearnSpace's visual system aligns directly with the official LearnSpace brand mark (**open book + graduation cap**, deep navy, blue, red, yellow, and white) paired with calm, translucent liquid-glass surfaces in both Light and Dark mode.

- Official Brand Assets:
  - [`client/public/brand/learnspace-logo.png`](../client/public/brand/learnspace-logo.png) — Official horizontal full lockup
  - [`client/public/brand/learnspace-mark.png`](../client/public/brand/learnspace-mark.png) — Square open-book & graduation-cap emblem
  - [`client/public/brand/favicon-32.png`](../client/public/brand/favicon-32.png), `favicon-64.png`, [`client/public/favicon.svg`](../client/public/favicon.svg) — Tab favicons
  - [`client/public/brand/apple-touch-icon.png`](../client/public/brand/apple-touch-icon.png), `icon-192.png`, `icon-512.png`, [`client/public/manifest.webmanifest`](../client/public/manifest.webmanifest) — Apple touch & PWA maskable icons
- Reusable Brand Component: [`BrandLogo.tsx`](../client/src/design/BrandLogo.tsx) (`full`, `mark`, and `lockup` variants)
- CSS Tokens, Tailwind & Chart Constants: [`tokens.css`](../client/src/design/tokens.css), [`tailwind.config.ts`](../client/tailwind.config.ts), [`palette.ts`](../client/src/design/palette.ts)
- Automated Guardrails: [`colorTokens.test.ts`](../client/src/design/colorTokens.test.ts) & [`eslint.config.mjs`](../eslint.config.mjs)

---

## 1. Official Brand Palette

| Brand Role                         | Primary Hex                                     | Usage                                                                                                |
| :--------------------------------- | :---------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| **Deep Navy** (Primary Brand)      | `#071F55`                                       | Primary ink (light), brand surfaces & glass panels (dark), navbar theme colour, headings             |
| **Brand Blue** (Interactive)       | `#1769E8`                                       | Buttons, active navigation, links, focus rings, Sky `#60A5FA` hovers/dark links                      |
| **Brand Red** (Balanced Accent)    | `#E52525` (`#C81E1E` CTA / `#FF6B6B` dark text) | `Space` wordmark highlight, countdowns, subtle brand badges — **never** errors or delete buttons     |
| **Brand Yellow** (Balanced Accent) | `#FFC107`                                       | Highlights, streak badges, Daily Challenge, Super Admin chips (ink is ALWAYS `#071F55`, never white) |
| **White**                          | `#FFFFFF` (`#F7F9FC` canvas)                    | Light surfaces, button text on Blue/Navy, dark-mode primary typography                               |
| **Danger Red** (Isolated Errors)   | `#B91C1C` (`#F87171` dark)                      | Form validation, destructive confirmations, alerts (paired with icon/label)                          |

---

## 2. WCAG AA Contrast Verification (`colorTokens.test.ts`)

All paired semantic tokens in `client/src/design/tokens.css` meet WCAG 2.1 AA (`>= 4.5:1`):

- **Light Mode:** `#071F55` on `#FFFFFF` (`15.72:1`), `#475569` on `#FFFFFF` (`7.58:1`), `#FFFFFF` on `#1769E8` (`4.97:1`), `#071F55` on `#FFC107` (`9.64:1`), `#C81E1E` on `#FFFFFF` (`5.74:1`), `#B91C1C` on `#FFFFFF` (`6.47:1`), `#15803D` on `#FFFFFF` (`5.02:1`).
- **Dark Mode (`#071F55` surface / `#051233` canvas):** `#FFFFFF` on `#071F55` (`15.72:1`), `#CBD5E1` on `#071F55` (`9.81:1`), `#60A5FA` on `#071F55` (`6.18:1`), `#FFC107` on `#071F55` (`9.64:1`), `#FF6B6B` on `#071F55` (`5.66:1`), `#F87171` on `#071F55` (`5.68:1`), `#4ADE80` on `#071F55` (`9.02:1`).

---

## 3. External Email Templates (`server/src/lib/email.ts`)

- Background canvas: `#F7F9FC`
- Card surface: `#FFFFFF` (top accent `#FFC107`, border `#D9E2EC`)
- Header wordmark: `#071F55` (`Learn`) + `#E52525` (`Space`)
- Primary CTA fill: `#1769E8` (text `#FFFFFF`)
- Muted footer ink: `#475569`
- Warning / withdrawal link: `#B91C1C`

---

## 4. Single Background Layer & Frosted Glass Architecture

LearnSpace renders **one** fixed background layer ([`AppBackdrop.tsx`](../client/src/app/AppBackdrop.tsx)) via [`RootShell.tsx`](../client/src/app/RootShell.tsx) above every route so toggling between Light and Dark mode **never** reloads, remounts, crops, or moves the photograph.

### Per-Area Photos (chosen by route/learner type, never by theme)

All backdrop assets live locally in `client/public/brand/` as responsive AVIF & WebP (`768`, `1280`, `1920` px) with immutable 1-year caching in [`client/nginx.conf`](../client/nginx.conf). They are original architectural interiors with no identifiable people, text, logos, or watermarks.

| Area         | Route / Learner                   | Assets                                      | 1280px Size                 |
| :----------- | :-------------------------------- | :------------------------------------------ | :-------------------------- |
| `university` | Default student dashboard & pages | `bg-university-{768,1280,1920}.{avif,webp}` | 42.5 KB AVIF / 67.1 KB WebP |
| `shs`        | SHS student dashboard & spaces    | `bg-shs-{768,1280,1920}.{avif,webp}`        | 54.1 KB AVIF / 86.8 KB WebP |
| `admin`      | `/admin` & Super Admin console    | `bg-admin-{768,1280,1920}.{avif,webp}`      | 46.8 KB AVIF / 80.7 KB WebP |
| `auth`       | Login, sign-up, verify, invite    | Reuses `bg-university-*`                    | 42.5 KB AVIF / 67.1 KB WebP |

### Mode Tint & Glass Tokens (`client/src/design/tokens.css`)

- **Light Mode (High-Legibility Frosted Porcelain):** Cool white-blue tint (`22–34%` opacity) with soft top-right Sun Yellow (`24%`) and bottom-left Coral (`16%`) glows, plus a calm `4px` blur on the photo layer in light mode only (`0px` in dark mode). Panels use near-solid frosted porcelain glass (`--glass-bg: 255 255 255 / 0.86`, `--glass-bg-shell: 255 255 255 / 0.88`, `--glass-bg-elevated: 255 255 255 / 0.95`, `--backdrop-blur: 30px`, `--backdrop-saturate: 1.6`). Inputs use near-solid white (`--color-input-bg: 255 255 255 / 0.97`) with a clear `1px` navy border (`--color-input-border: 15 27 61 / 0.25`). Text uses `#0B0E14` (`--color-text`), `#2E3A52` (`--color-text-muted`), and `#475569` (`--color-placeholder`) with heavier weights (headings `700`, labels/nav `600`, body/inputs `500` at `16px`).
- **Background Strength setting (`Settings → Appearance`):** Sets `data-backdrop-strength="low" | "medium" | "high"` on `<html>` (persisted in `localStorage['ls-backdrop-strength']`, pre-paint applied in `theme-init.js`) for **both** Light and Dark mode. `Low` uses `94%` card opacity / `6px` photo blur; `Medium` (default) uses `86%` / `4px`; `High` uses `78%` / `2px`.
- **Dark Mode (High-Legibility Frosted Navy):** Deep navy tint (`62–72%` opacity) with subtle yellow/coral/blue glows and a matching `4px` photo blur. Panels use near-solid frosted navy glass (`--glass-bg: 15 27 61 / 0.86`, `--glass-bg-shell: 15 27 61 / 0.88`, `--glass-bg-elevated: 15 27 61 / 0.95`, `--backdrop-blur: 30px`, `--backdrop-saturate: 1.6`). Inputs use near-solid dark navy (`--color-input-bg: 11 18 32 / 0.94`) with a crisp `1px` light border (`28%`). Text uses `#FFFFFF` (`--color-text`), `#E2E8F0` (`--color-text-muted`), and `#CBD5E1` (`--color-placeholder`) with the same heavier weights (`700` headings, `600` labels/nav, `500` body/inputs).
- **Pre-paint & Persistence:** [`client/public/theme-init.js`](../client/public/theme-init.js) sets `.dark`, `data-theme`, `colorScheme`, and `<meta name="theme-color">` before first paint. Authenticated toggles persist to both `localStorage['ls-theme']` and `PATCH /users/me/settings`. Only the tint layer and panel colours transition (`--dur-theme: 250ms`), respecting `prefers-reduced-motion`.
- **Resilience & Fallbacks:** A solid gradient fallback renders underneath; `Save-Data` and image load errors fall back gracefully without blanking the app; `backdrop-filter` is restricted to large surfaces (`.glass-shell`, `.liquid-glass`, hero cards) with `@supports not (backdrop-filter: blur(1px))` and `@media (prefers-reduced-transparency: reduce)` solid translucent fallbacks (`--glass-fallback-bg`).
- **Instant Theme-Switching Performance Rules:**
  - **No theme state at the React root:** [`ThemeProvider.tsx`](../client/src/app/ThemeProvider.tsx) uses a module-level external store with `useSyncExternalStore`, so toggling theme never re-renders pages, cards, or charts.
  - **No awaiting the server for theme:** Clicking the toggle flips `data-theme`, `.dark`, `colorScheme`, `<meta name="theme-color">`, and `localStorage['ls-theme']` **synchronously**; `PATCH /users/me/settings` runs debounced in the background with quiet retry.
  - **No `transition: all` on theme-sensitive surfaces:** During the switch, `html.theme-switching` temporarily disables all transitions for an instant flicker-free swap (removed after the next paint), and `--backdrop-blur` stays identical across light and dark modes (`20px` desktop, `12px` mobile) so Chromium never rebuilds the blur kernel.
  - **Background layer containment:** `.app-backdrop-root` uses `contain: layout style paint` and `.app-backdrop-tint` uses `contain: paint`.
- **Interactive In-Chat Quiz Cards (`ChatQuizCard.tsx`):** Rendered inside assistant messages using `.liquid-glass` with high-contrast radio/checkbox rows (`min-h-11`, `>= 44px` tap target), filled circular radio dot + subtle tinted selection (no left-edge bars, no sparkle icons), `divide-y` question dividers, KaTeX math support, and server-side answer marking.
