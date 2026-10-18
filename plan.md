# plan.md — Mecha Grid Tactics (Estrategia Táctica Grid Isométrica)

> **Estado del Subproyecto:** 🟢 Completado
> **Categoría:** 🎮 Juegos
> **Fecha de creación:** 2026-08-10 · **Última actualización:** 2026-10-17
> **Tecnologías:** HTML5 Canvas 2D (isométrico), Vanilla CSS (HSL), JavaScript ES6+ (scripts clásicos, namespace `window.MGT`), Web Audio API, `localStorage`.

---

## 📌 Resumen del Proyecto

**Mecha Grid Tactics** es un videojuego de estrategia táctica por turnos sobre un mapa isométrico en cuadrícula. El jugador comanda un escuadrón de Mechas de combate cibernéticos (Tanque de Asalto *GOLIATH*, Artillería de Largo Alcance *TITAN*, Mecha de Sigilo/Reconocimiento *PHANTOM* y Unidad Médica *SERAPH*) enfrentándose a fuerzas enemigas en una campaña de 8 misiones con tres tipos de objetivo (eliminación, escolta de convoy y captura de zona). Incorpora mecánicas avanzadas: altura de terreno con bonus de daño, línea de visión (LOS) por Bresenham, ángulo de ataque (frontal/flanco/espalda), cobertura de chatarra, gestión térmica con sobrecalentamiento y aturdimiento, sistema de Puntos de Acción (AP) con Dijkstra para alcance de movimiento, IA enemiga táctica, sonido sintetizado con Web Audio, persistencia de campaña en `localStorage` y controles unificados de ratón y táctil.

---

## 🎯 Objetivos Principales

- [x] **Fase 1: Arquitectura y Sistema de Diseño (CSS / UI)**
  - [x] Interfaz militar de mando cibernético con paneles flotantes HSL (verde oliva ciber + naranja táctico), glassmorphism y modo oscuro pulido.
  - [x] Panel de estado de unidades: PV de blindaje, nivel de sobrecalentamiento, munición por arma y Puntos de Acción (AP).
  - [x] Tipografía táctica moderna (Google Fonts) en `index.html` con layout semántico (`<header>`, `<main>`, `<aside>`, `<footer>`), IDs descriptivos y un único `<h1>`.

- [x] **Fase 2: Motor Isométrico y Reglas Tácticas por Turnos**
  - [x] Renderizador isométrico con proyección `worldToScreen` (`TW2=32, TH2=16, HSTEP=18`), orden de pintado por profundidad `x+y`, sprites vectoriales de Mechas dibujados en Canvas y cámara con arrastre/zoom.
  - [x] Sistema de Puntos de Acción (AP) para movimiento, ataques y reparaciones, con turno del jugador y turno de la IA.
  - [x] Alcance de movimiento por **Dijkstra** con coste por terreno, resaltado de casillas transitables y recorrido de ruta al hacer clic.
  - [x] Sobrecalentamiento: cada arma acumula calor; al llegar al tope (100) el Mecha queda **aturdido** (AP a 0, −3 PV) y se apaga un turno.
  - [x] Bonificadores tácticos: ventaja de altura (+25% por nivel), flanco ×1.25, espalda ×1.5 (pasiva del recon promociona flanco a ×1.5), cobertura ×0.75 y línea de visión por Bresenham (muros y elevaciones bloquean disparos directos; los misiles son balísticos y la ignoran).

- [x] **Fase 3: Campaña, IA Enemiga y Audio**
  - [x] IA táctica enemiga: evalúa posiciones de disparo, busca altura/cobertura, prioriza unidades debilitadas y elige armas por alcance/LOS.
  - [x] Campaña de 8 misiones con objetivos variados (Eliminación, Escolta de convoy, Captura de base), breves narrativos y mapas con muros, mesetas y chatarra.
  - [x] Efectos de sonido sintetizados con Web Audio API (pasos metálicos, cañón, metralla, misiles, railgun, reparación, sobrecalentamiento, UI).

- [x] **Fase 4: Persistencia, Entrada y Calidad**
  - [x] Progreso de campaña y estado del escuadrón persistidos en `localStorage` (con reinicio de campaña).
  - [x] Compatibilidad fluida con ratón y pantallas táctiles (puntero unificado sobre Canvas).
  - [x] Suite de pruebas `tests/logic.test.js` (73 aserciones) que verifica la lógica real del juego en Node: parseo de mapas, LOS, *picking* de unidades, mensajes de bloqueo y matemática de combate.

---

## 🏗️ Arquitectura

- **Patrón arquitectónico:** **SPA** (una única página sin recargas) + **Event-Driven** (el bucle de misión reacciona a clics de entrada y a los eventos de fin de turno/animación). Sin backend: todo se ejecuta en el navegador y funciona abriendo `index.html` directamente (`file://`) gracias a scripts clásicos sin módulos.
- **Estructura de archivos:**

