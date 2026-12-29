# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Cadence
**Generated:** 2026-12-29 10:36:52
**Category:** Music Streaming

---

## Global Rules

### Color Palette

| Role | Hex | CSS Variable | Usage |
|------|-----|--------------|-------|
| Primary Surface | `#1E1B4B` | `--color-primary` | Elevated cards, surfaces, panels |
| Secondary Glow | `#4338CA` | `--color-secondary` | Decoration, borders, ambient glow ONLY (never for text) |
| CTA / Accent | `#F59E0B` | `--color-cta` | Primary buttons, active highlights, focus rings (pair with `#0F0F23` dark text) |
| Background | `#0F0F23` | `--color-background` | App canvas & dark text on amber buttons |
| Text Primary | `#F8FAFC` | `--color-text` | Primary copy & headings (`17.7:1` on `#0F0F23`, `15.0:1` on `#1E1B4B`) |
| Text Secondary | `#CBD5E1` | `--color-text-muted` | Descriptions, metadata (`12.6:1` on `#0F0F23`, `10.8:1` on `#1E1B4B`) |
| Text Subtle | `#94A3B8` | `--color-text-subtle` | Captions, timestamps (`7.4:1` on `#0F0F23`, `6.3:1` on `#1E1B4B`) |

**Color Notes:** Immersive dark audio canvas (`#0F0F23`) with warm amber (`#F59E0B`) primary CTAs (`8.6:1` contrast with `#0F0F23` text) and indigo (`#4338CA`) reserved strictly for soft ambient glow, gradients, and decorative borders. All text tokens exceed WCAG AA `4.5:1` minimum contrast.

### Typography

