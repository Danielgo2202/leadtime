import json

import pytest
from pydantic import BaseModel

from app import llm
from tests.fakes import FakeClient


class Toy(BaseModel):
    name: str
    qty: int


# ------------------------------------------------------------ extract_json
def test_extract_json_plain():
    assert llm.extract_json('{"a": 1}') == {"a": 1}


def test_extract_json_fenced_with_prose():
    text = 'Aquí está:\n```json\n{"name": "x", "qty": 2}\n```\nSaludos'
    assert llm.extract_json(text) == {"name": "x", "qty": 2}


def test_extract_json_embedded_without_fence():
    text = 'Claro. {"name": "x", "qty": 3} fin'
    assert llm.extract_json(text) == {"name": "x", "qty": 3}


def test_extract_json_skips_invalid_brace():
    text = 'nota {no json} y luego {"name": "y", "qty": 1}'
    assert llm.extract_json(text) == {"name": "y", "qty": 1}


def test_extract_json_raises_on_garbage():
    with pytest.raises(ValueError):
        llm.extract_json("sin json aquí")
    with pytest.raises(ValueError):
        llm.extract_json("")


# ------------------------------------------------------------ call_json
async def test_call_json_success():
    client = FakeClient(responses=['```json\n{"name": "ok", "qty": 5}\n```'])
    out = await llm.call_json(system="sys", user="hola", output_model=Toy, client=client)
    assert out == Toy(name="ok", qty=5)
    assert len(client.calls) == 1
    call = client.calls[0]
    assert call["system"] == "sys"
    assert call["model"] == llm.get_model()
    assert "JSON Schema" in call["messages"][0]["content"]


async def test_call_json_retry_succeeds_and_passes_error():
    client = FakeClient(responses=[
        json.dumps({"name": "ok", "qty": "muchos"}),
        json.dumps({"name": "ok", "qty": 7}),
    ])
    out = await llm.call_json(system="sys", user="hola", output_model=Toy, client=client)
    assert out.qty == 7
    assert len(client.calls) == 2
    retry_msgs = client.calls[1]["messages"]
    assert [m["role"] for m in retry_msgs] == ["user", "assistant", "user"]
    assert "qty" in retry_msgs[-1]["content"]  # el error de validación se pasa al modelo


async def test_call_json_double_failure_raises():
    client = FakeClient(responses=["no es json", '{"name": 1}'])
    with pytest.raises(llm.LLMValidationError) as exc_info:
        await llm.call_json(system="sys", user="hola", output_model=Toy, client=client)
    assert len(client.calls) == 2
    assert exc_info.value.raw == '{"name": 1}'


async def test_call_json_api_error_becomes_llm_call_error():
    client = FakeClient(responses=[RuntimeError("boom")])
    with pytest.raises(llm.LLMCallError):
        await llm.call_json(system="sys", user="hola", output_model=Toy, client=client)


async def test_call_json_timeout(monkeypatch):
    import asyncio

    class Slow:
        class messages:  # noqa: N801
            @staticmethod
            async def create(**kwargs):
                await asyncio.sleep(10)

    monkeypatch.setattr(llm, "TIMEOUT_GRACE_S", 0.0)
    with pytest.raises(llm.LLMCallError, match="timeout"):
        await llm.call_json(system="s", user="u", output_model=Toy, client=Slow(), timeout=0.05)


async def test_no_api_key_fails_fast():
    assert llm.api_key() is None
    with pytest.raises(llm.LLMUnavailableError):
        await llm.call_json(system="s", user="u", output_model=Toy)


async def test_placeholder_key_counts_as_missing(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-...")
    assert not llm.llm_available()
    with pytest.raises(llm.LLMUnavailableError):
        llm.get_client()


async def test_offline_forced(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-real-looking")
    llm.set_offline(True)
    try:
        assert not llm.llm_available()
        with pytest.raises(llm.LLMUnavailableError):
            llm.get_client()
    finally:
        llm.set_offline(False)


def test_model_from_env(monkeypatch):
    monkeypatch.setenv("LEADTIME_PROVIDER", "anthropic")
    assert llm.get_model() == "claude-sonnet-5-5"
    monkeypatch.setenv("LEADTIME_MODEL", "otro-modelo")
    assert llm.get_model() == "otro-modelo"


async def test_breaker_disables_client_temporarily(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-real-looking")
    llm.trip_breaker("AuthenticationError: invalid x-api-key")
    try:
        assert llm.breaker_open()
        with pytest.raises(llm.LLMUnavailableError, match="temporalmente"):
            llm.get_client()
        monkeypatch.setattr(llm, "_tripped_until", 0.0)
        assert not llm.breaker_open()
    finally:
        llm.reset_breaker()


async def test_connection_error_trips_breaker(monkeypatch):
    import anthropic
    import httpx2

    err = anthropic.APIConnectionError(request=httpx2.Request("POST", "http://x"))
    client = FakeClient(responses=[err])
    try:
        with pytest.raises(llm.LLMCallError):
            await llm.call_json(system="s", user="u", output_model=Toy, client=client)
        assert llm.breaker_open()
    finally:
        llm.reset_breaker()


async def test_timeout_does_not_trip_breaker():
    import anthropic
    import httpx2

    err = anthropic.APITimeoutError(request=httpx2.Request("POST", "http://x"))
    client = FakeClient(responses=[err])
    with pytest.raises(llm.LLMCallError):
        await llm.call_json(system="s", user="u", output_model=Toy, client=client)
    assert not llm.breaker_open()
