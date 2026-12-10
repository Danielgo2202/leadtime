"""Cliente falso de Anthropic para tests."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class _Block:
    text: str
    type: str = "text"


@dataclass
class _Resp:
    content: list[_Block]


class _Messages:
    def __init__(self, parent: "FakeClient"):
        self._parent = parent

    async def create(self, **kwargs: Any) -> _Resp:
        self._parent.calls.append(kwargs)
        if not self._parent.responses:
            raise AssertionError("FakeClient sin respuestas restantes")
        item = self._parent.responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return _Resp(content=[_Block(text=item)])


@dataclass
class FakeClient:
    responses: list[Any] = field(default_factory=list)
    calls: list[dict[str, Any]] = field(default_factory=list)

    def __post_init__(self) -> None:
        self.messages = _Messages(self)
