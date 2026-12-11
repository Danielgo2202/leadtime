# Skills del proyecto LeadTime

Las skills viven en `.agents/skills/` (fuente única) y se enlazan simbólicamente en `.claude/skills/` para compatibilidad con Claude Code y agentes multi-plataforma.

## Inventario instalado

| Skill | Origen | Licencia | Uso en LeadTime |
|---|---|---|---|
| `ui-ux-pro-max` | `~/FESA/fesa-ecommerce` ([nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)) | MIT | Reglas de UX, accesibilidad WCAG, contraste dark mode, layout y tablas de datos |
| `design` | `~/FESA/fesa-ecommerce` (`claudekit`) | MIT | Enrutador unificado de diseño, identidad visual y tokens |
| `design-system` | `~/FESA/fesa-ecommerce` (`claudekit`) | MIT | Arquitectura de tokens en 3 capas (primitive → semantic → component) |
| `impeccable` | `~/FESA/fesa-ecommerce` ([pbakaus/impeccable](https://github.com/pbakaus/impeccable)) | Apache-2.0 | Dirección de diseño, `critique`, `audit`, `polish`, `layout`, `clarify` |
| `ui-styling` | `~/FESA/fesa-ecommerce` (`claudekit`) | MIT | Patrones Tailwind CSS, accesibilidad y composición de componentes React |
| `brand` | Propia + [docs/brand-guidelines.md](brand-guidelines.md) | MIT | Identidad visual, voz técnica-ejecutiva y reglas de marca de LeadTime |
| `taste-skill` | [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill) | MIT | Dirección de arte, *brandkit*, dials de densidad/varianza y reglas anti-slop |
| `emil-design-eng` | [emilkowalski/skills](https://github.com/emilkowalski/skills) | MIT | Ingeniería de UI, transiciones CSS (`ease-out`), micro-interacciones y `review-animations` |
| `tdd` | [mattpocock/skills](https://github.com/mattpocock/skills) | MIT | Flujo Red → Green → Refactor en `pytest` y frontend |
| `code-review` | [mattpocock/skills](https://github.com/mattpocock/skills) | MIT | Revisión en dos ejes: estándares técnicos vs. especificación de `PLAN.md` |
| `grill-me` | [mattpocock/skills](https://github.com/mattpocock/skills) | MIT | Entrevista de diseño para resolver ambigüedades y casos borde antes de programar |
| `to-spec` | [mattpocock/skills](https://github.com/mattpocock/skills) | MIT | Especificación verificable antes de implementar features |
| `writing-for-agents` | [mattpocock/skills](https://github.com/mattpocock/skills) | MIT | Redacción clara de `CLAUDE.md`, `PLAN.md`, `SKILL.md` y system prompts |
| `leadtime-auditar` | Propia (adaptada de `fesa-auditar-fase`) | Propia | Auditoría de PRs/worktrees con `gh`, `pytest`, `eslint`, `next build`, secretos y `.engram/` |

## Actualización opcional con scripts/referencias completas (en tu terminal)
Si deseas descargar también los paquetes completos upstream desde tu terminal:
```bash
npx skills add mattpocock/skills --skill tdd code-review grill-me to-spec writing-for-agents -a claude-code -a codex -y
npx skills add Leonxlnx/taste-skill -a claude-code -a codex -y
npx skills add emilkowalski/skills -a claude-code -a codex -y
```

## Nota: copias reales, no enlaces
`.claude/skills/<skill>/` contiene copias completas de `.agents/skills/<skill>/` (no symlinks), para que funcionen al clonar el repo en cualquier sistema. Al editar una skill, actualiza ambas ubicaciones (`rsync -a --delete .agents/skills/ .claude/skills/`).
