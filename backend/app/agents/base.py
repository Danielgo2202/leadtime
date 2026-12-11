"""Utilidades comunes de los agentes."""
from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Generic, TypeVar

from pydantic import BaseModel

PROMPTS_DIR = Path(__file__).resolve().parent / "prompts"

PROMPT_FILES = {
    "critic_validator": "0_critic_validator.md",
    "spec_parser": "1_spec_parser.md",
    "bom_builder": "2_bom_builder.md",
    "supplier_scout": "3_supplier_scout.md",
    "risk_analyst": "4_risk_analyst.md",
    "rfq_writer": "5_rfq_writer.md",
}

T = TypeVar("T")


@lru_cache(maxsize=None)
def load_prompt(agent: str) -> str:
    """System prompt del agente, leído desde `prompts/*.md` en runtime."""
    return (PROMPTS_DIR / PROMPT_FILES[agent]).read_text(encoding="utf-8").strip()


@dataclass
class Outcome(Generic[T]):
    """Resultado de un agente + si vino del LLM o del fallback determinista."""

    value: T
    source: str = "llm"            # "llm" | "fallback"
    note: str | None = None        # motivo del fallback o ajustes aplicados
    verified: bool = False         # True si pasó por doble validación IA

    @property
    def fallback(self) -> bool:
        return self.source == "fallback"


def to_json(obj: Any) -> str:
    if isinstance(obj, BaseModel):
        return obj.model_dump_json(indent=2)
    return json.dumps(obj, ensure_ascii=False, indent=2, default=str)
