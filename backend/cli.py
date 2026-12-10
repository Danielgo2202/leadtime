"""CLI de LeadTime.

Uso (desde backend/):
    python cli.py --scenario hyperscale_texas
    python cli.py "100MW Texas liquid cooling Q4 2027"
    python cli.py --scenario edge_mexico --offline --events
"""
from __future__ import annotations

import argparse
import asyncio
import logging
import sys
import time
from datetime import date
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import llm  # noqa: E402
from app.data import load_scenarios  # noqa: E402
from app.pipeline import run_pipeline  # noqa: E402
from app.schemas import StreamEvent  # noqa: E402


def _utf8_streams() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8")
        except (AttributeError, ValueError):
            pass


def _print_event(event: StreamEvent) -> None:
    cat = f"[{event.category.value}]" if event.category else ""
    msg = f" {event.message}" if event.message else ""
    print(f"· {event.step}{cat} {event.status}{msg}", file=sys.stderr, flush=True)


def main(argv: list[str] | None = None) -> int:
    _utf8_streams()
    parser = argparse.ArgumentParser(description="LeadTime: análisis de compras de equipos críticos")
    parser.add_argument("text", nargs="?", help="Descripción libre del proyecto")
    parser.add_argument("--scenario", help="ID de escenario de data/demo_scenarios.json")
    parser.add_argument("--offline", action="store_true", help="Fuerza fallbacks deterministas (sin LLM)")
    parser.add_argument("--events", action="store_true", help="Imprime eventos de progreso a stderr")
    parser.add_argument("--today", type=date.fromisoformat, help="Fecha de hoy (YYYY-MM-DD) para pruebas")
    parser.add_argument("--list", action="store_true", help="Lista los escenarios disponibles")
    parser.add_argument("-v", "--verbose", action="store_true", help="Logs detallados a stderr")
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.INFO if args.verbose else logging.WARNING,
        format="%(levelname)s %(name)s: %(message)s",
        stream=sys.stderr,
    )

    if args.list:
        for sc in load_scenarios():
            print(f"{sc['id']}: {sc['label']}")
        return 0
    if not args.text and not args.scenario:
        parser.error("indica un texto o --scenario")
    if args.offline:
        llm.set_offline(True)
    info = llm.describe()
    print(f"[leadtime] provider={info['provider']} model={info['model']} "
          f"llm_enabled={info['llm_enabled']} web_search={info['web_search']}", file=sys.stderr)

    started = time.perf_counter()
    try:
        result = asyncio.run(
            run_pipeline(
                args.text,
                args.scenario,
                today=args.today,
                on_event=_print_event if args.events else None,
            )
        )
    except (KeyError, ValueError) as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 2
    print(result.model_dump_json(indent=2))
    info = llm.describe()
    mode = (f"LLM provider={info['provider']} model={info['model']}" if info["llm_enabled"]
            else f"determinista: {info['reason']}")
    print(f"[leadtime] listo en {time.perf_counter() - started:.1f} s (modo {mode})", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
