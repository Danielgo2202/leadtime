"""Wrapper asíncrono multi-proveedor (Anthropic, Gemini, Ollama) con salida JSON validada.

Flujo de `call_json`:
1. Llama al modelo con el system prompt del agente y el JSON Schema del modelo destino.
2. Extrae el JSON de la respuesta (tolera fences ```json y texto alrededor).
3. Valida con Pydantic. Si falla, reintenta UNA vez pasando el error al modelo.
4. Si vuelve a fallar lanza `LLMValidationError` para que el agente use su fallback.

Proveedor: `LEADTIME_PROVIDER` = anthropic | gemini | ollama | none. Sin valor (o `auto`)
se autodetecta: anthropic si hay ANTHROPIC_API_KEY real, si no gemini si hay GEMINI_API_KEY,
si no none. Con `none`, sin credenciales o en modo offline, `call_json` lanza
`LLMUnavailableError` de inmediato, sin tocar la red: el demo corre en modo determinista.

Gemini y Ollama se llaman por su endpoint compatible con OpenAI (`/chat/completions`) vía
httpx; el cliente expone la misma interfaz `client.messages.create(...)` que el SDK de
Anthropic, así `call_json` (y los fakes de los tests) no distinguen proveedor.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import sys
import time
import weakref
from dataclasses import dataclass
from pathlib import Path
from typing import Any, TypeVar

from dotenv import load_dotenv
from pydantic import BaseModel, Field, ValidationError

from app.data import BACKEND_DIR, REPO_ROOT

try:  # el SDK de anthropic trae httpx2; starlette también lo usa
    import httpx2 as httpx
except ImportError:  # pragma: no cover
    import httpx  # type: ignore[no-redef]

log = logging.getLogger("leadtime.llm")

T = TypeVar("T", bound=BaseModel)

PROVIDERS = ("vertex", "anthropic", "gemini", "ollama", "none")
DEFAULT_MODEL = "claude-sonnet-5-5"            # anthropic (LEADTIME_MODEL)
DEFAULT_VERTEX_MODEL = "gemini-3.5-flash-lite"   # VERTEX_MODEL (2.5 está retirado)
DEFAULT_VERTEX_LOCATION = "global"             # GOOGLE_CLOUD_LOCATION (3.x solo en global)
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"  # GEMINI_MODEL. Plan gratuito: flash-lite 15 req/min;
#   gemini-3.5-flash solo 20 req/DÍA (no alcanza para un análisis de ~21 llamadas).
DEFAULT_OLLAMA_MODEL = "qwen2.5-coder:3b"      # OLLAMA_MODEL
DEFAULT_GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai"
DEFAULT_OLLAMA_BASE_URL = "http://localhost:11434/v1"
DEFAULT_GEMINI_REASONING_EFFORT = "none"       # sin "thinking": más rápido y no se come max_tokens

DOUBLE_VALIDATE_MODES = ("off", "critical", "all")
DEFAULT_DOUBLE_VALIDATE = "critical"

DEFAULT_TIMEOUT_S = 60.0
PROVIDER_TIMEOUT_S = {"vertex": 60.0, "anthropic": 60.0, "gemini": 60.0, "ollama": 180.0}
DEFAULT_MAX_CONCURRENCY = 10
# Planes gratuitos = límites por minuto: poca concurrencia por defecto.
PROVIDER_MAX_CONCURRENCY = {"vertex": 10, "anthropic": 10, "gemini": 3, "ollama": 1}
# 429/5xx: un único reintento corto; después la llamada falla y el agente usa su fallback.
RATE_LIMIT_BACKOFF_S = 2.0
RATE_LIMIT_BACKOFF_MAX_S = 5.0
RETRYABLE_STATUS = {429, 500, 502, 503, 504}
FATAL_STATUS = {401, 403, 404}
# Margen extra sobre el timeout del SDK antes de cortar con asyncio.wait_for.
TIMEOUT_GRACE_S = 5.0
_PLACEHOLDER_KEYS = {"", "sk-ant-...", "sk-ant-xxx", "changeme", "your-key", "tu-key"}


def _load_env() -> None:
    # backend/.env tiene prioridad sobre la raíz; ninguna pisa variables ya exportadas.
    if os.getenv("LEADTIME_SKIP_DOTENV") == "1":  # tests: nunca leer el .env real
        return
    for path in (BACKEND_DIR / ".env", REPO_ROOT / ".env"):
        if path.is_file():
            load_dotenv(path, override=False)


_load_env()


# ---------------------------------------------------------------- errores
class LLMError(Exception):
    """Base: cualquier fallo del LLM. Los agentes la capturan para usar su fallback."""


class LLMUnavailableError(LLMError):
    """No hay proveedor/credenciales o se forzó modo offline."""


class LLMCallError(LLMError):
    """Error de red/API/timeout al llamar al modelo."""


class LLMValidationError(LLMError):
    """La respuesta no se pudo validar contra el esquema tras el reintento."""

    def __init__(self, message: str, raw: str | None = None):
        super().__init__(message)
        self.raw = raw


class ProviderHTTPError(Exception):
    """Error HTTP/red de un proveedor OpenAI-compatible (gemini/ollama).

    `fatal=True` (auth, modelo inexistente, sin conexión) abre el circuit breaker.
    """

    def __init__(self, provider: str, message: str, *, status: int | None = None, fatal: bool = False):
        super().__init__(redact(f"{provider}: {message}"))
        self.provider = provider
        self.status = status
        self.fatal = fatal


# ---------------------------------------------------------------- secretos
_SECRET_ENV_VARS = ("ANTHROPIC_API_KEY", "GEMINI_API_KEY")


def redact(text: str) -> str:
    """Quita de `text` cualquier API key conocida (nunca deben llegar a logs ni mensajes)."""
    for var in _SECRET_ENV_VARS:
        secret = (os.getenv(var) or "").strip()
        if len(secret) >= 8:
            text = text.replace(secret, f"{secret[:4]}***")
    return text


# ---------------------------------------------------------------- config
_offline_forced = False


def set_offline(value: bool) -> None:
    global _offline_forced
    _offline_forced = value


def is_offline() -> bool:
    return _offline_forced or os.getenv("LEADTIME_OFFLINE", "0") == "1"


def _clean_key(value: str | None) -> str | None:
    key = (value or "").strip()
    if key in _PLACEHOLDER_KEYS or key.endswith("...") or key.startswith("<"):
        return None
    return key


def api_key() -> str | None:
    """API key de Anthropic (None si falta o es un placeholder)."""
    return _clean_key(os.getenv("ANTHROPIC_API_KEY"))


def gemini_api_key() -> str | None:
    return _clean_key(os.getenv("GEMINI_API_KEY"))


def vertex_project() -> str | None:
    project = (os.getenv("GOOGLE_CLOUD_PROJECT") or "").strip()
    return project or None


def vertex_location() -> str:
    return (os.getenv("GOOGLE_CLOUD_LOCATION") or "").strip() or DEFAULT_VERTEX_LOCATION


def _has_vertex_credentials() -> bool:
    """True si corre en Cloud Run, tiene GOOGLE_APPLICATION_CREDENTIALS o ADC disponible."""
    if os.getenv("K_SERVICE"):
        return True
    cred_path = (os.getenv("GOOGLE_APPLICATION_CREDENTIALS") or "").strip()
    if cred_path:
        return os.path.isfile(cred_path)
    try:
        import google.auth

        creds, _ = google.auth.default()
        return creds is not None
    except Exception:
        return False


_warned_provider: set[str] = set()
_warned_double_validate: set[str] = set()


def get_double_validate_mode() -> str:
    raw = (os.getenv("LEADTIME_DOUBLE_VALIDATE") or DEFAULT_DOUBLE_VALIDATE).strip().lower()
    if raw in DOUBLE_VALIDATE_MODES:
        return raw
    if raw not in _warned_double_validate:
        _warned_double_validate.add(raw)
        log.warning("LEADTIME_DOUBLE_VALIDATE=%r no válido (usa %s); se usa %s",
                    raw, "|".join(DOUBLE_VALIDATE_MODES), DEFAULT_DOUBLE_VALIDATE)
    return DEFAULT_DOUBLE_VALIDATE


def should_double_validate(*, critical: bool = False) -> bool:
    mode = get_double_validate_mode()
    if mode == "off":
        return False
    if mode == "all":
        return True
    return critical


def get_provider() -> str:
    """Proveedor efectivo: LEADTIME_PROVIDER explícito o autodetección."""
    raw = (os.getenv("LEADTIME_PROVIDER") or "").strip().lower()
    if raw in PROVIDERS:
        return raw
    if raw and raw != "auto" and raw not in _warned_provider:
        _warned_provider.add(raw)
        log.warning("LEADTIME_PROVIDER=%r no válido (usa %s); se autodetecta", raw, "|".join(PROVIDERS))
    if vertex_project() and _has_vertex_credentials():
        return "vertex"
    if api_key():
        return "anthropic"
    if gemini_api_key():
        return "gemini"
    return "none"


def _unavailable_reason(provider: str) -> str | None:
    """Motivo por el que el proveedor no se puede usar (sin red), o None si está listo."""
    if is_offline():
        return "modo offline forzado"
    if provider == "none":
        if (os.getenv("LEADTIME_PROVIDER") or "").strip().lower() == "none":
            return "LEADTIME_PROVIDER=none: modo determinista"
        return "sin GOOGLE_CLOUD_PROJECT, ANTHROPIC_API_KEY ni GEMINI_API_KEY (y LEADTIME_PROVIDER no es ollama): modo determinista"
    if provider == "vertex":
        if vertex_project() is None:
            return "GOOGLE_CLOUD_PROJECT no configurado"
        if not _has_vertex_credentials():
            return "sin credenciales ADC para Vertex AI"
    if provider == "anthropic" and api_key() is None:
        return "ANTHROPIC_API_KEY no configurada"
    if provider == "gemini" and gemini_api_key() is None:
        return "GEMINI_API_KEY no configurada"
    return None


def llm_available() -> bool:
    return _unavailable_reason(get_provider()) is None


def get_model(provider: str | None = None) -> str:
    provider = provider or get_provider()
    if provider == "vertex":
        return os.getenv("VERTEX_MODEL") or DEFAULT_VERTEX_MODEL
    if provider == "gemini":
        return os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL
    if provider == "ollama":
        return os.getenv("OLLAMA_MODEL") or DEFAULT_OLLAMA_MODEL
    if provider == "anthropic":
        return os.getenv("LEADTIME_MODEL") or DEFAULT_MODEL
    return "none"


def get_timeout(provider: str | None = None) -> float:
    default = PROVIDER_TIMEOUT_S.get(provider or get_provider(), DEFAULT_TIMEOUT_S)
    try:
        return float(os.getenv("LEADTIME_LLM_TIMEOUT", default))
    except ValueError:
        return default


def get_max_concurrency(provider: str | None = None) -> int:
    default = PROVIDER_MAX_CONCURRENCY.get(provider or get_provider(), DEFAULT_MAX_CONCURRENCY)
    try:
        return max(1, int(os.getenv("LEADTIME_MAX_CONCURRENCY", default)))
    except ValueError:
        return default


def web_search_enabled() -> bool:
    # La tool web_search es de la API de Anthropic: con otros proveedores no aplica.
    return os.getenv("ENABLE_WEB_SEARCH", "0") == "1" and get_provider() == "anthropic"


def describe() -> dict[str, Any]:
    """Resumen para /api/health y el CLI (sin secretos)."""
    provider = get_provider()
    return {
        "provider": provider,
        "model": get_model(provider),
        "llm_enabled": llm_available(),
        "web_search": web_search_enabled(),
        "double_validate": get_double_validate_mode(),
        "reason": _unavailable_reason(provider),
    }


# ------------------------------------------------------ circuit breaker
# Errores no transitorios (auth, permisos, modelo inexistente, sin conexión) deshabilitan
# el LLM durante un rato para que el resto del pipeline vaya directo al fallback.
BREAKER_SECONDS = 60.0
_tripped_until = 0.0
_tripped_reason: str | None = None


def trip_breaker(reason: str) -> None:
    global _tripped_until, _tripped_reason
    _tripped_until = time.monotonic() + BREAKER_SECONDS
    _tripped_reason = redact(reason)
    log.warning("LLM deshabilitado %.0fs: %s", BREAKER_SECONDS, _tripped_reason)


def reset_breaker() -> None:
    global _tripped_until, _tripped_reason
    _tripped_until, _tripped_reason = 0.0, None


def breaker_open() -> bool:
    return time.monotonic() < _tripped_until


def _is_fatal(exc: Exception) -> bool:
    if isinstance(exc, ProviderHTTPError):
        return exc.fatal
    anthropic = sys.modules.get("anthropic")
    if anthropic is None:  # si el SDK no se importó, el error no viene de él
        return False
    if isinstance(exc, anthropic.APITimeoutError):
        return False
    return isinstance(
        exc,
        (anthropic.AuthenticationError, anthropic.PermissionDeniedError,
         anthropic.NotFoundError, anthropic.APIConnectionError),
    )


# ------------------------------------- cliente OpenAI-compatible (gemini / ollama)
@dataclass
class _TextBlock:
    text: str
    type: str = "text"


@dataclass
class _TextResponse:
    content: list[_TextBlock]


def _rate_limit_backoff() -> float:
    try:
        return float(os.getenv("LEADTIME_RATE_LIMIT_BACKOFF", RATE_LIMIT_BACKOFF_S))
    except ValueError:
        return RATE_LIMIT_BACKOFF_S


_RETRY_IN_RE = re.compile(r"retry in ((?:\d+h)?(?:\d+m(?!s))?(?:[\d.]+(?:ms|s))?)", re.I)
_DURATION_RE = re.compile(r"^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?$")
_QUOTA_RE = re.compile(r"limit:\s*(\d+),\s*model:\s*([\w.\-]+)", re.I)


def _parse_duration(text: str) -> float | None:
    """'32s', '32.6s', '1500ms', '1m0.5s', '2h' → segundos."""
    m = _DURATION_RE.match(text.strip())
    if not m or not any(m.groups()):
        return None
    hours, minutes, value, unit = m.groups()
    secs = int(hours or 0) * 3600 + int(minutes or 0) * 60
    if value:
        secs += float(value) / (1000 if unit == "ms" else 1)
    return secs


def _error_payload(resp: Any) -> dict[str, Any]:
    try:
        payload = resp.json()
    except Exception:
        return {}
    if isinstance(payload, list) and payload:
        payload = payload[0]
    if not isinstance(payload, dict):
        return {}
    err = payload.get("error", payload)
    return err if isinstance(err, dict) else {}


def _retry_after(resp: Any) -> float | None:
    """Segundos sugeridos por el servidor: header Retry-After o RetryInfo de Google."""
    value = resp.headers.get("retry-after")
    try:
        if value is not None:
            return float(value)
    except ValueError:
        pass
    err = _error_payload(resp)
    for detail in err.get("details") or []:
        delay = detail.get("retryDelay") if isinstance(detail, dict) else None
        if isinstance(delay, str) and (secs := _parse_duration(delay)) is not None:
            return secs
    m = _RETRY_IN_RE.search(str(err.get("message") or ""))
    return _parse_duration(m.group(1)) if m and m.group(1) else None


def _quota_period(err: dict[str, Any]) -> str:
    """'min' | 'día' según la cuota violada (Gemini: quotaId ...PerMinute... / ...PerDay...)."""
    blob = json.dumps(err.get("details") or []) + str(err.get("message") or "")
    if re.search(r"PerDay|per day", blob, re.I):
        return "día"
    return "min"


def _error_message(resp: Any) -> str:
    err = _error_payload(resp)
    msg = str(err.get("message") or "") if err else resp.text
    if resp.status_code == 429:
        q = _QUOTA_RE.search(msg)
        if q:  # Gemini: mensaje compacto con la cuota que se agotó
            return f"cuota agotada ({q.group(1)} req/{_quota_period(err)}, modelo {q.group(2).rstrip('.')})"
    return (msg or "").strip().replace("\n", " ")[:300]


class OpenAICompatClient:
    """Cliente mínimo para `/chat/completions` con la interfaz `messages.create` de Anthropic."""

    def __init__(
        self,
        provider: str,
        base_url: str,
        api_key: str | None = None,
        *,
        extra_body: dict[str, Any] | None = None,
        transport: Any | None = None,
        timeout: float | None = None,
    ):
        headers = {"content-type": "application/json"}
        if api_key:
            headers["authorization"] = f"Bearer {api_key}"
        self.provider = provider
        self.extra_body = extra_body or {}
        # Tras un 429 con espera larga, las llamadas siguientes fallan al instante (sin red)
        # hasta que pase la espera: fallback rápido sin martillar la API.
        self._cooldown_until = 0.0
        self._cooldown_reason = ""
        self._http = httpx.AsyncClient(
            base_url=base_url.rstrip("/") + "/",
            headers=headers,
            transport=transport,
            timeout=timeout or get_timeout(provider),
        )
        self.messages = self  # client.messages.create(...) como el SDK de Anthropic

    async def aclose(self) -> None:
        await self._http.aclose()

    async def _post(self, body: dict[str, Any], timeout: float | None) -> Any:
        try:
            return await self._http.post("chat/completions", json=body, timeout=timeout)
        except httpx.TimeoutException as exc:
            raise ProviderHTTPError(self.provider, f"timeout ({type(exc).__name__})") from exc
        except httpx.TransportError as exc:  # sin conexión (p. ej. Ollama apagado)
            raise ProviderHTTPError(
                self.provider, f"sin conexión con {self._http.base_url}: {type(exc).__name__}",
                fatal=True,
            ) from exc

    async def create(
        self,
        *,
        model: str,
        max_tokens: int,
        system: str,
        messages: list[dict[str, Any]],
        timeout: float | None = None,
        tools: list[dict[str, Any]] | None = None,
        **_: Any,
    ) -> _TextResponse:
        if tools:
            log.debug("%s: se ignoran tools (%d); solo Anthropic soporta web_search", self.provider, len(tools))
        body: dict[str, Any] = {
            "model": model,
            "max_tokens": max_tokens,
            "messages": [{"role": "system", "content": system}, *messages],
            "response_format": {"type": "json_object"},
            **self.extra_body,
        }
        remaining = self._cooldown_until - time.monotonic()
        if remaining > 0:
            raise ProviderHTTPError(
                self.provider, f"HTTP 429: {self._cooldown_reason}; en espera {remaining:.0f}s más",
                status=429,
            )
        for attempt in range(2):
            resp = await self._post(body, timeout)
            if resp.status_code == 200:
                break
            msg = _error_message(resp)
            if resp.status_code == 400 and "reasoning_effort" in body:
                # Algunos modelos (p. ej. flash-lite) rechazan reasoning_effort="none": se quita
                # para el resto de la sesión y se reintenta al momento.
                log.info("%s: HTTP 400 con reasoning_effort=%r (%s); se reintenta sin él",
                         self.provider, body["reasoning_effort"], redact(msg[:120]))
                body.pop("reasoning_effort")
                self.extra_body.pop("reasoning_effort", None)
                resp = await self._post(body, timeout)
                if resp.status_code == 200:
                    break
                msg = _error_message(resp)
            suggested = _retry_after(resp)
            if resp.status_code == 429 and suggested and suggested > RATE_LIMIT_BACKOFF_MAX_S:
                # Cuota por minuto agotada: reintentar en 2 s no sirve → fallback inmediato.
                self._cooldown_until = time.monotonic() + min(suggested, BREAKER_SECONDS)
                self._cooldown_reason = msg
                log.warning("%s HTTP 429 (%s); sin reintento, cuota libre en %.0fs",
                            self.provider, redact(msg), suggested)
                raise ProviderHTTPError(
                    self.provider, f"HTTP 429: {msg}; reintentar en {suggested:.0f}s", status=429,
                )
            if resp.status_code in RETRYABLE_STATUS and attempt == 0:
                delay = min(suggested or _rate_limit_backoff(), RATE_LIMIT_BACKOFF_MAX_S)
                log.warning("%s HTTP %d (%s); reintento en %.1fs",
                            self.provider, resp.status_code, redact(msg[:120]), delay)
                await asyncio.sleep(delay)
                continue
            raise ProviderHTTPError(
                self.provider, f"HTTP {resp.status_code}: {msg}",
                status=resp.status_code, fatal=resp.status_code in FATAL_STATUS,
            )
        try:
            data = resp.json()
            choice = data["choices"][0]
            text = choice["message"].get("content") or ""
        except (ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
            raise ProviderHTTPError(self.provider, f"respuesta inesperada: {type(exc).__name__}") from exc
        if isinstance(text, list):  # algunos servidores devuelven partes
            text = "".join(p.get("text", "") for p in text if isinstance(p, dict))
        if not text and choice.get("finish_reason") == "length":
            log.info("%s: respuesta vacía por max_tokens", self.provider)
        return _TextResponse(content=[_TextBlock(text=text)])


class VertexGenAIClient:
    """Cliente Vertex AI vía `google-genai` con la interfaz `messages.create` de Anthropic."""

    def __init__(self, project: str, location: str, *, genai_client: Any | None = None):
        self.provider = "vertex"
        self.project = project
        self.location = location
        if genai_client is None:
            from google import genai

            genai_client = genai.Client(vertexai=True, project=project, location=location)
        self._client = genai_client
        self.messages = self

    async def create(
        self,
        *,
        model: str,
        max_tokens: int,
        system: str,
        messages: list[dict[str, Any]],
        timeout: float | None = None,
        tools: list[dict[str, Any]] | None = None,
        **_: Any,
    ) -> _TextResponse:
        from google.genai import errors as genai_errors, types

        if tools:
            log.debug("vertex: se ignoran tools (%d); solo Anthropic soporta web_search", len(tools))

        contents = [
            types.Content(
                role="model" if m.get("role") == "assistant" else "user",
                parts=[types.Part.from_text(text=str(m.get("content") or ""))],
            )
            for m in messages
        ]
        config = types.GenerateContentConfig(
            system_instruction=system,
            max_output_tokens=max_tokens,
            response_mime_type="application/json",
        )
        for attempt in range(2):
            try:
                resp = await self._client.aio.models.generate_content(
                    model=model, contents=contents, config=config,
                )
                return _TextResponse(content=[_TextBlock(text=(getattr(resp, "text", None) or ""))])
            except genai_errors.APIError as exc:
                status = getattr(exc, "code", None)
                if status in RETRYABLE_STATUS and attempt == 0:
                    await asyncio.sleep(min(_rate_limit_backoff(), RATE_LIMIT_BACKOFF_MAX_S))
                    continue
                raise ProviderHTTPError(
                    "vertex", str(exc), status=status, fatal=status in FATAL_STATUS,
                ) from exc
            except Exception as exc:
                msg = str(exc)
                fatal = "DefaultCredentialsError" in type(exc).__name__ or "credentials" in msg.lower()
                raise ProviderHTTPError("vertex", msg, fatal=fatal) from exc
        raise ProviderHTTPError("vertex", "reintentos agotados")


def make_client(provider: str, *, transport: Any | None = None) -> Any:
    """Crea el cliente del proveedor (sin cachear). `transport` es para tests (MockTransport)."""
    if provider == "vertex":
        project = vertex_project()
        if not project:
            raise LLMUnavailableError("GOOGLE_CLOUD_PROJECT no configurado")
        return VertexGenAIClient(project, vertex_location())
    if provider == "anthropic":
        from anthropic import AsyncAnthropic

        return AsyncAnthropic(api_key=api_key(), max_retries=1, timeout=get_timeout(provider))
    if provider == "gemini":
        extra: dict[str, Any] = {}
        effort = os.getenv("GEMINI_REASONING_EFFORT", DEFAULT_GEMINI_REASONING_EFFORT).strip()
        if effort:
            extra["reasoning_effort"] = effort
        return OpenAICompatClient(
            "gemini", os.getenv("GEMINI_BASE_URL") or DEFAULT_GEMINI_BASE_URL, gemini_api_key(),
            extra_body=extra, transport=transport,
        )
    if provider == "ollama":
        return OpenAICompatClient(
            "ollama", os.getenv("OLLAMA_BASE_URL") or DEFAULT_OLLAMA_BASE_URL, None,
            transport=transport,
        )
    raise LLMUnavailableError(f"proveedor sin cliente: {provider}")


# ------------------------------------------------- cliente y concurrencia
# Se guardan por event loop: el cliente httpx asíncrono no debe compartirse entre loops.
_clients: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, dict[str, Any]]" = weakref.WeakKeyDictionary()
_semaphores: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, dict[tuple[str, int], asyncio.Semaphore]]" = (
    weakref.WeakKeyDictionary()
)


def get_client() -> Any:
    provider = get_provider()
    reason = _unavailable_reason(provider)
    if reason:
        raise LLMUnavailableError(reason)
    if breaker_open():
        raise LLMUnavailableError(f"LLM deshabilitado temporalmente: {_tripped_reason}")
    per_loop = _clients.setdefault(asyncio.get_running_loop(), {})
    client = per_loop.get(provider)
    if client is None:
        client = per_loop[provider] = make_client(provider)
    return client


def _semaphore() -> asyncio.Semaphore:
    provider = get_provider()
    n = get_max_concurrency(provider)
    per_loop = _semaphores.setdefault(asyncio.get_running_loop(), {})
    sem = per_loop.get((provider, n))
    if sem is None:
        sem = per_loop[(provider, n)] = asyncio.Semaphore(n)
    return sem


# ------------------------------------------------------- extracción JSON
_FENCE_RE = re.compile(r"```[ \t]*(?:json|JSON)?[ \t]*\r?\n?(.*?)```", re.DOTALL)


def extract_json(text: str) -> Any:
    """Extrae el primer valor JSON utilizable de `text`.

    Prueba, en orden: bloques ```json ...```, el texto completo y, por último,
    el primer objeto/array decodificable que aparezca en el texto.
    """
    if not text or not text.strip():
        raise ValueError("respuesta vacía")
    candidates = [m.group(1).strip() for m in _FENCE_RE.finditer(text)]
    candidates.append(text.strip())
    decoder = json.JSONDecoder()
    for cand in candidates:
        try:
            return json.loads(cand)
        except json.JSONDecodeError:
            pass
        for opener in ("{", "["):
            idx = cand.find(opener)
            while idx != -1:
                try:
                    obj, _ = decoder.raw_decode(cand, idx)
                    return obj
                except json.JSONDecodeError:
                    idx = cand.find(opener, idx + 1)
    raise ValueError("no se encontró JSON válido en la respuesta")


def _response_text(resp: Any) -> str:
    parts: list[str] = []
    for block in getattr(resp, "content", None) or []:
        if getattr(block, "type", None) == "text":
            parts.append(getattr(block, "text", "") or "")
    return "\n".join(parts).strip()


def _short(err: Exception, limit: int = 1500) -> str:
    msg = redact(str(err))
    return msg if len(msg) <= limit else msg[:limit] + " …"


# ------------------------------------------------------------ llamada
async def _create(client: Any, timeout: float, **kwargs: Any) -> str:
    async with _semaphore():
        try:
            resp = await asyncio.wait_for(
                client.messages.create(timeout=timeout, **kwargs), timeout=timeout + TIMEOUT_GRACE_S
            )
        except asyncio.TimeoutError as exc:
            raise LLMCallError(f"timeout tras {timeout:.0f}s") from exc
        except LLMError:
            raise
        except Exception as exc:  # errores del SDK, red, auth, etc.
            if _is_fatal(exc):
                trip_breaker(f"{type(exc).__name__}: {_short(exc, 200)}")
            raise LLMCallError(f"{type(exc).__name__}: {_short(exc, 300)}") from exc
    return _response_text(resp)


async def call_json(
    *,
    system: str,
    user: str,
    output_model: type[T],
    client: Any | None = None,
    model: str | None = None,
    max_tokens: int = 4096,
    timeout: float | None = None,
    tools: list[dict[str, Any]] | None = None,
) -> T:
    """Llama al LLM configurado y devuelve una instancia validada de `output_model`.

    Lanza `LLMUnavailableError`, `LLMCallError` o `LLMValidationError` (todas `LLMError`).
    """
    client = client if client is not None else get_client()
    timeout = timeout if timeout is not None else get_timeout()
    schema = json.dumps(output_model.model_json_schema(), ensure_ascii=False)
    first_user = (
        f"{user}\n\n"
        "Devuelve SOLO un objeto JSON (sin texto adicional) que cumpla este JSON Schema:\n"
        f"{schema}"
    )
    messages: list[dict[str, Any]] = [{"role": "user", "content": first_user}]
    kwargs: dict[str, Any] = {
        "model": model or get_model(),
        "max_tokens": max_tokens,
        "system": system,
    }
    if tools:
        kwargs["tools"] = tools

    last_err: Exception | None = None
    raw = ""
    for attempt in range(2):
        raw = await _create(client, timeout, messages=messages, **kwargs)
        try:
            return output_model.model_validate(extract_json(raw))
        except (ValueError, ValidationError) as exc:
            last_err = exc
            log.info("validación falló (intento %d) para %s: %s",
                     attempt + 1, output_model.__name__, _short(exc, 300))
            messages = messages + [
                {"role": "assistant", "content": raw or "(respuesta vacía)"},
                {
                    "role": "user",
                    "content": (
                        "Tu respuesta anterior no pasó la validación del esquema:\n"
                        f"{_short(exc)}\n"
                        "Corrige el problema y responde SOLO con el JSON válido."
                    ),
                },
            ]
    raise LLMValidationError(
        f"{output_model.__name__}: validación falló tras reintento: {_short(last_err, 300)}",
        raw=raw,
    )


class CriticReview(BaseModel):
    """Salida estructurada del Crítico IA (`0_critic_validator.md`)."""

    approved: bool
    issues: list[str] = Field(default_factory=list)


_CRITIC_PROMPT_PATH = Path(__file__).resolve().parent / "agents" / "prompts" / "0_critic_validator.md"


def _load_critic_prompt() -> str:
    return _CRITIC_PROMPT_PATH.read_text(encoding="utf-8").strip()


async def call_json_verified(
    *,
    system: str,
    user: str,
    output_model: type[T],
    step_name: str,
    critical: bool = False,
    client: Any | None = None,
    model: str | None = None,
    max_tokens: int = 4096,
    timeout: float | None = None,
    tools: list[dict[str, Any]] | None = None,
) -> tuple[T, bool]:
    """Genera JSON validado y, si aplica `LEADTIME_DOUBLE_VALIDATE`, lo audita con el Crítico IA.

    Devuelve `(instancia_validada, verified)` donde `verified=True` indica que pasó por doble validación.
    Si el generador o el crítico fallan (`LLMError`), propaga el error para que el agente use fallback.
    """
    candidate = await call_json(
        system=system,
        user=user,
        output_model=output_model,
        client=client,
        model=model,
        max_tokens=max_tokens,
        timeout=timeout,
        tools=tools,
    )
    if not should_double_validate(critical=critical):
        return candidate, False

    critic_user = (
        f"Paso del pipeline: {step_name}\n\n"
        f"Contexto original:\n{user}\n\n"
        f"Salida JSON generada ({output_model.__name__}):\n"
        f"{candidate.model_dump_json(indent=2)}"
    )
    review = await call_json(
        system=_load_critic_prompt(),
        user=critic_user,
        output_model=CriticReview,
        client=client,
        model=model,
        max_tokens=1024,
        timeout=timeout,
    )
    if review.approved or not review.issues:
        return candidate, True

    issues_text = "\n".join(f"- {issue}" for issue in review.issues)
    log.info("crítico IA pidió ajustes en %s: %s", step_name, "; ".join(review.issues))
    refined = await call_json(
        system=system,
        user=(
            f"{user}\n\n"
            f"Borrador previo ({output_model.__name__}):\n{candidate.model_dump_json(indent=2)}\n\n"
            f"Observaciones del Crítico IA que debes corregir:\n{issues_text}"
        ),
        output_model=output_model,
        client=client,
        model=model,
        max_tokens=max_tokens,
        timeout=timeout,
        tools=tools,
    )
    return refined, True
