# LeadTime — Copiloto de compras para equipos críticos de data centers

Describes tu proyecto de data center (MW, ubicación, enfriamiento, fecha de energización) y en minutos obtienes:

1. **BOM** de equipos críticos de largo lead time, con cantidades aproximadas.
2. **Mapa de riesgo**: lead time por equipo y fecha "pedir antes de" para llegar a la energización.
3. **Proveedores alternativos** por equipo (OEM, internacionales, reacondicionados/renta).
4. **Borradores de RFQ** listos para copiar.

> Los lead times son estimaciones ilustrativas para planificación; validar con proveedores.

## Cómo funciona

```
Entrada (formulario, texto libre o escenario)
  └─ spec_parser ─▶ bom_builder ─▶ ┬─ supplier_scout ┐
                                   ├─ risk_analyst   ├─▶ AnalysisResult (SSE)
                                   └─ rfq_writer     ┘   (en paralelo por categoría)
```

- **El LLM nunca decide números.** Cantidades del BOM (`bom_rules.py`), fechas `order_by`, niveles de riesgo y `critical_path` (`risk_rules.py`) se calculan en Python. Los proveedores se validan contra `data/seed_suppliers.json`.
- **Modo determinista = base del demo.** Sin proveedor LLM todo corre con reglas y datos de `data/`. Si el LLM falla (cuota, red, validación), cada agente cae a su fallback sin romper el stream.
- **Doble validación IA** (`LEADTIME_DOUBLE_VALIDATE=critical`): un crítico (`prompts/0_critic_validator.md`) revisa `spec_parser`, `risk_analyst` y `rfq_writer`.
- **Progreso en vivo** por Server-Sent Events: `GET /api/analyze/stream` siempre termina con `step="done"`.

## Stack

| Capa | Tecnología |
|---|---|
| Backend | Python 3.11+, FastAPI, Pydantic v2 |
| IA | `vertex` (Vertex AI, auth por ADC) · `anthropic` · `gemini` · `ollama` · `none` |
| Frontend | Next.js 16 (App Router) + Tailwind |
| Despliegue | Cloud Run (`leadtime-api`, `leadtime-web`) + Artifact Registry |
| CI/CD | GitHub Actions (`.github/workflows/`) |

## Inicio rápido

```bash
# Backend (modo determinista, sin credenciales)
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt   # Windows: .venv/Scripts/
.venv/bin/python -m uvicorn app.main:app --reload --port 8000

# Frontend (otra terminal)
cd frontend
npm ci && npm run dev        # http://localhost:3000
```

CLI sin UI:

```bash
cd backend && .venv/bin/python cli.py --scenario hyperscale_texas
cd backend && .venv/bin/python cli.py "100MW Texas liquid cooling Q4 2027"
```

Escenarios de demo (`data/demo_scenarios.json`): `hyperscale_texas`, `colo_virginia`, `edge_mexico`.

## Configuración

Copia `.env.example` a `.env` (nunca se versiona). Principales variables:

| Variable | Uso |
|---|---|
| `LEADTIME_PROVIDER` | `vertex\|anthropic\|gemini\|ollama\|none`; vacío = autodetecta |
| `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION`, `VERTEX_MODEL` | Vertex AI (local: `gcloud auth application-default login`) |
| `LEADTIME_DOUBLE_VALIDATE` | `critical` (default) \| `all` \| `off` |
| `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` / `OLLAMA_MODEL` | Otros proveedores |
| `CORS_ORIGINS` | Orígenes permitidos, separados por coma |
| `NEXT_PUBLIC_API_URL` | URL del backend para el frontend (`frontend/.env.example`) |
| `LEADTIME_DEMO_PACING` | `1` espacía los eventos SSE para el demo |

## API

| Ruta | Descripción |
|---|---|
| `GET /api/health` | Estado: proveedor, modelo, `double_validate`, modo |
| `GET /api/scenarios` | Escenarios precargados |
| `POST /api/analyze` | Análisis completo (`spec`, `scenario_id` o `text`) |
| `GET /api/analyze/stream` | SSE con progreso por agente; cierra con `step="done"` |

El contrato de datos vive en [`backend/app/schemas.py`](backend/app/schemas.py) (espejo en `frontend/lib/types.ts`). Detalle de eventos y proveedores: [`NOTES.md`](NOTES.md).

## Tests

```bash
cd backend && .venv/bin/python -m pytest -q
cd frontend && npm run lint && npm run build
```

El CI (`ci.yml`) corre estos checks más `shellcheck`, escaneo de secretos y `docker build` de ambas imágenes.

## Despliegue en Google Cloud

```bash
gcloud auth login
./scripts/deploy_gcp.sh [PROJECT_ID]
```

Idempotente: crea (o reutiliza) el proyecto, habilita APIs, crea Artifact Registry y la service account `leadtime-runner` (`roles/aiplatform.user`), construye con Cloud Build y despliega ambos servicios en `us-central1`, enlazando `NEXT_PUBLIC_API_URL` y `CORS_ORIGINS`. Variables: `BILLING_ACCOUNT`, `REGION`, `VERTEX_MODEL`, `DOUBLE_VALIDATE`. También hay una alternativa declarativa en `infra/terraform/` y un workflow manual `deploy.yml` (Workload Identity Federation; sin llaves en el repo).

Verificación: `curl -s <API_URL>/api/health` debe mostrar `provider: vertex`.

## Estructura

```
backend/        FastAPI, agentes, reglas deterministas y tests
frontend/       Next.js (Procurement Cockpit)
data/           Proveedores, lead times, reglas de BOM y escenarios
scripts/        deploy_gcp.sh
infra/terraform Infraestructura como código (opcional)
docs/           Marca, skills y flujo de equipo
PLAN.md         Plan por fases y estado
```

## Trabajo en equipo

- Flujo de dos personas con worktrees, PRs y auditoría cruzada: [`docs/TEAM_WORKFLOW.md`](docs/TEAM_WORKFLOW.md).
- Skills de diseño, ingeniería y auditoría en `.claude/skills/` y `.agents/skills/`: [`docs/SKILLS.md`](docs/SKILLS.md).
- Identidad de marca: [`docs/brand-guidelines.md`](docs/brand-guidelines.md).
- Memoria compartida del agente (Engram) en `.engram/`: `engram sync --import` al hacer pull, `engram sync --project leadtime` antes de commit.

## Reglas del repo

Sin secretos en git (ni en `.engram/`): Vertex usa ADC/IAM, el resto vía `.env`. Instrucciones para agentes en [`CLAUDE.md`](CLAUDE.md).
