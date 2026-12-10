# Auditoría UI/UX — frontend LeadTime (F2.1)

Fecha: 2026-12-10 · Rama `feat/f2-ui-ux` · Skills: `ui-ux-pro-max` (checklist por prioridad) e `impeccable` (modo **Operate**: dashboard de tarea; precisión y legibilidad por encima de expresión).
Referencia de marca: `docs/brand-guidelines.md`. Revisión sobre el código en `bf31f34`, con datos de `mocks/result.json`.

Los hallazgos quedaron resueltos entre `ec26571` (rediseño F2 de Cristian: header del motor, stepper, filtros, exportación, accesibilidad de tablas y layout responsive) y el commit que agrega este documento (paleta de riesgo de la guía, badge de fuente de proveedores, foco y movimiento reducido globales, cifras tabulares y simulación de Vertex AI en el mock).

Severidad: **P0** bloquea a usuarios · **P1** incumple la guía de marca o la checklist · **P2** pulido.

## Hallazgos

| # | Sev. | Área | Hallazgo | Archivo | Resolución |
|---|---|---|---|---|---|
| 1 | P0 | Teclado | Las filas de `RiskTable` se expanden con `onClick` en `<tr>`: no se alcanzan con Tab ni se activan con Enter/Espacio. | `RiskTable.tsx` | Botón real con `aria-expanded` en la fila. |
| 2 | P0 | Foco | Chips de escenario, Copiar, Expandir y Reintentar no tienen `focus-visible`. | varios | Anillo global `:focus-visible` ámbar `#f5a524`. |
| 3 | P1 | Contraste | `text-zinc-600` (≈2.6:1) y `text-zinc-500` (≈4.1:1) sobre `#0a0c0f` en etiquetas, contadores y metadatos. | varios | Texto secundario a `--text-muted #a1a1aa` (≈7.9:1); zinc-600 solo en decoración. |
| 4 | P1 | Marca | Colores de riesgo fuera de la guía: Alto naranja `#f97316` (guía `#f59e0b`), Medio amarillo (guía cian `#38bdf8`). | `lib/labels.ts` | Paleta semántica de la guía en `RISK_STYLE`. |
| 5 | P1 | Color solo | Los segmentos por categoría del progreso y los rombos del timeline comunican estado solo con color. | `ProgressPanel.tsx`, `Timeline.tsx` | Leyenda textual, `aria-label` por segmento y conteo de riesgo junto al filtro. |
| 6 | P1 | Responsive | Rejillas fijas (`grid-cols-5/4/3/2`) y tablas sin contenedor desplazable: desbordan a 375 px. | `page.tsx`, `ProgressPanel`, `SpecSummary`, `SupplierCards`, tablas | Rejillas mobile-first y `overflow-x-auto` en tablas. |
| 7 | P1 | Movimiento | No se respeta `prefers-reduced-motion` (fade-up, pulse, spin, scroll suave). | `globals.css` | Media query que neutraliza animaciones y transiciones. |
| 8 | P1 | Estado en vivo | El progreso SSE no se anuncia a lectores de pantalla. | `ProgressPanel.tsx` | Región `aria-live="polite"` con resumen de pasos. |
| 9 | P1 | Plan F2.2 | El header solo distingue "LLM" vs "Determinista"; no refleja Vertex AI ni la doble validación. | `page.tsx` | `ModeBadge`: `Vertex AI · Doble Validación` / `Determinista` / `MOCK` / sin conexión. |
| 10 | P1 | Plan F2.2 | El stepper no muestra qué pasos corren en paralelo ni cuáles pasan por el crítico IA. | `ProgressPanel.tsx` | Stepper en dos fases (secuencial → paralelo) con marca de doble validación en spec, riesgo y RFQ. |
| 11 | P1 | Plan F2.2 | Sin filtro por nivel de riesgo en tabla ni timeline. | `RiskTable`, `Timeline` | Filtro compartido con conteos, aplicado a ambas vistas. |
| 12 | P1 | Plan F2.2 | Los RFQs solo se copian como texto plano; no hay exportación. | `RfqList.tsx` | Copiar en Markdown y exportar todos en `.md` y `.json`. |
| 13 | P2 | Plan F2.2 | Las tarjetas de proveedor no distinguen fuente (catálogo curado vs web) más allá de " · web". | `SupplierCards.tsx` | Badges de tipo y de fuente, con enlace externo marcado. |
| 14 | P2 | Tipografía | Texto de 10–10.5 px en etiquetas del timeline y del progreso. | `Timeline`, `ProgressPanel` | Mínimo 11 px en mono y 12 px en texto corrido. |
| 15 | P2 | Tokens | Hex sueltos en componentes (`#0a0c0f`, `#16181d`, `#0d0f12`). | `page.tsx`, `globals.css` | Variables de `docs/brand-guidelines.md` en `:root`. |
| 16 | P2 | Datos | Fechas y contadores sin `tabular-nums`: los números "bailan" durante el streaming. | varios | `tabular-nums` en `font-mono`. |
| 17 | P2 | Desbordes | URLs y nombres largos de proveedores se truncan sin poder leerse completos. | `SupplierCards.tsx` | `overflow-wrap: anywhere`. |

## Integración con el formulario guiado (main, 6ddd58e)
El rediseño de Daniel (formulario guiado, glosario, modo presentación y textos para público no técnico) entró a `main` con rejillas fijas y sin las funciones de F2. Al integrar `main` en `feat/f2-ui-ux` se conservó su versión y se reaplicó encima: estado del motor en el header, stepper en dos fases con marca de doble validación, filtro por nivel del semáforo en tabla y calendario, exportación `.md`/`.json` y copia en Markdown de los RFQs, badge de fuente en proveedores, filas expandibles con teclado, paleta de marca y layout responsive (formulario incluido) sin desborde a 375 px.

## Lo que se conserva
- Estética *Industrial Cockpit* (fondo con retícula, acento ámbar, Geist Sans/Mono): coincide con la guía.
- Aviso fijo *"Estimaciones para planificación; validar con proveedores."*.
- Lógica de streaming (`lib/analysis.ts`, `lib/api.ts`) y el contrato `lib/types.ts`: sin cambios de comportamiento.
