# Flujo de Trabajo en Equipo (2 Personas + Agentes IA)

Este documento define cómo **2 desarrolladores** trabajan en paralelo sobre `PLAN.md` usando **git worktrees**, **subagentes/skills**, **GitHub CLI (`gh`)** y **Engram**.

## 1. División de propiedad y worktrees independientes (cero conflictos)

| Rol / Worktree | Carpeta | Ramas | Archivos propios | Función |
|---|---|---|---|---|
| **Persona A — Backend / IA / GCP** *(nosotros)* | `../leadtime-backend` | `feat/f1-vertex-ai`, `feat/f3-gcp-deploy` | `backend/app/`, `data/`, `scripts/deploy_gcp.sh` | Implementa Vertex AI, doble validación, Docker y despliegue GCP |
| **Persona B — Frontend / UI-UX / Brand** | `../leadtime-frontend` | `feat/f2-ui-ux` | `frontend/`, `docs/brand-guidelines.md` | Rediseño UI/UX, tokens, componentes y build `standalone` |
| **Tests independientes** | `../leadtime-tests` | `test/f1-backend`, `test/f2-frontend` | `backend/tests/`, `frontend/__tests__/` | Desarrolla tests unitarios, integración y contratos (flujo `tdd`) |
| **Auditoría y testeo (PR review)** | `../leadtime-audit` | checkout de cada PR (`gh pr checkout`) | Solo lectura + `PLAN.md` | Ejecuta `leadtime-auditar`, reproduce `pytest`/`lint`/`build` y publica review en `gh` |

> **Regla de contrato:** `backend/app/schemas.py` y `frontend/lib/types.ts` son el contrato compartido. Si Persona A necesita cambiar `schemas.py`, avisa antes y sincroniza `NOTES.md`.

---

## 2. Comandos iniciales (una vez tras el commit en `main`)

```bash
# Desde el repo principal (en main actualizado)
git pull origin main
engram sync --import

# Persona A (Backend + Vertex AI + GCP)
git worktree add ../leadtime-backend -b feat/f1-vertex-ai

# Persona B (Frontend + UI/UX + Brand)
git worktree add ../leadtime-frontend -b feat/f2-ui-ux

# Worktree independiente de desarrollo de tests
git worktree add ../leadtime-tests -b test/f1-backend

# Worktree independiente de auditoría (en detached HEAD sobre main, luego gh pr checkout <num>)
git worktree add --detach ../leadtime-audit main
```

---

## 3. Ciclo por fase (Implementar → PR → Auditar → Merge)

### Paso 1: Implementación en tu worktree
- Abre tu agente (Claude Code / Antigravity) dentro de tu worktree (`../leadtime-backend` o `../leadtime-frontend`).
- Skills recomendadas:
  - **Persona A**: `tdd`, `code-review`, `leadtime-auditar`.
  - **Persona B**: `taste-skill`, `emil-design-eng`, `ui-ux-pro-max`, `impeccable`, `brand`, `ui-styling`.
- Marca los checkboxes `- [x]` correspondientes en `PLAN.md` al terminar cada tarea.

### Paso 2: Verificación local y Pull Request (`gh`)
```bash
# Persona A
cd backend && .venv/Scripts/python -m pytest -q

# Persona B
cd frontend && npm run lint && npm run build

# Subir rama y abrir PR
git push -u origin HEAD
gh pr create --base main --title "feat(F1): Vertex AI y doble validación" --body "Completa F1 de PLAN.md. Verificación local en verde."
```

### Paso 3: Auditoría cruzada (A audita a B, B audita a A)
El compañero revisor usa la skill `leadtime-auditar`:
```bash
git fetch origin
gh pr checkout <PR_NUM>
# Reproducir pytest / eslint / next build + check de secretos
gh pr review <PR_NUM> --comment --body "APROBADA: pytest/lint/build reproducidos en verde, sin secretos."
```

### Paso 4: Merge a `main` y sincronización de memoria (Engram)
```bash
gh pr merge <PR_NUM> --squash --delete-branch
git checkout main && git pull origin main

# Exportar aprendizajes de la sesión sin secretos
engram sync --project leadtime
git add .engram/ && git commit -m "chore(engram): sync memoria post-PR #<PR_NUM>" && git push
```