```text
mecha-grid-tactics/
├── index.html          # Interfaz táctica de mando y lienzo isométrico (semántica, un solo <h1>)
├── css/
│   └── style.css       # HUD de mando militar premium (HSL, glassmorphism, microinteracciones)
├── js/
│   ├── grid.js         # Parseo de plantillas, terreno/altura/cobertura, LOS (Bresenham), Dijkstra
│   ├── units.js        # Clase Unit, catálogo de armas y tipos, flanco/altura/cobertura, resolución de daño, calor
│   ├── isoRender.js    # Proyección isométrica, sprites Canvas, cámara y picking (prioridad de unidades)
│   ├── ai.js           # IA enemiga táctica (posición, arma, objetivo)
│   ├── audio.js        # Síntesis Web Audio de efectos
│   └── app.js          # Estados de juego, campaña de 8 misiones, turnos, HUD y modales
├── assets/
│   └── README.md       # Nota: sprites dibujados por código; sin binarios
├── tests/
│   └── logic.test.js   # Suite Node de 73 aserciones sobre el código real (G1-G5)
└── plan.md             # Hoja de ruta y bitácora del juego
```

- **Flujo de datos:** entrada (ratón/táctil) → `app.js` (estado de misión y selección) consulta `grid.js` (Dijkstra/LOS/alcances) y `units.js` (costes AP, calor, `resolveDamage`) → `isoRender.js` proyecta el mundo a Canvas y resuelve el *picking* de vuelta a casilla → HUD actualizado por DOM (`app.js`). Persistencia del progreso vía `localStorage`; sonido despachado a `audio.js` desde los eventos de combate. La IA enemiga (`ai.js`) reutiliza las mismas primitivas de `grid.js`/`units.js` que el jugador (misma matemática para ambos bandos).

---

## 🧠 Paradigma de Programación

- **Paradigma predominante: Híbrido.**
  - **Imperativo / Procedimental** en el motor de reglas: `grid.js` (parseo, Bresenham, Dijkstra) y la resolución de combate de `units.js`, por ser algoritmos numéricos directos y verificables.
  - **Orientado a Objetos** en el molde de entidades: clase `Unit` con estado (PV, AP, calor, munición, orientación) y métodos (`addHeat`, reparación), organizada bajo el namespace global `MGT` que evita el encadenado de módulos (compatibilidad `file://`).
  - **Event-Driven** en la capa de interacción: clics/táctil sobre Canvas, botones del HUD, fin de turno, animaciones y transiciones de estado de misión.
  - **Declarativo** en los datos: los mapas de la campaña se declaran como plantillas de texto (`.` suelo, `#` muro, `1`/`2` mesetas, `c` cobertura, `A`/`E`/`V`/`X` despliegues) que `parseMap` materializa, y la UI es HTML semántico descrito en `index.html`.
- **Justificación:** un juego táctico por turnos necesita reglas matemáticas puras y testeables (procedimental), entidades con estado propio (POO), reactividad inmediata a la entrada (eventos) y datos de nivel fáciles de editar (declarativo). La combinación mantiene el núcleo de reglas aislado de la presentación, lo que permitió verificarlo con la suite Node `tests/logic.test.js` sin navegador.

---

## 📝 Bitácora de Cambios

- **2026-08-10:** Inicialización del archivo `plan.md` para el juego de estrategia táctica isométrica de Mechas.
- **2026-10-03:** Sincronización de estado en auditoría del portafolio (17 tareas registradas como pendientes).
- **2026-10-11:** Desarrollo completo del juego: motor isométrico (`isoRender.js`), reglas tácticas (`grid.js`, `units.js`), IA (`ai.js`), audio sintetizado (`audio.js`), campaña de 8 misiones con HUD militar premium (`app.js`, `index.html`, `css/style.css`). Verificación de juego completa (e2e) en navegador: despliegue, movimiento, combate, sobrecalentamiento, IA, victoria y persistencia.
- **2026-10-12 (fix del reporte "no puedo señalar enemigos junto al muro"):**
  - **Picking por prioridad de unidades** en `isoRender.js` (`screenToTile`): antes de evaluar los rombos de las casillas, se comprueban las siluetas visibles de las unidades (caja por sprite, la más cercana a cámara primero). El rombo elevado del muro ya no "roba" los clics sobre la cabeza de un enemigo parcialmente oculto tras el muro.
  - **Feedback de bloqueo** en `app.js` (`targetBlockReason`): los clics de ataque/reparación sobre un objetivo no válido muestran la razón exacta en el registro de combate y en el tooltip (`⚠ ${callsign}: fuera de alcance… / demasiado cerca… / sin línea de visión: el muro o la elevación bloquean el disparo directo`). Antes el clic fallaba en silencio.
  - **Bug CHAR_TERRAIN** en `grid.js`: los dígitos `'1'`/`'2'` de las plantillas no estaban mapeados, así que toda meseta elevada se parseaba como vacío (intransitable y bloqueando la visión). Añadidos ambos caracteres; las mesetas vuelven a ser escalables para ganar ventaja de altura, como prometían los breves de misión.
