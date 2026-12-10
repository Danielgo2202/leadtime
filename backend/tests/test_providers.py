"""Proveedores gemini / ollama con transporte HTTP falso (httpx MockTransport): sin red."""
import json
from datetime import date

import httpx2 as httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app import llm, pipeline
from app.agents import spec_parser
from app.schemas import AnalysisResult

FAKE_GEMINI_KEY = "AQ.fake-test-key-0123456789abcdef"
TODAY = date(2026, 12, 10)


class Toy(BaseModel):
    name: str
    qty: int


@pytest.fixture(autouse=True)
def _reset_breaker():
    llm.reset_breaker()
    yield
    llm.reset_breaker()


def chat_ok(content: str) -> httpx.Response:
    return httpx.Response(200, json={
        "choices": [{"index": 0, "message": {"role": "assistant", "content": content},
                     "finish_reason": "stop"}],
    })


class Recorder:
    """Handler para MockTransport: devuelve respuestas en orden y guarda cada request."""

    def __init__(self, *responses):
        self.responses = list(responses)
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if not self.responses:
            raise AssertionError("sin respuestas restantes")
        item = self.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item

    def body(self, i: int) -> dict:
        return json.loads(self.requests[i].content)


def gemini_client(rec: Recorder):
    return llm.make_client("gemini", transport=httpx.MockTransport(rec))


def ollama_client(rec: Recorder):
    return llm.make_client("ollama", transport=httpx.MockTransport(rec))


# ---------------------------------------------------------------- selección de proveedor
def test_autodetect_none_without_keys():
    assert llm.get_provider() == "none"
    assert not llm.llm_available()
    assert llm.get_model() == "none"
    assert llm.describe()["llm_enabled"] is False


