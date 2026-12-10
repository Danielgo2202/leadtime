# LeadTime — frontend (Next.js + Tailwind)

## Arranque
1. Backend (desde la raíz del repo): `cd backend && .venv/Scripts/python -m uvicorn app.main:app --port 8000`
2. Frontend: `cd frontend && cp .env.example .env.local && npm run dev` → http://localhost:3000

`?demo=<scenario_id>` (p. ej. `?demo=hyperscale_texas`) precarga y lanza un escenario.

## Variables (`.env.local`)
| Variable | Default | Uso |
|---|---|---|
| `NEXT_PUBLIC_USE_MOCK` | `0` | `1` = sin backend: usa `mocks/*.json` y un SSE simulado |
| `NEXT_PUBLIC_MOCK_ENGINE` | — | Solo con mock: `vertex` simula Vertex AI + doble validación (header y stepper de F2) |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | URL del backend FastAPI |

Son `NEXT_PUBLIC_*`: se incrustan en `next build`; tras cambiarlas hay que reconstruir (`npm run build`).

## Integración
- `lib/api.ts`: `getHealth` (`/api/health`), `getScenarios` (`/api/scenarios`) y `streamAnalysis`
  (`EventSource` sobre `/api/analyze/stream`). Convención de eventos documentada en el propio archivo y en `../NOTES.md`.
- `lib/analysis.ts`: reductor de `StreamEvent` → estado de la UI. Los `status="error"` de un agente son
  informativos (luego llega `done` con fallback); solo `step="done"` termina el análisis y cierra el `EventSource`.
