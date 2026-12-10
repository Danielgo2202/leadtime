---
name: emil-design-eng
description: "Design engineering and UI motion craft (inspired by emilkowalski/skills: emil-design-eng, animate, review-animations). Use when building or reviewing interactive React/Tailwind components, transitions, popovers, and micro-interactions."
---

# Emil Design Engineering & Animation Craft

## Core Principles
1. **CSS Transitions First**: Prefer clean CSS transitions over heavy keyframe animations for hover, focus, and state changes.
2. **Never `transition: all`**: Explicitly transition only `transform`, `opacity`, `background-color`, or `border-color`. Never animate `width`, `height`, `top`, `left`, or `margin` (causes layout thrashing).
3. **Easing & Timing**:
   - Entrances / popovers / drawers: `cubic-bezier(0.16, 1, 0.3, 1)` (`ease-out`) in `150ms–250ms`.
   - Micro-interactions (hover/press): `120ms–180ms`.
   - Never start entrances from `scale(0)` — start from `scale(0.95)` + `opacity: 0`.
4. **Transform Origin**: Popovers, menus, and tooltips animate from their trigger origin.
5. **Tactile Press Feedback**: Interactive buttons use subtle `active:scale-[0.98]` without shifting surrounding layout.
6. **Reduced Motion**: Always honor `@media (prefers-reduced-motion: reduce)` (`motion-reduce:transition-none motion-reduce:animate-none`).

## Animation Review Checklist (`review-animations`)
- [ ] No `transition-all` in Tailwind classes.
- [ ] No layout-property animations (`width`, `height`, `margin`, `padding`).
- [ ] No `scale(0)` entrance animations.
- [ ] `motion-reduce:` fallbacks present on custom animations.
- [ ] Async buttons show clear loading state and prevent double-submit.
