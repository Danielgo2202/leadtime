# Notas backend → frontend

## Contrato
`backend/app/schemas.py` **no ha cambiado**.

## Convenciones de `StreamEvent` (pipeline → futuro SSE)
Lo emite `app/pipeline.py` (`run_pipeline(on_event=...)` o `stream_pipeline(...)`, que es un async generator).

| step | category | status | data |
|---|---|---|---|
| `spec` | null | running → done | `ProjectSpec` |
| `bom` | null | running → done | `Bom` |
| `suppliers` | cada categoría del BOM | running → done | `SupplierShortlist` |
| `risk` | cada categoría del BOM | running → done | `RiskItem` (fechas y nivel deterministas, textos de plantilla) |
| `risk` | null | running → done | `RiskReport` final (narrativa del LLM + números de Python) |
| `rfq` | cada categoría del BOM | running → done | `Rfq` |
| `done` | null | done | `AnalysisResult` completo |

- Los eventos por categoría llegan intercalados (corren en paralelo).
- `message` es texto para humanos. Si el paso usó el fallback determinista, contiene `"fallback determinista"`; si usó el LLM, contiene `"(LLM)"`.
- `status="error"` es informativo: un agente falló de forma inesperada. Para ese paso/categoría **siempre** llega después un `done` con el resultado del fallback.
- Error fatal (p. ej. `scenario_id` inexistente): `stream_pipeline` termina con `step="done", status="error"` y `message` con el motivo, sin `data`.
- Es posible que `rfqs` tenga menos elementos que `bom.items` (solo si falla el cálculo de riesgo de una categoría; hoy no ocurre con los datos actuales).

---

## API HTTP (`backend/app/main.py`)
Arranque: `cd backend && uvicorn app.main:app --reload --port 8000`. CORS habilitado para
`http://localhost:3000` y `http://127.0.0.1:3000`. `schemas.py` **no cambió**.

| Método y ruta | Entrada | Respuesta |
|---|---|---|
| `GET /api/health` | — | `{"status":"ok","llm_enabled":false,"provider":"none","model":"none","web_search":false,"mode":"deterministic","reason":"..."}` |
| `GET /api/scenarios` | — | `[{"id":"hyperscale_texas","label":"Campus IA 200 MW – Texas (enfriamiento líquido)","text":"..."}, ...]` |
| `POST /api/analyze` | `AnalyzeRequest` JSON: `{"scenario_id":"..."}` o `{"text":"..."}` | `AnalysisResult` |
| `GET /api/analyze/stream` | query `?scenario_id=...` o `?text=...` (URL-encoded UTF-8) | SSE (ver abajo) |

- `/api/health`: `mode` es `"llm"` o `"deterministic"`; `provider` ∈ `anthropic|gemini|ollama|none`;
  `reason` explica por qué no hay LLM (null si `llm_enabled`). Mostrar "modo determinista" si `llm_enabled=false`.
  Ojo: `llm_enabled=true` significa "configurado"; si el proveedor falla (cuota, red), cada paso cae a
  su fallback y lo dice en `message`.
- Si vienen ambos campos, `scenario_id` gana. `text` máximo 5000 caracteres.
- Errores de `POST /api/analyze`: **400** `{"detail":"..."}` si falta `text`/`scenario_id`, el escenario no
  existe o el texto es muy largo; **422** (formato FastAPI) si el body no es JSON válido o tiene tipos erróneos.

## Formato SSE de `GET /api/analyze/stream`
- Cada mensaje SSE = un `StreamEvent` serializado (`model_dump_json`) en la línea `data:`.
  **No hay línea `event:`** → en el navegador llega por `EventSource.onmessage`.
- Cada mensaje trae `id:` incremental (0, 1, 2, …) y `retry: 3000`. Cada ~15 s puede llegar un
  comentario `: ping` (EventSource lo ignora).
- Ejemplo crudo:
  ```
  id: 0
  data: {"step":"spec","status":"running","category":null,"data":null,"message":"Interpretando el proyecto — modo determinista (sin LLM)"}
  retry: 3000

  id: 7
  data: {"step":"suppliers","status":"done","category":"ups","data":{"category":"ups","suppliers":[...]},"message":"5 proveedores (fallback determinista: modo offline)"}
  retry: 3000
  ```
- **Evento final** (siempre el último): `{"step":"done","status":"done","data":<AnalysisResult completo>,"message":"Análisis completo en 0.0 s — modo ..."}`.
- **Error de entrada** (falta `text`/`scenario_id`, escenario inexistente, texto > 5000): la respuesta es
  HTTP 200 con **un único** evento `{"step":"done","status":"error","data":null,"message":"<motivo>"}` y se cierra.
  Errores fatales inesperados del pipeline también terminan con `done`/`error`.
- **Importante para el frontend**: al recibir `step === "done"` (sea `done` o `error`) llamar `es.close()`;
  si no, EventSource reconecta solo cuando el servidor cierra y relanzaría el análisis.
- Origen de cada paso: `message` contiene `"(LLM)"` si salió del modelo o `"fallback determinista: <motivo>"`
  si salió de las reglas (ver tabla de convenciones arriba). El evento `spec/running` dice el modo
  (`modo LLM (gemini/gemini-3.5-flash-lite)` o `modo determinista (sin LLM)`).
- Si el cliente se desconecta, el análisis en curso se cancela (sin tareas colgadas).
- Snippet:
  ```js
  const es = new EventSource(`${API}/api/analyze/stream?` + new URLSearchParams({ text }));
  es.onmessage = (e) => {
    const ev = JSON.parse(e.data);           // StreamEvent
    if (ev.step === "done") { es.close(); ev.status === "done" ? setResult(ev.data) : setError(ev.message); }
    else updateProgress(ev);
  };
  ```

## Proveedores LLM (`backend/app/llm.py`)
`LEADTIME_PROVIDER` = `anthropic | gemini | ollama | none` (vacío/`auto` = autodetecta: anthropic si hay
`ANTHROPIC_API_KEY` real → gemini si hay `GEMINI_API_KEY` → none). La interfaz de `llm.py` que usan los
agentes no cambió (JSON validado con Pydantic + 1 reintento + fallback determinista + circuit breaker).
- **gemini**: endpoint OpenAI-compatible `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions`
  (Bearer). Modelo `GEMINI_MODEL`, default `gemini-3.5-flash-lite` (plan gratuito 15 req/min;
  `gemini-3.5-flash` solo da 20 req/día). `reasoning_effort="none"` por defecto (se quita solo si el modelo lo rechaza).
- **ollama**: `OLLAMA_BASE_URL` (default `http://localhost:11434/v1`) + `OLLAMA_MODEL` (default `qwen2.5-coder:3b`),
  `response_format=json_object`, timeout 180 s.
- Concurrencia por defecto: anthropic 10, gemini 3, ollama 1 (`LEADTIME_MAX_CONCURRENCY` la sobreescribe).
- 429/5xx: un reintento corto (≤ 5 s). Si Gemini pide esperar más (cuota por minuto/día agotada), la llamada
  falla al instante y las siguientes también (sin red) hasta que pase la espera → esos pasos salen del fallback.
- 401/403/404 o sin conexión → circuit breaker 60 s (todo va al fallback). Las API keys nunca salen en logs ni mensajes.
- Web search (`ENABLE_WEB_SEARCH=1`) solo aplica con `anthropic`; con otros proveedores `/api/health` devuelve `web_search=false`.
