# Notas backend → frontend

## Contrato
`backend/app/schemas.py` **cambió (aditivo, compatible hacia atrás)**:
- Nuevo modelo `SpecInput` (entrada estructurada desde el formulario).
- `AnalyzeRequest` añade `spec: SpecInput | None = None`. Prioridad: **spec > scenario_id > text**.
- `ProjectSpec`, `AnalysisResult`, `StreamEvent`, etc. **no cambiaron**.

```python
class SpecInput(BaseModel):
    name: str | None = None
    it_load_mw: float = Field(gt=0, le=2000)
    location: str               # ej. "Texas" o "Querétaro" (no vacío; vacío → error)
    country: str = "US"         # código ISO-2: US, MX, CA, BR, CL, CO, ES... (se normaliza a mayúsculas)
    cooling: CoolingType        # "air" | "liquid" | "hybrid" | "immersion"
    target_energization: date   # "YYYY-MM-DD"
    redundancy: Literal["N", "N+1", "2N"] = "N+1"
    liquid_fraction: float | None = Field(default=None, ge=0, le=1)
```

### Formulario → ProjectSpec (determinista, sin LLM)
- `name` vacío/None → `"Proyecto <primera parte de location> <MW> MW"` (p. ej. `"Proyecto Texas 100 MW"`).
- `liquid_fraction` None → se deriva de `cooling` (liquid 0.8, hybrid 0.5, immersion 0.95, air 0).
- `pue_assumed` = 1.3. `assumptions` siempre empieza con `"Datos ingresados en el formulario."`, más lo
  derivado (`"Fracción de carga con enfriamiento líquido derivada del tipo de enfriamiento (liquid → 0.8)."`,
  el PUE) y un aviso si la fecha ya pasó.
- El paso `spec` emite igual `running` → `done`; mensajes: `"Leyendo datos del formulario — modo ..."` y
  `"Especificación lista (datos del formulario, sin LLM)"` (no contiene `(LLM)` ni `fallback determinista`).

## Cambios pre-demo (2026-12-10) — sin cambios de contrato
- **Escenarios**: `colo_virginia` → junio 2029 y `edge_mexico` → septiembre 2029 (texto y `form` derivado).
  Texas sigue en dic-2027 (caso urgente, todo rojo). Distribución de riesgo con hoy=2026-12-10:
  Texas 8 critical + 1 high; Virginia 2 critical, 1 high, 1 medium, 4 low; México 1 critical, 1 high, 1 medium, 6 low.
- **Textos en español más llanos** (summary, explanation, mitigations, `bottleneck`, `description` y
  `sizing_rationale` del BOM, mensaje del paso `bom`). Ej.: "turno de fabricación", "contrato marco",
  "transformadores principales de la subestación", "transformadores de distribución", "hay que pedir X antes del ...".
  Si el frontend buscaba frases viejas ("debes ordenar", "slots"), actualizar. RFQs (inglés) sin cambios.
- **BOM**: el transformador principal se escalona (40/60/80/100 MVA): `rating` varía por proyecto
  (México 20 MW 2N → 2×40 MVA; Virginia 48 MW N+1 → 2×80 MVA; Texas → 4×100 MVA). Chillers respetan la
  redundancia (N: base, N+1: +1, 2N: ×2) → México pasa de 5 a 8 chillers.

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
`http(s)://localhost` y `http(s)://127.0.0.1` en **cualquier puerto** (`allow_origin_regex`).

| Método y ruta | Entrada | Respuesta |
|---|---|---|
| `GET /api/health` | — | `{"status":"ok","llm_enabled":false,"provider":"none","model":"none","web_search":false,"mode":"deterministic","reason":"...","demo_pacing":true}` |
| `GET /api/scenarios` | — | `[{"id":"hyperscale_texas","label":"...","text":"...","form":<SpecInput>}, ...]` |
| `POST /api/analyze` | `AnalyzeRequest` JSON: `{"spec":{...}}`, `{"scenario_id":"..."}` o `{"text":"..."}` | `AnalysisResult` (nunca espera, sin ritmo de demo) |
| `GET /api/analyze/stream` | query `?spec=<JSON SpecInput url-encoded>`, `?scenario_id=...` o `?text=...`; opcional `&pace=demo\|fast` | SSE (ver abajo) |

### Ejemplos con formulario
```bash
curl -X POST localhost:8000/api/analyze -H 'content-type: application/json' \
  -d '{"spec":{"it_load_mw":100,"location":"Texas","country":"US","cooling":"liquid","target_energization":"2028-06-01","redundancy":"N+1"}}'
```
```js
const spec = { it_load_mw: 100, location: "Texas", country: "US", cooling: "liquid",
               target_energization: "2028-06-01", redundancy: "N+1" };      // liquid_fraction opcional
const es = new EventSource(`${API}/api/analyze/stream?` +
  new URLSearchParams({ spec: JSON.stringify(spec) /*, pace: "fast" */ }));
```
- `GET /api/scenarios` → cada escenario trae `form` (SpecInput prellenado equivalente al texto). Ejemplo:
  `{"name":"Campus Abilene 200 MW","it_load_mw":200.0,"location":"Abilene, Texas","country":"US","cooling":"liquid","target_energization":"2027-12-01","redundancy":"N+1","liquid_fraction":null}`.
  `liquid_fraction` viene `null` cuando coincide con la derivada del enfriamiento (el formulario puede mostrarlo como "auto").
