# PLAN — LeadTime v2 (Vertex AI, Doble Validación, UI/UX y GCP)

Escrito el 2026-12-10 para el agente que implementa y el equipo de `leadtime`.
Marque `- [x]` en el mismo commit que completa la tarea. 🔒 = depende de confirmación/acción manual del usuario.

## 0. Antes de empezar (léalo completo)

**Qué se construye.** Evolución de **LeadTime** (copiloto de compras para equipos críticos de data centers) desde su MVP local determinista hacia:
1. Un ecosistema de **skills de diseño, ingeniería y auditoría** (`.claude/skills/`, `.agents/skills/` y `docs/SKILLS.md`).
2. Motor de IA en **Vertex AI** (`LEADTIME_PROVIDER=vertex`) con **fine-tuning por prompting** (*few-shot* + restricciones de dominio) y **doble validación IA** en los pasos críticos (`spec_parser`, `risk_analyst`, `rfq_writer`), manteniendo el **guardrail numérico determinista** en Python.
3. Rediseño **UI/UX** del frontend Next.js + Tailwind con estética de *Procurement Cockpit* industrial.
4. Despliegue reproducible en **Google Cloud Run** sobre un **proyecto nuevo de GCP** usando `gcloud` CLI.

**Qué ya está hecho.**
- Backend FastAPI funcional en `backend/` (`schemas.py`, `pipeline.py`, `llm.py`, `bom_rules.py`, `risk_rules.py`, 5 agentes y tests).
- Frontend Next.js 16.5 en `frontend/` con SSE (`/api/analyze/stream`) y componentes base.
- Datos curados en `data/` (`bom_rules.json`, `lead_times.json`, `seed_suppliers.json`, `demo_scenarios.json`).
- Memoria compartida del equipo configurada en `.engram/`.

**Precedencia cuando dos documentos choquen:**
1. Este `PLAN.md`.
2. Contrato de datos en `backend/app/schemas.py` (fuente de verdad entre agentes, API y frontend).
3. `CLAUDE.md` y `NOTES.md`.

## 1. Reglas duras
- **Guardrail numérico determinista:** las cantidades del BOM (`bom_rules.py`), fechas `order_by`, niveles de riesgo y `critical_path` (`risk_rules.py`) se calculan en Python y sobrescriben cualquier valor numérico del modelo. Los proveedores propuestos se validan contra `data/seed_suppliers.json` y cualquier `lead_time_signal` con plazos numéricos inventados se descarta.
- **Fallback siempre vivo:** si Vertex AI falla por cuota, red o validación tras 1 reintento, el agente cae a su fallback determinista sin romper el stream SSE.
- **Secretos fuera del repo:** cero API keys, credenciales JSON de Service Account o tokens en git ni en `.engram/`. En GCP se usa IAM/Service Account nativa (`roles/aiplatform.user`) y en local Application Default Credentials (`gcloud auth application-default login`).
- **Contrato SSE intacto:** `GET /api/analyze/stream` siempre termina con `step="done"` (`status="done"` con `AnalysisResult` o `status="error"` con motivo). Eventos `status="error"` intermedios de un agente no cierran el stream.
- **Skills revisadas antes de instalar:** ninguna skill de terceros acoplada a WordPress/WooCommerce/FESA entra al repo.

## 2. Decisiones cerradas
| Tema | Decisión |
|---|---|
| Proyecto GCP | Proyecto nuevo (`leadtime-copilot-<sufijo>`) en región `us-central1`, vinculado a la cuenta `01110F-49B9DB-7F808C` |
| Proveedor IA principal | `LEADTIME_PROVIDER=vertex` con `google-genai` (`vertexai=True`), modelo base `gemini-2.5-flash` / `gemini-2.5-flash-lite` |
| Doble validación IA | `LEADTIME_DOUBLE_VALIDATE=critical` por defecto: aplica en `spec_parser`, `risk_analyst` y `rfq_writer` |
| Guardrail numérico | Determinista en Python para cantidades BOM, `order_by`, niveles de riesgo y `critical_path` |
| Despliegue | Cloud Run (`leadtime-api` + `leadtime-web` en modo `standalone`), imágenes en Artifact Registry |

## 3. Arquitectura y flujo de Doble Validación IA

```
Input (texto o scenario_id)
  └─▶ [1. Generador Vertex AI + Prompt Few-Shot]
        └─▶ [2. Validación Pydantic (+ 1 reintento estructural)]
              └─▶ (si paso ∈ {spec_parser, risk_analyst, rfq_writer})
                    └─▶ [3. Crítico IA (0_critic_validator.md)]
                          └─▶ [4. Guardrails Python (bom_rules / risk_rules / seed)]
                                └─▶ StreamEvent (SSE) → AnalysisResult
```

- **Prompt-based fine-tuning:** cada prompt en `backend/app/agents/prompts/*.md` incorpora ejemplos *few-shot* del dominio de data centers (MW, PUE, liquid/air cooling, HV transformers, CDUs), reglas negativas y criterios de calidad.
- **Crítico IA (`0_critic_validator.md`):** audita coherencia técnica, completitud de supuestos, tono ejecutivo de mitigaciones y calidad comercial de los RFQs antes de emitir el resultado final.

## 4. Fases

