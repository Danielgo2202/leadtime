---
name: leadtime-auditar
description: Auditoría de fases de PLAN.md, PRs y worktrees en el repo LeadTime — revisión estática, verificación reproducida (pytest, eslint, next build), chequeo de secretos, contrato schemas.py y memoria Engram usando GitHub CLI (gh). Úsala cuando el usuario diga "audita F<n>", "revisa el PR" o después de completar una fase.
---

# Auditar una fase o PR en LeadTime

Objetivo: que nada entre a `main` sin haber sido **reproducido** localmente. No confíes en la salida pegada en el PR; vuelve a correrla. Si encuentras hallazgos, repórtalos con severidad y criterio de cierre antes de aprobar.

## 1. Contexto y diff (Git + GitHub CLI)

```bash
git fetch origin
gh pr view <num> --json title,body,headRefName,baseRefName
gh pr checkout <num>   # o trabajar en el worktree asignado
git log --oneline main..HEAD
git diff --stat main...HEAD
```

Lee la fase correspondiente en `PLAN.md`, `CLAUDE.md` y `backend/app/schemas.py`.

## 2. Revisión estática (checklist fija)

Severidades: **B** bloqueante · **M** menor · **S** sugerencia.

- **Secretos (B)**:
  ```bash
  git diff main...HEAD | grep -nEi 'password|api_key|token|secret|BEGIN .*KEY|AIza|sk-ant-' || true
  ```
  Verificar que no haya `.env` reales, credenciales JSON de GCP ni llaves en logs o `.engram/`.
- **Contrato `schemas.py` (B)**: si cambió `backend/app/schemas.py`, verificar que `frontend/lib/types.ts` y `NOTES.md` estén sincronizados.
- **Guardrail determinista (B)**: `bom_rules.py` y `risk_rules.py` siguen sobrescribiendo números del LLM (cantidades BOM, `order_by`, niveles de riesgo, `critical_path`); `supplier_scout.py` valida contra `seed_suppliers.json` y limpia `lead_time_signal` con números.
- **Contrato SSE (B)**: `GET /api/analyze/stream` siempre termina con `step="done"`; errores intermedios de un agente no cierran el stream.
- **Alcance (M/B)**: cada cambio corresponde a la fase auditada en `PLAN.md`.
- **Engram (M)**: si se agregaron decisiones arquitectónicas, verificar `.engram/` sin datos personales ni secretos.

## 3. Verificación reproducida

```bash
# Backend
cd backend && .venv/Scripts/python -m pytest -q

# Frontend
cd frontend && npm run lint && npm run build
```

Si la fase toca GCP / Docker:
- Verificar `bash -n scripts/deploy_gcp.sh` (y `shellcheck` si está instalado).
- Verificar que `Dockerfile` no copie `.env` ni `.git`.

## 4. Veredicto y GitHub CLI

`APROBADA` solo con **cero B** y **cero M** abiertos.

- Publicar review en GitHub:
  ```bash
  gh pr review <num> --comment --body "<resumen con tabla de hallazgos y comandos reproducidos>"
  ```
- Si `APROBADA`: marcar el checkbox correspondiente en `PLAN.md`, informar al usuario y dejar listo para merge.
- Si `CAMBIOS REQUERIDOS`: listar hallazgos `A-F<n>-<k>` con archivo:línea y criterio de cierre verificable.
