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
