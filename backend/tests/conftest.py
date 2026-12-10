import os
import sys
from pathlib import Path

import pytest

# Antes de importar `app`: los tests nunca leen el .env real.
os.environ["LEADTIME_SKIP_DOTENV"] = "1"

_LLM_ENV_VARS = (
    "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "LEADTIME_PROVIDER", "LEADTIME_MODEL", "GEMINI_MODEL",
    "GEMINI_BASE_URL", "GEMINI_REASONING_EFFORT", "OLLAMA_MODEL", "OLLAMA_BASE_URL",
    "LEADTIME_MAX_CONCURRENCY", "LEADTIME_LLM_TIMEOUT", "LEADTIME_OFFLINE",
    "GOOGLE_CLOUD_PROJECT", "GOOGLE_CLOUD_LOCATION", "VERTEX_MODEL",
    "GOOGLE_APPLICATION_CREDENTIALS", "K_SERVICE", "CORS_ORIGINS",
)

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


@pytest.fixture(autouse=True)
def _no_real_llm(monkeypatch):
    """Ningún test toca la API real: sin API keys, sin proveedor y sin web search."""
    for var in _LLM_ENV_VARS:
        monkeypatch.delenv(var, raising=False)
    monkeypatch.setenv("LEADTIME_RATE_LIMIT_BACKOFF", "0")
    monkeypatch.setenv("ENABLE_WEB_SEARCH", "0")
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "off")
    monkeypatch.setenv("LEADTIME_DEMO_PACING", "0")  # SSE sin ritmo de demo (rápido)
    yield
