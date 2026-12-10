---
name: tdd
description: Test-driven development workflow. Write a failing test first, implement the minimal code to pass, and refactor while keeping tests green. Use when implementing backend logic, API endpoints, or frontend state reducers.
---

# TDD (Test-Driven Development)

## Workflow (Red → Green → Refactor)

1. **Understand the behavior**: Check `backend/app/schemas.py` or component types before writing tests.
2. **Red**: Write a focused, failing test for one specific requirement (e.g. Vertex AI fallback, Pydantic retry, SSE stream completion, reducer state transition).
   - Run it and confirm it fails for the expected reason.
3. **Green**: Write the minimal production code to make the test pass. Do not over-engineer.
4. **Refactor**: Clean up duplication, improve naming, and keep all tests passing.

## Rules
- Never mock internal business rules (`bom_rules.py`, `risk_rules.py`) when testing the pipeline; fake only external boundaries (LLM HTTP/SDK calls).
- Run the full suite before finishing:
  - Backend: `cd backend && .venv/Scripts/python -m pytest -q`
  - Frontend: `cd frontend && npm run lint && npm run build`
