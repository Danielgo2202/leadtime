# Arranque en Claude Code: prompts listos para copiar

## 0. Setup (5 min)
```bash
cd leadtime
git init && git add . && git commit -m "kit inicial"
cp .env.example .env   # pon tu ANTHROPIC_API_KEY
claude
```

## 1. Backend: primer prompt (sesión A)
> Lee CLAUDE.md, backend/app/schemas.py y los prompts en backend/app/agents/prompts/. Usa el subagente backend-dev.
> Implementa en este orden, con tests: (1) llm.py con salida JSON validada por Pydantic y 1 reintento; (2) BOM determinista desde data/bom_rules.json; (3) cálculo de riesgo determinista desde data/lead_times.json; (4) los 5 agentes; (5) pipeline.py con agentes 3/4/5 en paralelo por categoría; (6) cli.py con --scenario y texto libre.
> Para cuando `python cli.py --scenario hyperscale_texas` imprima un AnalysisResult válido.

## 2. Frontend en paralelo (sesión B, otro worktree)
```bash
git worktree add ../leadtime-frontend -b frontend
cd ../leadtime-frontend && claude
```
> Lee CLAUDE.md y backend/app/schemas.py. Usa el subagente frontend-dev. Crea primero frontend/mocks/result.json que cumpla AnalysisResult para el escenario hyperscale_texas, y construye toda la UI contra ese mock. Simula el SSE con timeouts mientras no exista el backend.

## 3. API + integración (sesión A, cuando el CLI funcione)
> Expón el pipeline en FastAPI: GET /api/scenarios, POST /api/analyze y GET /api/analyze/stream (SSE con StreamEvent). Habilita CORS para localhost:3000.

Luego haz merge de la rama frontend y:
> Conecta el frontend al backend real reemplazando el mock y el SSE simulado.

## 4. Revisión (cada bloque)
> Usa el subagente reviewer y arregla todo lo que salga ❌.

## 5. Pulido para el demo
> Activa ENABLE_WEB_SEARCH=1 solo en el agente de proveedores y muestra las fuentes web con link en las tarjetas. Si falla o tarda > 20 s, cae al seed sin romper el flujo.

## Guion de demo (2 min)
1. El problema (15 s): "Un transformador de potencia tarda 3 años. Si te enteras tarde, tu data center de mil millones de dólares se queda sin energizar."
2. Pegar el escenario de Texas → se ven los 5 agentes trabajando (30 s).
3. Resumen ejecutivo + semáforo: "ya vas tarde con los transformadores" (30 s).
4. Proveedores alternativos (nearshoring en México, reacondicionados como puente) (20 s).
5. RFQs listos para enviar → "de semanas de trabajo a 5 minutos" (15 s).
6. Visión (10 s): marketplace de slots de producción y equipos reacondicionados.