- **Large Headings Only (`>= 28px` / `h1`, hero/section display):** `Righteous`
- **Everything Else (subheadings `h2`–`h6`, UI labels, body, buttons, metadata):** `Poppins`
- **Mood:** immersive, cinematic, deep, atmospheric, warm, rhythmic
- **Google Fonts:** [Righteous + Poppins](https://fonts.google.com/share?selection.family=Poppins:wght@300;400;500;600;700|Righteous)

**CSS Import:**
```css
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@300;400;500;600;700&family=Righteous&display=swap');
```

### Spacing Variables

| Token | Value | Usage |
|-------|-------|-------|
| `--space-xs` | `4px` / `0.25rem` | Tight gaps |
| `--space-sm` | `8px` / `0.5rem` | Icon gaps, inline spacing |
| `--space-md` | `16px` / `1rem` | Standard padding |
| `--space-lg` | `24px` / `1.5rem` | Section padding |
| `--space-xl` | `32px` / `2rem` | Large gaps |
| `--space-2xl` | `48px` / `3rem` | Section margins |
| `--space-3xl` | `64px` / `4rem` | Hero padding |

### Shadow Depths

| Level | Value | Usage |
|-------|-------|-------|
| `--shadow-sm` | `0 2px 8px rgba(0,0,0,0.35)` | Subtle depth |
| `--shadow-md` | `0 8px 24px rgba(0,0,0,0.45), 0 0 24px rgba(67,56,202,0.16)` | Cards, surfaces |
| `--shadow-lg` | `0 16px 40px rgba(0,0,0,0.55), 0 0 36px rgba(67,56,202,0.24)` | Modals, floating player, dropdowns |
| `--shadow-xl` | `0 24px 60px rgba(0,0,0,0.65), 0 0 48px rgba(245,158,11,0.18)` | Hero stage, featured spotlight |

---

## Component Specs

### Buttons

```css
/* Primary Button — Warm Amber with Dark Text (8.6:1 contrast) */
.btn-primary {
  background: #F59E0B;
  color: #0F0F23;
  padding: 12px 24px;
  border-radius: 10px;
  font-family: 'Poppins', sans-serif;
  font-weight: 600;
  box-shadow: 0 4px 20px rgba(245, 158, 11, 0.25);
  transition: all 220ms ease;
  cursor: pointer;
}

.btn-primary:hover {
  background: #FBBF24;
  transform: translateY(-1px);
  box-shadow: 0 8px 28px rgba(245, 158, 11, 0.35);
}

/* Secondary Button — Dark Glass with Subtle Indigo Glow Border */
.btn-secondary {
  background: rgba(30, 27, 75, 0.65);
  color: #F8FAFC;
  border: 1px solid rgba(67, 56, 202, 0.5);
  padding: 12px 24px;
  border-radius: 10px;
  font-family: 'Poppins', sans-serif;
  font-weight: 600;
  transition: all 220ms ease;
  cursor: pointer;
}

.btn-secondary:hover {
  background: rgba(67, 56, 202, 0.22);
  border-color: rgba(245, 158, 11, 0.55);
}
```

### Cards

```css
.card {
  background: rgba(30, 27, 75, 0.55);
  border: 1px solid rgba(67, 56, 202, 0.28);
  border-radius: 16px;
  padding: 24px;
  box-shadow: var(--shadow-md);
  backdrop-filter: blur(12px);
  transition: all 240ms ease;
  cursor: pointer;
}

.card:hover {
  box-shadow: var(--shadow-lg);
  border-color: rgba(245, 158, 11, 0.45);
  transform: translateY(-2px);
}
```

### Inputs

```css
.input {
  background: rgba(15, 15, 35, 0.8);
  color: #F8FAFC;
  padding: 12px 16px;
  border: 1px solid rgba(67, 56, 202, 0.4);
  border-radius: 10px;
  font-family: 'Poppins', sans-serif;
  font-size: 16px;
  transition: border-color 200ms ease, box-shadow 200ms ease;
}

.input::placeholder {
  color: #94A3B8;
}

.input:focus {
  border-color: #F59E0B;
  outline: none;
  box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.25);
}
```

### Modals

```css
.modal-overlay {
  background: rgba(7, 7, 18, 0.72);
  backdrop-filter: blur(8px);
}

.modal {
  background: #141432;
  color: #F8FAFC;
  border: 1px solid rgba(67, 56, 202, 0.35);
  border-radius: 20px;
  padding: 32px;
  box-shadow: var(--shadow-xl);
  max-width: 500px;
  width: 90%;
}
```

---

## Style Guidelines

**Style:** Immersive, Dark & Cinematic

**Keywords:** Deep atmospheric depth, soft ambient glow, generous spacing, warm amber highlights, glassmorphic dark surfaces, spatial 3D stage, high-contrast legibility

**Best For:** Spatial 3D music streaming, synchronized listening rooms, cinematic audio discovery, dark-first media experiences

**Key Effects:** Generous section breathing room (`48px–64px` gaps), soft `#4338CA` ambient radial glows, `#F59E0B` warm amber active states, subtle backdrop blur (`12px`), smooth `200–300ms` transitions, restrained R3F 3D stage with 2D fallback

### Page Pattern

**Pattern Name:** Cinematic Stage + Discovery + Persistent Player

- **Conversion Strategy:** Immersive 3D visual atmosphere first, immediate playback & room discovery second
- **CTA Placement:** Hero primary action + persistent Mini Player
- **Section Order:** 1. Hero / Featured Stage, 2. Active Listening Rooms / Quick Picks, 3. Discovery & Tamil Highlights, 4. Playlists / Curated Rows

---

## Anti-Patterns (Do NOT Use)

- ❌ Flat design without depth
- ❌ Text-heavy pages
- ❌ Using `#4338CA` for text (contrast is ~2.2:1 on `#0F0F23` — reserve strictly for glow, borders, and decorative accents)
- ❌ Using `Righteous` for body text, small labels, or dense metadata (reserve for large headings only)
- ❌ White/light text on `#F59E0B` amber buttons (use `#0F0F23` dark text for `8.6:1` contrast)

### Additional Forbidden Patterns

- ❌ **Emojis as icons** — Use SVG icons (Heroicons, Lucide, Simple Icons)
- ❌ **Missing cursor:pointer** — All clickable elements must have cursor:pointer
- ❌ **Layout-shifting hovers** — Avoid scale transforms that shift layout
- ❌ **Low contrast text** — Maintain 4.5:1 minimum contrast ratio
- ❌ **Instant state changes** — Always use transitions (150-300ms)
- ❌ **Invisible focus states** — Focus states must be visible for a11y

---

## Pre-Delivery Checklist

Before delivering any UI code, verify:

- [ ] No emojis used as icons (use SVG instead)
- [ ] All icons from consistent icon set (Heroicons/Lucide)
- [ ] `cursor-pointer` on all clickable elements
- [ ] Hover states with smooth transitions (150-300ms)
- [ ] All text colors meet 4.5:1 minimum contrast ratio (`#F8FAFC`, `#CBD5E1`, `#94A3B8` on dark; `#0F0F23` on `#F59E0B`)
- [ ] Focus states visible for keyboard navigation
- [ ] `prefers-reduced-motion` respected
- [ ] Responsive: 375px, 768px, 1024px, 1440px
- [ ] No content hidden behind fixed navbars
- [ ] No horizontal scroll on mobile
