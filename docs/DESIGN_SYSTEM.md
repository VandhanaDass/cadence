# Cadence Design System

**Identity:** **Cadence — Listen. Watch. Connect.**  
**Direction:** 65% futuristic and immersive, 35% creative and social. Restrained atmospheric glows, crisp typography, accessible controls, and expressive room surfaces without heavy continuous visual noise.

---

## 1. Color & Theme Architecture

Cadence supports three theme modes managed by [`ThemeProvider`](../src/context/ThemeContext.tsx) and tokenized in [`src/styles/tokens.css`](../src/styles/tokens.css):

- **Dark (`.dark` — Default):** Deep obsidian and navy (`#060812` base, `#0a0e1d` elevated rail, `#0e1428` cards, `#131b35` elevated containers) paired with electric violet (`#7c3aed`), indigo (`#4f46e5`), cyan (`#38bdf8`), and fuchsia/pink (`#ec4899`) accents.
- **Light (`.light`):** Warm ivory (`#faf8f5` base, `#ffffff` cards, `#f3effa` lavender tinted rails) paired with violet (`#6d28d9`), sky cyan (`#0284c7`), and pink (`#db2777`) accents and subtle plum-slate ink (`#16132b`).
- **System (`system`):** Dynamically resolves `window.matchMedia('(prefers-color-scheme: dark)')` and updates live when OS appearance changes.

### Persistence & Anti-Flash
1. Selected mode (`dark | light | system`) persists under `localStorage['cadence.theme.mode']`.
2. An inline script in [`index.html`](../index.html) resolves `.dark` / `.light` before React mounts to eliminate theme flicker on refresh.

### Core Semantic CSS Tokens
| Token | Role |
|---|---|
| `--cadence-bg`, `--cadence-bg-elevated` | Primary page canvas and navigation rails |
| `--cadence-surface`, `--cadence-surface-elevated`, `--cadence-surface-muted`, `--cadence-surface-hover` | Card, popover, pill, and hover backgrounds |
| `--cadence-text`, `--cadence-text-secondary`, `--cadence-text-muted`, `--cadence-text-inverse` | Primary headings, body copy, captions, inverse button labels |
| `--cadence-border`, `--cadence-border-strong`, `--cadence-divider` | Hairline separators and interactive control outlines |
| `--cadence-accent-primary`, `--cadence-accent-secondary`, `--cadence-accent-cyan`, `--cadence-accent-pink` | Brand CTAs, active tabs, live indicators |
| `--cadence-success`, `--cadence-warning`, `--cadence-error`, `--cadence-info` | Status badges, validation errors, toast tones |
| `--cadence-ring` | High-contrast keyboard `:focus-visible` ring matching active theme |
| `--cadence-shadow-sm`, `--cadence-shadow-card`, `--cadence-shadow-elevated`, `--cadence-shadow-glow` | Surface elevation scale |
| `--cadence-z-sticky`, `--cadence-z-nav`, `--cadence-z-drawer`, `--cadence-z-modal`, `--cadence-z-popover`, `--cadence-z-toast`, `--cadence-z-tooltip` | Predictable stacking layers |

---

## 2. Typography & Icons

- **Display / Headings:** `"Space Grotesk"` (`h1`–`h4`, `.font-display`, tight `-0.02em` tracking).
- **UI & Body Copy:** `"Plus Jakarta Sans"` (`--cadence-text-body`, `--cadence-text-small`, `--cadence-text-caption`).
- **Scale Tokens:** `--cadence-text-display` (`clamp(2rem, 4vw, 3.25rem)`), `--cadence-text-h1`, `--cadence-text-h2`, `--cadence-text-h3`.
- **Icons:** `lucide-react`, standardized at `h-3.5 w-3.5` (inline pills), `h-4 w-4` (nav/inputs/buttons), and `h-5 w-5` / `h-6 w-6` (empty states & primary tiles), marked `aria-hidden="true"` when decorative.

---

## 3. Spacing, Layout & Responsive Breakpoints

- **App Shell ([`AppLayout`](../src/layouts/AppLayout.tsx)):** Sticky [`TopBar`](../src/components/layout/TopBar.tsx), desktop `256px` left [`Sidebar`](../src/components/layout/Sidebar.tsx) (`lg+`), fluid main outlet, optional `320px` contextual right panel (`xl+`), persistent [`MiniPlayerSlot`](../src/components/layout/MiniPlayerSlot.tsx), and touch-friendly [`MobileNav`](../src/components/layout/MobileNav.tsx) (`< lg`, `min-h-[44px]` targets).
- **Breakpoints Tested:** Small mobile (`360px`), large mobile (`430px`), tablet (`768px`), laptop (`1280px`), desktop wide (`1536px`). `overflow-x: clip` prevents accidental horizontal scroll.

---

## 4. Reusable UI Components (`src/components/ui` & `src/components/common`)

- **Actions:** `Button` (`primary`, `secondary`, `outline`, `ghost`, `danger`, `loading`), `IconButton`, `LinkButton`.
- **Forms:** `Input`, `Textarea`, `Select` (Radix Select), `Switch` (Radix Switch), `Slider` (Radix Slider).
- **Surfaces & Navigation:** `Card` (`default`, `glass`, `elevated`), `InteractiveCard`, `Tabs` (Radix Tabs), `Dialog` & `ConfirmDialog` (Radix Dialog), `DropdownMenu` (Radix Dropdown), `Tooltip` / `TooltipLabel` (Radix Tooltip).
- **Social & Feedback:** `Badge`, `StatusIndicator`, `Avatar`, `AvatarGroup`, `ThemeToggle`, `ToastProvider` (`useToast`), `Skeleton` / `SkeletonCard` / `SkeletonRow`, `LoadingGrid`, `EmptyState`, `ErrorState`.

---

## 5. Animation & Accessibility Guidelines

- Wrapped globally in `<MotionRoot>` (`MotionConfig reducedMotion="user"`) inside [`src/components/motion/MotionPrimitives.tsx`](../src/components/motion/MotionPrimitives.tsx).
- GPU-only transforms (`translateY`, `scale`, `opacity`) capped around `150ms`–`240ms` using `--cadence-ease-standard`.
- `@media (prefers-reduced-motion: reduce)` stops CSS ambient animations (`animate-eq-bar`, `animate-pulse-ring`, `animate-float-slow`).
- Accessibility conventions: skip-to-content link, `role="alert"` on errors, `aria-live="polite"` on toasts, Radix focus-trap & Escape handling on dialogs/drawers/menus, and visible `--cadence-ring` focus outlines.