def test_autodetect_gemini(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    assert llm.get_provider() == "gemini"
    assert llm.llm_available()
    assert llm.get_model() == llm.DEFAULT_GEMINI_MODEL
    monkeypatch.setenv("GEMINI_MODEL", "gemini-otro")
    assert llm.get_model() == "gemini-otro"


def test_autodetect_prefers_anthropic(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-real-looking")
    assert llm.get_provider() == "anthropic"


def test_explicit_provider(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    monkeypatch.setenv("LEADTIME_PROVIDER", "none")
    assert llm.get_provider() == "none" and not llm.llm_available()
    monkeypatch.setenv("LEADTIME_PROVIDER", "OLLAMA")
    assert llm.get_provider() == "ollama" and llm.llm_available()
    assert llm.get_model() == "qwen2.5-coder:3b"
    monkeypatch.setenv("LEADTIME_PROVIDER", "anthropic")  # explícito pero sin key
    assert not llm.llm_available()
    with pytest.raises(llm.LLMUnavailableError, match="ANTHROPIC_API_KEY"):
        llm.get_client()


def test_invalid_provider_autodetects(monkeypatch):
    monkeypatch.setenv("LEADTIME_PROVIDER", "openai")
    assert llm.get_provider() == "none"
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    assert llm.get_provider() == "gemini"


def test_placeholder_gemini_key_is_missing(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIza...")
    assert llm.get_provider() == "none"


def test_concurrency_defaults_and_override(monkeypatch):
    assert llm.get_max_concurrency("gemini") == 3
    assert llm.get_max_concurrency("ollama") == 1
    assert llm.get_max_concurrency("anthropic") == 10
    monkeypatch.setenv("LEADTIME_MAX_CONCURRENCY", "5")
    assert llm.get_max_concurrency("ollama") == 5


def test_timeouts(monkeypatch):
    assert llm.get_timeout("ollama") > llm.get_timeout("gemini")
    monkeypatch.setenv("LEADTIME_LLM_TIMEOUT", "7")
    assert llm.get_timeout("ollama") == 7


def test_web_search_only_with_anthropic(monkeypatch):
    monkeypatch.setenv("ENABLE_WEB_SEARCH", "1")
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    assert not llm.web_search_enabled()
    monkeypatch.setenv("LEADTIME_PROVIDER", "anthropic")
    assert llm.web_search_enabled()


def test_redact(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    out = llm.redact(f"url?key={FAKE_GEMINI_KEY}&x=1")
    assert FAKE_GEMINI_KEY not in out and "AQ.f***" in out


# ---------------------------------------------------------------- gemini
async def test_gemini_success(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(chat_ok('{"name": "ok", "qty": 5}'))
    out = await llm.call_json(system="sys", user="hola", output_model=Toy, client=gemini_client(rec),
                              model="gemini-x")
    assert out == Toy(name="ok", qty=5)
    req = rec.requests[0]
    assert str(req.url) == "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    assert req.headers["authorization"] == f"Bearer {FAKE_GEMINI_KEY}"
    body = rec.body(0)
    assert body["model"] == "gemini-x"
    assert body["response_format"] == {"type": "json_object"}
    assert body["reasoning_effort"] == "none"
    assert body["messages"][0] == {"role": "system", "content": "sys"}
    assert body["messages"][1]["role"] == "user" and "JSON Schema" in body["messages"][1]["content"]


async def test_gemini_invalid_json_retries_with_error(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(chat_ok("esto no es json"), chat_ok('{"name": "ok", "qty": 2}'))
    out = await llm.call_json(system="s", user="u", output_model=Toy, client=gemini_client(rec))
    assert out.qty == 2
    assert len(rec.requests) == 2
    msgs = rec.body(1)["messages"]
    assert [m["role"] for m in msgs] == ["system", "user", "assistant", "user"]
    assert msgs[2]["content"] == "esto no es json"
    assert "no pasó la validación" in msgs[3]["content"]


async def test_gemini_double_invalid_raises_validation_error(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(chat_ok("nada"), chat_ok('{"name": 1}'))
    with pytest.raises(llm.LLMValidationError):
        await llm.call_json(system="s", user="u", output_model=Toy, client=gemini_client(rec))


async def test_gemini_429_retries_once_then_succeeds(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(httpx.Response(429, json={"error": {"message": "quota"}}),
                   chat_ok('{"name": "ok", "qty": 1}'))
    out = await llm.call_json(system="s", user="u", output_model=Toy, client=gemini_client(rec))
    assert out.qty == 1 and len(rec.requests) == 2


async def test_gemini_429_twice_fails_fast_without_breaker(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(httpx.Response(429, json=[{"error": {"message": "Resource exhausted"}}]),
                   httpx.Response(429, json=[{"error": {"message": "Resource exhausted"}}]))
    with pytest.raises(llm.LLMCallError, match="429"):
        await llm.call_json(system="s", user="u", output_model=Toy, client=gemini_client(rec))
    assert len(rec.requests) == 2  # 1 reintento corto, sin reintento de validación
    assert not llm.breaker_open()  # un 429 no tumba el resto del pipeline


GEMINI_QUOTA_429 = [{"error": {
    "code": 429,
    "message": ("You exceeded your current quota. \n* Quota exceeded for metric: "
                "generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 5, "
                "model: gemini-3.6-flash, description: per minute.\nPlease retry in 32.66s."),
    "status": "RESOURCE_EXHAUSTED",
    "details": [{"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "32s"}],
}}]


async def test_gemini_quota_429_long_delay_no_retry_and_cooldown(monkeypatch):
    """429 de cuota por minuto (retryDelay largo): sin reintento y las siguientes llamadas
    fallan al instante sin tocar la red hasta que pase la espera."""
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(httpx.Response(429, json=GEMINI_QUOTA_429))
    client = gemini_client(rec)
    with pytest.raises(llm.LLMCallError, match=r"cuota agotada \(5 req/min, modelo gemini-3.6-flash\)"):
        await llm.call_json(system="s", user="u", output_model=Toy, client=client)
    assert len(rec.requests) == 1
    with pytest.raises(llm.LLMCallError, match="en espera"):
        await llm.call_json(system="s", user="u", output_model=Toy, client=client)
    assert len(rec.requests) == 1  # no hubo segunda petición
    assert not llm.breaker_open()
    client._cooldown_until = 0.0  # pasó la espera
    rec.responses.append(chat_ok('{"name": "ok", "qty": 8}'))
    out = await llm.call_json(system="s", user="u", output_model=Toy, client=client)
    assert out.qty == 8


def test_retry_after_parsing():
    r = httpx.Response(429, json=GEMINI_QUOTA_429)
    assert llm._retry_after(r) == 32
    r = httpx.Response(429, json={"error": {"message": "Please retry in 7.5s."}})
    assert llm._retry_after(r) == 7.5
    r = httpx.Response(429, headers={"retry-after": "3"}, text="x")
    assert llm._retry_after(r) == 3
    assert llm._retry_after(httpx.Response(429, text="busy")) is None


async def test_gemini_503_is_retried(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(httpx.Response(503, json={"error": {"message": "high demand"}}),
                   chat_ok('{"name": "ok", "qty": 3}'))
    out = await llm.call_json(system="s", user="u", output_model=Toy, client=gemini_client(rec))
    assert out.qty == 3


async def test_gemini_auth_error_trips_breaker_and_hides_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(httpx.Response(401, json={"error": {"message": f"bad key {FAKE_GEMINI_KEY}"}}))
    with pytest.raises(llm.LLMCallError) as excinfo:
        await llm.call_json(system="s", user="u", output_model=Toy, client=gemini_client(rec))
    assert FAKE_GEMINI_KEY not in str(excinfo.value)
    assert llm.breaker_open()
    assert FAKE_GEMINI_KEY not in (llm._tripped_reason or "")
    with pytest.raises(llm.LLMUnavailableError, match="temporalmente"):
        llm.get_client()


async def test_gemini_empty_content_counts_as_invalid(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    empty = httpx.Response(200, json={"choices": [{"message": {"role": "assistant", "content": None},
                                                   "finish_reason": "length"}]})
    rec = Recorder(empty, chat_ok('{"name": "ok", "qty": 4}'))
    out = await llm.call_json(system="s", user="u", output_model=Toy, client=gemini_client(rec))
    assert out.qty == 4


# ---------------------------------------------------------------- ollama
async def test_ollama_success_loose_json(monkeypatch):
    monkeypatch.setenv("LEADTIME_PROVIDER", "ollama")
    rec = Recorder(chat_ok('Claro, aquí está:\n```json\n{"name": "ok", "qty": 7}\n```'))
    out = await llm.call_json(system="s", user="u", output_model=Toy, client=ollama_client(rec))
    assert out.qty == 7
    req = rec.requests[0]
    assert str(req.url) == "http://localhost:11434/v1/chat/completions"
    assert "authorization" not in req.headers
    body = rec.body(0)
    assert body["model"] == "qwen2.5-coder:3b"
    assert body["response_format"] == {"type": "json_object"}
    assert "reasoning_effort" not in body


async def test_ollama_base_url_override(monkeypatch):
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://otra-maquina:1234/v1/")
    rec = Recorder(chat_ok('{"name": "ok", "qty": 1}'))
    await llm.call_json(system="s", user="u", output_model=Toy, client=ollama_client(rec), model="m")
    assert str(rec.requests[0].url) == "http://otra-maquina:1234/v1/chat/completions"


async def test_ollama_invalid_json_retry(monkeypatch):
    rec = Recorder(chat_ok('{"name": "ok", "qty": "muchos"}'), chat_ok('{"name": "ok", "qty": 9}'))
    out = await llm.call_json(system="s", user="u", output_model=Toy, client=ollama_client(rec), model="m")
    assert out.qty == 9 and len(rec.requests) == 2


async def test_ollama_429_falls_back(monkeypatch):
    rec = Recorder(httpx.Response(429, text="busy"), httpx.Response(429, text="busy"))
    with pytest.raises(llm.LLMCallError):
        await llm.call_json(system="s", user="u", output_model=Toy, client=ollama_client(rec), model="m")
    assert not llm.breaker_open()


async def test_ollama_down_trips_breaker():
    rec = Recorder(httpx.ConnectError("connection refused"))
    with pytest.raises(llm.LLMCallError, match="sin conexión"):
        await llm.call_json(system="s", user="u", output_model=Toy, client=ollama_client(rec), model="m")
    assert llm.breaker_open()


async def test_ollama_timeout_does_not_trip_breaker():
    rec = Recorder(httpx.ReadTimeout("slow"))
    with pytest.raises(llm.LLMCallError, match="timeout"):
        await llm.call_json(system="s", user="u", output_model=Toy, client=ollama_client(rec), model="m")
    assert not llm.breaker_open()


# ---------------------------------------------------------------- integración con agentes
def _install(monkeypatch, provider: str, handler):
    """Hace que get_client() devuelva un cliente real del proveedor con transporte falso."""
    clients = []

    def fake_get_client():
        if not clients:
            clients.append(llm.make_client(provider, transport=httpx.MockTransport(handler)))
        return clients[0]

    monkeypatch.setattr(llm, "get_client", fake_get_client)


async def test_spec_parser_gemini_429_falls_back(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(*[httpx.Response(429, json={"error": {"message": "quota"}})] * 2)
    _install(monkeypatch, "gemini", rec)
    out = await spec_parser.run(text="100MW Texas liquid cooling Q4 2027", today=TODAY)
    assert out.fallback and out.value.it_load_mw == 100
    assert "429" in out.note


async def test_pipeline_gemini_all_429_still_completes(monkeypatch):
    """Todo 429: cada paso cae a su fallback y el resultado sigue siendo válido."""
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(429, json={"error": {"message": "quota"}})

    _install(monkeypatch, "gemini", handler)
    events = []
    result = await pipeline.run_pipeline(scenario_id="hyperscale_texas", today=TODAY,
                                         on_event=events.append)
    AnalysisResult.model_validate(result.model_dump(mode="json"))
    assert calls  # sí intentó el LLM
    assert not llm.breaker_open()
    # pasos con agente LLM (el riesgo por categoría es siempre determinista)
    done_msgs = [e.message for e in events if e.status == "done" and e.step != "done"
                 and not (e.step == "risk" and e.category is not None)]
    assert done_msgs and all("fallback determinista" in m for m in done_msgs)
    assert "gemini/" in events[0].message


async def test_pipeline_ollama_success_marks_llm(monkeypatch):
    """Ollama responde basura a todo salvo al spec: el spec sale del LLM, el resto del fallback."""
    monkeypatch.setenv("LEADTIME_PROVIDER", "ollama")
    spec_json = spec_parser.parse_spec_text(
        "Campus de 200 MW IT en Abilene, Texas, líquido, Q4 2027", TODAY
    ).model_dump(mode="json")
    spec_json["name"] = "Spec desde Ollama"

    def handler(request):
        system = json.loads(request.content)["messages"][0]["content"]
        if system.startswith("Eres el Agente de Especificación"):
            return chat_ok(json.dumps(spec_json))
        return chat_ok("no sé")

    _install(monkeypatch, "ollama", handler)
    events = []
    result = await pipeline.run_pipeline(scenario_id="hyperscale_texas", today=TODAY,
                                         on_event=events.append)
    assert result.spec.name == "Spec desde Ollama"
    spec_done = next(e for e in events if e.step == "spec" and e.status == "done")
    assert "(LLM)" in spec_done.message
    bom_done = next(e for e in events if e.step == "bom" and e.status == "done")
    assert "fallback determinista" in bom_done.message


# ---------------------------------------------------------------- /api/health
def test_health_reports_provider(monkeypatch):
    from app.main import app

    with TestClient(app) as client:
        body = client.get("/api/health").json()
        assert body["provider"] == "none" and body["model"] == "none"
        assert body["llm_enabled"] is False and body["reason"]
        monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
        body = client.get("/api/health").json()
        assert body["provider"] == "gemini" and body["llm_enabled"] is True
        assert body["model"] == llm.DEFAULT_GEMINI_MODEL and body["mode"] == "llm"
        assert FAKE_GEMINI_KEY not in json.dumps(body)
        monkeypatch.setenv("LEADTIME_PROVIDER", "ollama")
        body = client.get("/api/health").json()
        assert body["provider"] == "ollama" and body["model"] == "qwen2.5-coder:3b"


def test_parse_duration_and_day_quota():
    assert llm._parse_duration("32s") == 32
    assert llm._parse_duration("1500ms") == 1.5
    assert llm._parse_duration("1m0.5s") == 60.5
    assert llm._parse_duration("abc") is None
    r = httpx.Response(429, json={"error": {
        "message": "Quota exceeded for metric: x, limit: 20, model: gemini-3.6-flash. Please retry in 1m2s.",
        "details": [{"violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}],
    }})
    assert llm._retry_after(r) == 62
    assert llm._error_message(r) == "cuota agotada (20 req/día, modelo gemini-3.6-flash)"


async def test_gemini_drops_reasoning_effort_on_400(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", FAKE_GEMINI_KEY)
    rec = Recorder(httpx.Response(400, json=[{"error": {"message": "Request contains an invalid argument."}}]),
                   chat_ok('{"name": "ok", "qty": 1}'), chat_ok('{"name": "ok", "qty": 2}'))
    client = gemini_client(rec)
    out = await llm.call_json(system="s", user="u", output_model=Toy, client=client)
    assert out.qty == 1
    assert rec.body(0)["reasoning_effort"] == "none" and "reasoning_effort" not in rec.body(1)
    await llm.call_json(system="s", user="u", output_model=Toy, client=client)
    assert "reasoning_effort" not in rec.body(2)  # recordado para la sesión


async def test_gemini_other_400_fails():
    rec = Recorder(httpx.Response(400, json={"error": {"message": "bad"}}),
                   httpx.Response(400, json={"error": {"message": "bad"}}))
    with pytest.raises(llm.LLMCallError, match="400"):
        await llm.call_json(system="s", user="u", output_model=Toy, client=gemini_client(rec))
    assert not llm.breaker_open()