- **2026-10-12:** Suite de pruebas `tests/logic.test.js`: 73 aserciones en 5 grupos (G1 parseo de mapas, G2 línea de visión, G3 picking de unidades, G4 mensajes de bloqueo, G5 matemática de combate) ejecutadas sobre el código real extraído de `js/` — **todas en verde**. Se analizó la línea Bresenham y se confirmó que el tratamiento de los pasos diagonales en los quiebres de esquina es correcto (el rayo centro a centro siempre atraviesa el interior de la casilla diagonal, que por tanto debe bloquear); no requirió cambios.
- **2026-10-17 (auditoría y adecuación a `DESIGN.md` del portafolio):** El proyecto ya cumplía lo esencial del estándar: paleta 100% HSL sin colores planos, modo oscuro por defecto, tokens en `:root`, glassmorphism con `backdrop-filter`, HTML semántico con IDs descriptivos únicos y un solo `<h1>`, microinteracciones con elevación y responsive móvil/escritorio en Vanilla CSS. Brechas corregidas: (1) §3.3 la fuente display `Chakra Petch` no figuraba en la lista aprobada → migrada a **Outfit** (con Inter ya presente) en el `<link>` de `index.html`, el token `--font-display` y las dos etiquetas de Canvas de `isoRender.js`; (2) §3.3 escala tipográfica migrada de `px` a `rem` (74 declaraciones, raíz 16 px, tamaño computado idéntico); (3) §3.4 transiciones `ease` sustituidas por el token `--ease: cubic-bezier(0.4, 0, 0.2, 1)` (26 usos); (4) §3.4 foco visible accesible: `:focus-visible` global con outline y anillo interior `inset` para los controles biselados con `clip-path` (que recortan el outline exterior); (5) §4.3 orden de secciones del stylesheet (Reset → Variables → Tipografía/Layout → Componentes → Utilidades/Animaciones → Media Queries) y §3.2 sombra en capas en las tarjetas del menú. El MCP `stitch` no estaba disponible en la sesión, así que se aplicó la vía de "diseño de tokens coherentes" del checklist §5. La suite de 73 pruebas se re-ejecutó tras los cambios: todas en verde.

---

## 🕒 Versionado, Fechas e Historial del Proyecto
- **Versión Actual del Proyecto (SemVer)**: `v1.0.1`
- **Fecha de Inicio / Creación**: `2026-08-10`
- **Última Actualización**: `2026-10-17`
- **Estado del Ciclo de Vida**: 🟦 Completado Local (Listo para publicar)
- **Versiones de Software / Stack**: HTML5 Semántico + CSS3 (Variables HSL, Google Fonts Outfit/Inter) + JavaScript ES2024+ (scripts clásicos, namespace `window.MGT`) + Web Audio API + `localStorage` — juego 100% cliente, sin base de datos *(ver [`VERSIONING.md`](../docs/guides/VERSIONING.md) y [`TECH_STACK.md`](../docs/ops-infra/TECH_STACK.md))*

## 📜 Historial de Cambios

| Fecha | Versión | Hito / Detalle Histórico |
| :--- | :---: | :--- |
| 2026-10-17 | `v1.0.1` | Auditoría de cumplimiento de `DESIGN.md` (§3–§5): fuente display aprobada (Outfit), escala tipográfica `rem`, token de transición `--ease`, foco visible `:focus-visible`, orden de secciones CSS (§4.3) y sombras en capas (§3.2); suite de 73 pruebas en verde. |
| 2026-10-17 | `v1.0.0` | Estandarización de metadatos de versionado SemVer, matriz de software 2026 y recomendación de destino remoto según `VERSIONING.md` y `AGENTS.md`. |
| 2026-10-03 | `v1.0.0` | Implementación completa del entregable core local y validación en auditoría de portafolio (`PLANS-STATUS.md`). |
| 2026-08-10 | `v0.1.0` | Inicio histórico del proyecto: creación de carpeta, definición de arquitectura y `plan.md` inicial. |

## 🌐 Propósito de Visibilidad y Destino Remoto (Recomendación Estratégica)
- **Nivel de Visibilidad Recomendado**: `Público (Open Source / Portafolio)`
- **Plataforma Remota Recomendada**: `GitHub` (`12D229D`)
- **Plataforma de Despliegue CI/CD Sugerida**: `GitHub Pages / Cloudflare Pages`
- **Justificación de Recursos**: Proyecto interactivo de vitrina, manual técnico HTML5, simulador o videojuego web; aprovecha el hosting gratuito de GitHub Pages y los minutos ilimitados de GitHub Actions en repositorios públicos (< 1 GB).

## Estado actual

🟢 **Completado** — 17/17 tareas de las 4 fases completadas, 3 bugs corregidos (picking tras muro, feedback de objetivos bloqueados, mesetas en CHAR_TERRAIN), suite de lógica de 73 pruebas en verde e interfaz alineada con las políticas de `DESIGN.md` (tipografías aprobadas Outfit/Inter, escala `rem`, foco visible y token de transición estándar). Jugable con `index.html` directamente o vía servidor local (por ejemplo `python -m http.server 8642`).