### F0 — Skills, Marca y Flujo en Equipo (2 personas)
- [x] F0.1 Copiar desde `~/FESA/fesa-ecommerce/.claude/skills/` las skills agnósticas de diseño (`ui-ux-pro-max`, `design`, `design-system`, `impeccable`, `ui-styling`) hacia `.agents/skills/` y enlazar en `.claude/skills/`.
- [x] F0.2 Integrar `mattpocock/skills` (`tdd`, `code-review`, `grill-me`, `to-spec`, `writing-for-agents`), `Leonxlnx/taste-skill` (`taste-skill`) y `emilkowalski/skills` (`emil-design-eng`).
- [x] F0.3 Crear `docs/brand-guidelines.md` (identidad LeadTime), actualizar `brand/SKILL.md` sin rutas rotas y crear `.agents/skills/leadtime-auditar/SKILL.md`.
- [x] F0.4 Documentar inventario en `docs/SKILLS.md`, flujo de 2 personas (`worktrees` + `gh` PRs + auditoría cruzada) en `docs/TEAM_WORKFLOW.md` y actualizar `CLAUDE.md`.
- **Hecho cuando:** todas las skills están en `.agents/skills/` y `.claude/skills/`, `docs/brand-guidelines.md`, `docs/SKILLS.md` y `docs/TEAM_WORKFLOW.md` existen sin enlaces rotos.

### F1 — Backend: Vertex AI, Prompt Fine-Tuning y Doble Validación *(Persona A · `../leadtime-backend`)*
- [x] F1.1 Agregar `google-genai` a `backend/requirements.txt` e instalar en `backend/.venv`.
- [x] F1.2 Implementar proveedor `vertex` en `backend/app/llm.py` (`GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`, `VERTEX_MODEL`, autodetección cuando hay proyecto + ADC) y soporte de `CORS_ORIGINS` configurable en `backend/app/main.py`.
- [x] F1.3 Enriquecer `backend/app/agents/prompts/1_spec_parser.md`..`5_rfq_writer.md` con ejemplos *few-shot* y crear `0_critic_validator.md`.
- [x] F1.4 Implementar `call_json_verified` y `LEADTIME_DOUBLE_VALIDATE=critical|all|off` en `llm.py` / agentes críticos (`spec_parser`, `risk_analyst`, `rfq_writer`), manteniendo los guardrails numéricos en `bom_rules.py` y `risk_rules.py`.
- [x] F1.5 Actualizar `/api/health` y mensajes `StreamEvent` para reportar `provider: "vertex"` y `double_validate`.
- [x] F1.6 Añadir tests en `backend/tests/test_vertex_double_validation.py` (fakes de Vertex AI, doble validación, reintento Pydantic y fallback determinista).
- **Hecho cuando:** `cd backend && .venv/Scripts/python -m pytest -q` pasa al 100% y una ejecución local con ADC + Vertex AI real completa `hyperscale_texas`.

### F2 — Frontend: Rediseño UI/UX *(Persona B · `../leadtime-frontend`)*
- [ ] F2.1 Ejecutar auditoría visual/UX sobre `frontend/` usando las skills `ui-ux-pro-max` e `impeccable`.
- [ ] F2.2 Refinar `frontend/app/globals.css`, `frontend/app/page.tsx` y componentes (`InputPanel`, `ProgressPanel`, `ExecutiveSummary`, `SpecSummary`, `Timeline`, `RiskTable`, `BomTable`, `SupplierCards`, `RfqList`):
  - Header de estado del motor (`Vertex AI · Doble Validación` vs `Determinista`).
  - Stepper de progreso en vivo con visibilidad de pasos paralelos y validación doble.
  - Filtros por nivel de riesgo en `RiskTable` / `Timeline`, badges claros en `SupplierCards`, copia y exportación Markdown/JSON en `RfqList`.
- [ ] F2.3 Configurar `output: "standalone"` en `frontend/next.config.ts` para empaquetado Docker.
- **Hecho cuando:** `cd frontend && npm run lint && npm run build` pasan sin errores y la UI se verifica end-to-end contra el backend.

### F3 — Contenedores y Despliegue en GCP (`gcloud` CLI) *(Persona A · `../leadtime-backend`)*
- [x] F3.1 Crear `backend/Dockerfile` y `backend/.dockerignore` (incluyendo `data/` y exponiendo `${PORT:-8080}`).
- [ ] F3.2 Crear `frontend/Dockerfile` y `frontend/.dockerignore` (build multi-stage `standalone` con `ARG NEXT_PUBLIC_API_URL`).
- [x] F3.3 Crear `scripts/deploy_gcp.sh` idempotente (`set -euo pipefail`) que:
  - Crea el proyecto nuevo y vincula facturación `01110F-49B9DB-7F808C`.
  - Habilita `run.googleapis.com`, `cloudbuild.googleapis.com`, `artifactregistry.googleapis.com`, `aiplatform.googleapis.com`.
  - Crea repo en Artifact Registry y Service Account `leadtime-runner` con `roles/aiplatform.user`.
  - Despliega `leadtime-api` y `leadtime-web` en Cloud Run (`us-central1`) y enlaza `NEXT_PUBLIC_API_URL` y `CORS_ORIGINS`.
- [ ] F3.4 🔒 Ejecutar `scripts/deploy_gcp.sh` y verificar en la URL pública de Cloud Run `/api/health` + flujo SSE completo.
- **Hecho cuando:** `leadtime-api` y `leadtime-web` responden en Cloud Run usando Vertex AI sin errores CORS ni de permisos.

### F4 — Auditoría final y sincronización de memoria
- [x] F4.1 Correr la skill `leadtime-auditar` sobre todo el diff.
- [x] F4.2 Actualizar `CLAUDE.md` y `NOTES.md` con las nuevas variables de entorno y comandos de despliegue.
- [x] F4.3 Exportar decisiones nuevas a Engram (`engram sync --project leadtime`) verificando que no haya secretos ni datos personales en `.engram/`.

## 5. Verificación
```bash
# Backend
cd backend && .venv/Scripts/python -m pytest -q

# Frontend
cd frontend && npm run lint && npm run build

# Auditoría de secretos
git diff --cached | grep -nEi 'password|api_key|token|secret|BEGIN .*KEY' || true
```
