# LeadTime — Copiloto de compras para equipos críticos de data centers

## Visión
El usuario describe su proyecto de data center (MW, ubicación, tipo de enfriamiento, fecha de energización).
En < 5 minutos LeadTime devuelve:
1. BOM de equipos críticos de largo lead time con cantidades aproximadas.
2. Mapa de riesgo: lead time estimado por equipo y fecha "pedir antes de" para llegar a la energización.
3. Proveedores alternativos por equipo (OEM, internacionales, reacondicionados/renta).
4. Borradores de RFQ listos para enviar.

Esto es un MVP de 1 día para demo. Prioridad: que el flujo end-to-end funcione y se vea bien. No hay login, pagos, ni envío real de correos.

## Stack
- Backend: Python 3.11+, FastAPI, Pydantic v2. LLM configurable con `LEADTIME_PROVIDER` (`vertex|anthropic|gemini|ollama|none`; autodetecta: vertex si hay `GOOGLE_CLOUD_PROJECT` + ADC/Cloud Run, luego API keys; sin proveedor = modo determinista). Anthropic: `LEADTIME_MODEL`; Gemini (plan gratuito, default `gemini-3.5-flash-lite`): `GEMINI_MODEL`; Ollama: `OLLAMA_MODEL`; Vertex AI: `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION` (default `global`; los modelos 3.x no existen en regiones), `VERTEX_MODEL` (auth por ADC, sin keys). Doble validación IA con `LEADTIME_DOUBLE_VALIDATE=critical|all|off` (default `critical`: `spec_parser`, `risk_analyst`, `rfq_writer`; el crítico es `prompts/0_critic_validator.md`). `CORS_ORIGINS` (lista separada por comas) configura CORS en `main.py`. El usuario no tiene key de Anthropic: el modo determinista es la base del demo.
- Frontend: Next.js (App Router) + Tailwind. Si el tiempo aprieta, fallback a Streamlit en `frontend_streamlit/`.
- Streaming de progreso: Server-Sent Events (SSE) desde `/api/analyze/stream`.
- Sin base de datos: todo en memoria + archivos en `data/`.

## Estructura
```
backend/
  app/
    main.py            # FastAPI: POST /api/analyze, GET /api/analyze/stream, GET /api/scenarios
    schemas.py         # CONTRATO JSON (fuente de verdad, no cambiar sin avisar al frontend)
    pipeline.py        # Orquestador: corre agentes 1→2, luego 3/4/5 en paralelo por equipo
    llm.py             # Wrapper: llamada a Claude con salida JSON validada por Pydantic + 1 reintento
    agents/
      spec_parser.py
      bom_builder.py
      supplier_scout.py
      risk_analyst.py
      rfq_writer.py
      prompts/*.md     # System prompts de cada agente (ya escritos)
  cli.py               # python cli.py "100MW Texas liquid cooling Q4 2027" → imprime JSON
  tests/
frontend/              # Next.js
data/
  seed_suppliers.json  # Proveedores curados (fuente base)
  lead_times.json      # Rangos de lead time por categoría (ilustrativos)
  bom_rules.json       # Heurísticas de dimensionamiento por MW
  demo_scenarios.json  # 3 escenarios precargados para el demo
```

## Reglas de implementación
- Todo agente devuelve JSON validado con los modelos de `schemas.py`. Si la validación falla, reintenta 1 vez pasando el error al modelo; si vuelve a fallar, usa fallback determinista desde `data/`.
- El BOM builder combina reglas (`bom_rules.json`) + LLM: las cantidades salen de las reglas, el LLM solo ajusta y justifica.
- Supplier scout: primero filtra `seed_suppliers.json` por categoría; la búsqueda web (tool `web_search` de la API de Anthropic) es opcional y se activa con `ENABLE_WEB_SEARCH=1`. El demo DEBE funcionar sin web.
- Risk analyst: cálculo de fechas en Python (determinista). El LLM solo redacta la explicación y las mitigaciones.
- Paralelismo: `asyncio.gather` por categoría de equipo para agentes 3/4/5.
- Cada paso emite un evento SSE: `{"step": "...", "status": "running|done|error", "data": {...}}`.
- Los lead times son estimaciones ilustrativas. La UI debe mostrar un aviso: "Estimaciones para planificación; validar con proveedores".
- Nada de secretos en el repo. `ANTHROPIC_API_KEY` vía `.env` (incluir `.env.example`).

## Comandos
- (Usar el venv: `backend/.venv/Scripts/python` en Windows, `backend/.venv/bin/python` en macOS/Linux)
- Backend: `cd backend && .venv/Scripts/python -m uvicorn app.main:app --reload --port 8000`
- CLI: `cd backend && .venv/Scripts/python cli.py --scenario hyperscale_texas`
- Tests: `cd backend && .venv/Scripts/python -m pytest -q`
- Frontend: `cd frontend && npm run dev`
- Vertex local: `gcloud auth application-default login` y `GOOGLE_CLOUD_PROJECT=<id> LEADTIME_PROVIDER=vertex` antes de arrancar el backend.
- Docker: `docker build -f backend/Dockerfile -t leadtime-api .` (desde la raíz del repo; puerto `${PORT:-8080}`).
- Despliegue GCP (Cloud Run, idempotente): `./scripts/deploy_gcp.sh [PROJECT_ID]` (vars: `BILLING_ACCOUNT`, `REGION`, `VERTEX_MODEL`, `DOUBLE_VALIDATE`). Despliega `leadtime-api` y `leadtime-web` (esta última solo si existe `frontend/Dockerfile`). Alternativa declarativa: `infra/terraform/`.

## Definición de "listo" para el demo
- [ ] Los 3 escenarios de `demo_scenarios.json` corren end-to-end en < 90 s sin web search.
- [ ] La UI muestra: progreso en vivo por agente → tabla de riesgo (semáforo) → timeline "pedir antes de" → tarjetas de proveedores → RFQs copiables.
- [ ] Texto libre del usuario también funciona.

## Memoria compartida del equipo (Engram)
- La memoria del agente se comparte por git en `.engram/` (proyecto `leadtime`).
- Setup por persona (una vez): instalar Engram v3 (binario de GitHub Releases o `go install github.com/Gentleman-Programming/engram/v3/cmd/engram@latest`) y `jq`, luego `engram setup claude-code` y reiniciar Claude Code.
- Al hacer pull: `engram sync --import`. Antes de commit: `engram sync --project leadtime` y revisar `.engram/` (nada de API keys ni datos personales).

## Plan, Equipo y Skills
- Plan vigente por fases: `PLAN.md` (marcar `- [x]` al completar cada tarea).
- Flujo de 2 personas con worktrees, PRs y auditoría cruzada (`gh`): `docs/TEAM_WORKFLOW.md`.
- Identidad y marca: `docs/brand-guidelines.md`.
- Skills compartidas en `.agents/skills/` y `.claude/skills/` (inventario en `docs/SKILLS.md`):
  - Diseño/UI/Marca: `taste-skill`, `emil-design-eng`, `ui-ux-pro-max`, `impeccable`, `design`, `design-system`, `ui-styling`, `brand`.
  - Ingeniería y auditoría: `tdd`, `code-review`, `grill-me`, `to-spec`, `writing-for-agents`, `leadtime-auditar`.
