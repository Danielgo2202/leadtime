# Brand Guidelines — LeadTime

## 1. Propósito y Posicionamiento
**LeadTime** es un copiloto de compras e ingeniería de suministro para proyectos de **data centers**. Convierte una descripción de proyecto en un plan accionable (BOM, mapa de riesgo, ruta crítica, proveedores alternativos y RFQs) en minutos.

## 2. Voz y Tono
- **Técnico-ejecutivo**: claro, directo, sin relleno de marketing ni exclamaciones innecesarias.
- **Basado en evidencia**: distingue siempre entre cálculos deterministas, recomendaciones de IA y estimaciones ilustrativas.
- **Aviso obligatorio en UI**: *"Estimaciones para planificación; validar con proveedores."*

## 3. Paleta de Color (Industrial Cockpit)
| Token | Valor | Uso |
|---|---|---|
| `--bg-canvas` | `#0a0c0f` | Fondo principal con retícula técnica sutil |
| `--bg-surface` | `#11141a` | Tarjetas, tablas y paneles de análisis |
| `--border-subtle` | `rgba(255, 255, 255, 0.08)` | Filetes de separación (1px) |
| `--color-amber-brand` | `#f5a524` | Acento principal de marca, CTAs primarios, foco |
| `--text-primary` | `#e4e4e7` | Texto principal (contraste >= 4.5:1) |
| `--text-muted` | `#a1a1aa` | Etiquetas secundarias y metadatos |

**Colores semánticos de riesgo (siempre acompañados de texto/icono, nunca color solo):**
- **Critical**: rojo (`#ef4444`) — *"Ya vas tarde"*
- **High**: ámbar/naranja (`#f59e0b`) — *"Pedir en < 3 meses"*
- **Medium**: azul/cian (`#38bdf8`)
- **Low**: verde (`#22c55e`)

## 4. Tipografía
- **UI & Títulos**: `Geist Sans` (`--font-geist-sans`)
- **Datos técnicos, MW, fechas `order_by`, contadores y timers**: `Geist Mono` (`--font-geist-mono`) con `tabular-nums`.

## 5. Iconografía y Componentes
- Iconos SVG consistentes (sin emojis en controles, tablas ni navegación).
- Enlaces/IDs largos con `overflow-wrap: anywhere`.
- Botones interactivos con `focus-visible` visible en `#f5a524` y feedback táctil (`active:scale-[0.98]`).