- Errores con `spec`:
  - SSE: JSON inválido o validación fallida → **un único** evento `done`/`error` con mensaje en español que
    nombra el campo, p. ej. `"Formulario inválido: carga IT (MW) (`it_load_mw`): debe ser mayor que 0."`,
    `"Formulario inválido: fecha de energización (`target_energization`): debe ser una fecha válida YYYY-MM-DD."`,
    `` "`spec` no es JSON válido (...)" ``. Varios errores se separan con `; ` y se reportan **todos a la vez**
    (incluido `location` vacío y la regla aire+líquido de abajo).
  - Opciones inválidas (enum/literal) ahora dicen `valor no válido (opciones: air, liquid, hybrid o immersion)`
    (antes `valor no válido; opciones: 'air', ... or 'immersion'`).
  - Nueva regla entre campos: `cooling="air"` con `liquid_fraction > 0` → error
    `"fracción líquida (`liquid_fraction`): con enfriamiento por aire (`air`) debe ser 0 o quedar vacía; si parte de la carga usa líquido, elige enfriamiento híbrido (`hybrid`)"`.
    El formulario puede validarlo antes de enviar.
  - POST: tipos/rangos inválidos en `spec` → **422** (formato FastAPI, `loc: ["body","spec","<campo>"]`);
    `location` vacío o aire+líquido → **400** `{"detail":"Formulario inválido: ..."}`.
- Si viene `spec`, se ignoran `scenario_id` y `text`.

- `/api/health`: `mode` es `"llm"` o `"deterministic"`; `provider` ∈ `anthropic|gemini|ollama|none`;
  `reason` explica por qué no hay LLM (null si `llm_enabled`). Mostrar "modo determinista" si `llm_enabled=false`.
  Ojo: `llm_enabled=true` significa "configurado"; si el proveedor falla (cuota, red), cada paso cae a
  su fallback y lo dice en `message`.
- Prioridad: `spec` > `scenario_id` > `text`. `text` máximo 5000 caracteres.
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
- **Evento final** (siempre el último): `{"step":"done","status":"done","data":<AnalysisResult completo>,"message":"Análisis completo en 17.1 s — modo ..."}`.

### Ritmo de demo (`pace`)
- Solo en el SSE. `pace=demo` espacia los eventos; `pace=fast` los entrega en cuanto existen. Sin `pace`
  (o valor desconocido) → default de `LEADTIME_DEMO_PACING` (default `1` = demo). `/api/health.demo_pacing`
  indica el default actual.
- En modo determinista el análisis completo dura **~17 s** (9 categorías): spec ~1.5 s, bom ~2.5 s, luego
  cada categoría arranca escalonada ~1 s (proveedores ~2 s, riesgo ~1.2 s, RFQ ~1.8 s), narrativa de
  riesgo, y `done` al final. Con `pace=fast` ~20 ms.
- Son **duraciones mínimas**: si el LLM ya tardó más, no se añade espera. El orden sigue garantizando
  `running` antes de `done` por (step, category) y `done` final al último. Los eventos de distintas
  categorías siguen llegando intercalados.
- En modo demo el mensaje final refleja la duración real del stream (no la del cálculo).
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
`LEADTIME_PROVIDER` = `vertex | anthropic | gemini | ollama | none` (vacío/`auto` = autodetecta: vertex si hay `GOOGLE_CLOUD_PROJECT` + credenciales (ADC o Cloud Run) → anthropic si hay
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
- **vertex**: `google-genai` con `vertexai=True`. Env: `GOOGLE_CLOUD_PROJECT`, `GOOGLE_CLOUD_LOCATION` (default `global`; los modelos 3.x no existen en regiones),
  `VERTEX_MODEL` (default `gemini-3.5-flash-lite`). Auth por ADC / Service Account (`roles/aiplatform.user`); nunca keys en el repo.
- **Doble validación** (`LEADTIME_DOUBLE_VALIDATE=critical|all|off`, default `critical`): `llm.call_json_verified` pasa la salida
  de `spec_parser`, `risk_analyst` y `rfq_writer` por el crítico (`prompts/0_critic_validator.md`). Los guardrails de Python
  (`bom_rules`, `risk_rules`, seed de proveedores) se aplican después y siempre prevalecen sobre números del modelo.
- `/api/health` añade `double_validate` y puede devolver `provider: "vertex"`.
- `CORS_ORIGINS` (coma-separado) reemplaza los orígenes por defecto (`localhost:3000`, `127.0.0.1:3000`).

## Despliegue GCP (Cloud Run)
- `./scripts/deploy_gcp.sh [PROJECT_ID]`: crea/usa proyecto, vincula facturación (`BILLING_ACCOUNT`), habilita APIs
  (run, cloudbuild, artifactregistry, aiplatform), crea Artifact Registry + SA `leadtime-runner`, construye con Cloud Build y
  despliega `leadtime-api` (puerto 8080) y `leadtime-web` (puerto 3000, `NEXT_PUBLIC_API_URL`), y actualiza `CORS_ORIGINS`.
  Omite `leadtime-web` si no existe `frontend/Dockerfile`.
- Verificación: `curl -s <API_URL>/api/health | jq` (debe decir `provider: vertex`) y correr un escenario por SSE desde la web.
