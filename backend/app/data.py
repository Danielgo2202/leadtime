"""Carga (cacheada) de los archivos de datos en `data/`."""
from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent


def data_dir() -> Path:
    override = os.getenv("LEADTIME_DATA_DIR")
    if override:
        return Path(override)
    for candidate in (REPO_ROOT / "data", BACKEND_DIR / "data"):
        if candidate.is_dir():
            return candidate
    return REPO_ROOT / "data"


def _read_json(name: str) -> Any:
    with open(data_dir() / name, encoding="utf-8") as fh:
        return json.load(fh)


@lru_cache(maxsize=None)
def load_bom_rules() -> dict[str, Any]:
    return _read_json("bom_rules.json")


@lru_cache(maxsize=None)
def load_lead_times() -> dict[str, Any]:
    return _read_json("lead_times.json")


@lru_cache(maxsize=None)
def load_seed_suppliers() -> list[dict[str, Any]]:
    return _read_json("seed_suppliers.json")["suppliers"]


@lru_cache(maxsize=None)
def load_scenarios() -> list[dict[str, Any]]:
    return _read_json("demo_scenarios.json")


def get_scenario(scenario_id: str) -> dict[str, Any]:
    for sc in load_scenarios():
        if sc["id"] == scenario_id:
            return sc
    valid = ", ".join(sc["id"] for sc in load_scenarios())
    raise KeyError(f"Escenario desconocido: {scenario_id!r}. Válidos: {valid}")
