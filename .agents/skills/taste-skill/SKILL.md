---
name: taste-skill
description: "Visual judgment, art direction, brandkit, and design-taste frontend rules (inspired by Leonxlnx/taste-skill). Use before writing any UI or brand identity to avoid generic boilerplate and enforce intentional layout variance, motion restraint, and high-craft typography."
---

# Taste Skill (Design Taste & Brandkit)

## 1. Design Dials for LeadTime (Procurement Cockpit)
- **Layout Variance (`6/10`)**: Asymmetric, data-dense dashboard grids on desktop (`1440px`) that collapse cleanly to single-column cards on mobile (`375px`). Avoid generic 3-equal-card marketing layouts.
- **Visual Density (`7/10`)**: High-signal industrial cockpit — compact spacing (`8px–24px`), crisp `1px` borders, clear tabular alignment, zero decorative fluff.
- **Motion Intensity (`4/10`)**: Purposeful, fast micro-interactions (`150ms–220ms`, `ease-out`) for SSE step transitions and copy feedback. Respect `prefers-reduced-motion`.

## 2. Brandkit Rules (LeadTime Identity)
- **Source of Truth**: Read [docs/brand-guidelines.md](file:///Users/cristian/Dev/bootcamp/leadtime/docs/brand-guidelines.md) before designing or editing UI copy/tokens.
- **Aesthetic**: Industrial-energy dark cockpit (`#0a0c0f` canvas, `#f5a524` amber brand accent, crisp zinc neutrals, semantic risk colors paired with text/icons).
- **Anti-Slop Rules**:
  - Never use emojis as UI icons — use consistent SVG icons.
  - Never invent fake metrics, suppliers, or lead times in UI copy.
  - Always use `font-mono tabular-nums` for MW, dates (`order_by`), lead-time weeks, and timers.
  - Every card and section must earn its space with actionable procurement signal.
