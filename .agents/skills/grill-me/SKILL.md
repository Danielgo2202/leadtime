---
name: grill-me
description: Relentlessly interview the user about a plan, feature, or design tree until every branch, edge case, and tradeoff is resolved before writing code.
---

# Grill Me

Before implementing an ambiguous feature or architecture change:
1. Walk down every branch of the design tree (data flow, failure modes, latency/cost, UX states, deployment).
2. Ask sharp, concrete questions one batch at a time, recommending a default option when helpful.
3. Do not start coding until open questions and edge cases are resolved and recorded in `PLAN.md` or `docs/`.
