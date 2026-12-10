---
name: ui-styling
description: Create beautiful, accessible user interfaces with shadcn/ui components (built on Radix UI + Tailwind), Tailwind CSS utility-first styling, and canvas-based visual designs. Use when building user interfaces, implementing design systems, creating responsive layouts, adding accessible components, customizing themes and colors, implementing dark mode, or establishing consistent styling patterns across applications.
argument-hint: "[component or layout]"
license: MIT
metadata:
  author: claudekit
  version: "1.0.0"
---

# UI Styling Skill

Comprehensive skill for creating beautiful, accessible user interfaces combining Tailwind CSS utility styling, accessible primitives, and consistent design tokens.

## Reference

- shadcn/ui: https://ui.shadcn.com/llms.txt
- Tailwind CSS: https://tailwindcss.com/docs

## Best Practices

1. **Component Composition**: Build complex UIs from simple, composable primitives
2. **Utility-First Styling**: Use Tailwind classes directly; extract components only for true repetition
3. **Mobile-First Responsive**: Start with mobile styles, layer responsive variants (`sm`, `md`, `lg`, `xl`)
4. **Accessibility-First**: Proper ARIA roles, focus states (`focus-visible`), keyboard navigation, semantic HTML
5. **Design Tokens**: Use consistent spacing scale, color palettes, typography system (`@theme inline` in Tailwind v4)
6. **Dark Mode Consistency**: Ensure contrast >= 4.5:1 on dark surfaces and visible borders/dividers
7. **Performance**: Avoid dynamic class names that break Tailwind purging
8. **TypeScript**: Use full type safety for component props and domain types
9. **Visual Hierarchy**: Let composition guide attention, use spacing and color intentionally
