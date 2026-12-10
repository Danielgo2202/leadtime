---
name: writing-for-agents
description: Guidelines for writing clear, concise, unambiguous instructions in CLAUDE.md, PLAN.md, SKILL.md, and agent system prompts.
---

# Writing for Agents

- **Be concrete**: State exact file paths, symbol names, env vars, and verification commands.
- **State invariants explicitly**: Put hard rules ("never invent lead times", "always close EventSource on step=done") in bulleted lists at the top.
- **Avoid fluff**: Keep prompts and skills scannable with tables, numbered steps, and few-shot examples where format matters.
- **Single source of truth**: Reference `schemas.py` or `PLAN.md` instead of duplicating schemas across multiple markdown files.
