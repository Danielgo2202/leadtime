---
name: code-review
description: Structured code review evaluating diffs along two axes: standards conformance (security, types, modularity, repo rules) and specification fulfillment (PLAN.md, schemas.py, edge cases).
---

# Code Review

Review the diff (`git diff main...HEAD`) along two independent axes:

## Axis 1: Standards Conformance
- **Correctness & Edge Cases**: Nulls, empty inputs, timeouts, async cancellation, error boundaries.
- **Security**: No hardcoded secrets, API keys, or credentials; `redact()` applied to error logs.
- **Types & Contracts**: Pydantic v2 schemas (`backend/app/schemas.py`) and TypeScript types (`frontend/lib/types.ts`) stay aligned.
- **Modularity**: Small, single-purpose functions; no duplicated logic; clear docstrings on new public symbols.

## Axis 2: Specification Fulfillment
- Does the change satisfy every requirement of the target phase in `PLAN.md`?
- Are deterministic guardrails (`bom_rules.py`, `risk_rules.py`, `seed_suppliers.json` validation) preserved?
- Are there tests covering both happy paths and failure/fallback paths?

## Output Format
Report findings grouped by severity (`BLOCKING`, `MINOR`, `SUGGESTION`) with `file:line` and a concrete fix.
