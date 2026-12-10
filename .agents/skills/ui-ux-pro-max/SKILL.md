---
name: ui-ux-pro-max
description: "UI/UX design intelligence for web, mobile, and desktop. Use when designing, building, reviewing, or fixing interfaces, including pages, components, design systems, accessibility, interaction, responsive layout, typography, color, charts, and stack-specific UI implementation."
---
# UI/UX Pro Max - Design Intelligence

## Rule Categories by Priority

| Priority | Category | Impact | Key Checks (Must Have) | Anti-Patterns (Avoid) |
|----------|----------|--------|------------------------|------------------------|
| 1 | Accessibility | CRITICAL | Contrast 4.5:1, Alt text, Keyboard nav, Aria-labels | Removing focus rings, Icon-only buttons without labels |
| 2 | Touch & Interaction | CRITICAL | Min size 44×44px, 8px+ spacing, Loading feedback | Reliance on hover only, Instant state changes |
| 3 | Performance | HIGH | WebP/AVIF, Lazy loading, Reserve space (CLS < 0.1) | Layout thrashing, Cumulative Layout Shift |
| 4 | Style Selection | HIGH | Match product type, Consistency, SVG icons (no emoji) | Mixing flat & skeuomorphic, Emoji as icons |
| 5 | Layout & Responsive | HIGH | Mobile-first breakpoints, No horizontal scroll | Horizontal scroll, Fixed px container widths |
| 6 | Typography & Color | MEDIUM | Base 16px, Line-height 1.5, Semantic color tokens | Text < 12px body, Raw hex in components |
| 7 | Animation | MEDIUM | Context-aware timing, Motion conveys meaning | Animating width/height, No `prefers-reduced-motion` |
| 8 | Forms & Feedback | MEDIUM | Visible labels, Error near field, Helper text | Placeholder-only label, Unclear errors |
| 9 | Navigation Patterns | HIGH | Predictable state, Deep linking | Overloaded nav, Broken back behavior |
| 10 | Charts & Data | LOW | Legends, Tooltips, Accessible colors | Relying on color alone to convey meaning |

## Quick Reference

### 1. Accessibility (CRITICAL)
- `color-contrast`: Minimum 4.5:1 ratio for normal text (large text 3:1).
- `focus-states`: Visible focus rings on interactive elements (`focus-visible:ring-2`).
- `aria-labels`: `aria-label` for icon-only buttons; `aria-hidden="true"` for decorative icons beside text.
- `color-not-only`: Never convey status/risk by color alone — pair with icon/text badge.
- `reduced-motion`: Respect `prefers-reduced-motion`.
- `contextual-live-badge-updates`: Use `aria-live="polite"` for SSE status updates without stealing focus.

### 2. Touch & Interaction (CRITICAL)
- `touch-target-size`: Min 44×44px for interactive controls on touch devices.
- `loading-buttons`: Disable submit during async operations; show spinner/progress.
- `error-feedback`: Clear error messages with recovery action (retry/edit).

### 3. Style & Dark Mode Contrast (HIGH)
- Keep cards/surfaces clearly separated from background (`border`, tonal elevation).
- Maintain normal text contrast >= 4.5:1 on dark surfaces; muted secondary text must remain legible.
- Use tabular/monospaced figures (`tabular-nums`, `font-mono`) for data columns, dates, MW, and timers.
- Let URLs, IDs, and long labels wrap cleanly (`overflow-wrap: anywhere`) without breaking tables.

### 4. Pre-Delivery Checklist
- [ ] No emojis used as structural icons (use SVG icons consistently).
- [ ] All interactive controls have `focus-visible` states and accessible names.
- [ ] Risk/status indicators pair color with explicit text/icon labels.
- [ ] No horizontal overflow on mobile (`375px`) or desktop (`1440px`).
- [ ] `prefers-reduced-motion` respected on all transitions/animations.
