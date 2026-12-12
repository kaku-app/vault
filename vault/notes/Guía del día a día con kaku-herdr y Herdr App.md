---
date: 2026-12-12
summary: "Walkthrough práctico del día a día para coordinar varios agentes de IA en Herdr App con kaku-herdr en Arch Linux y Niri: Inbox Zero, Lists/worktrees, Files, Mentions, Chats, Pilot y Plannotator."
tags: [kaku-herdr, herdr, walkthrough, flujo-de-trabajo, agentes, plannotator]
draft: false
toc: true
lang: en_US
---

Esta guía es un **recorrido práctico de cero a productivo** para usar **Herdr App** con [**kaku-herdr**](https://github.com/kaku-app/kaku-herdr) en **Arch Linux + Niri**. Todas las acciones usan la tecla líder única **`Alt+Space`** (`kaku-leader`, barra *Which-Key* de 1 tecla con **`Alt+Space` → `?`** para consultar todos los atajos vivos, cero acordes de 4 teclas — ver [[Keybindings de kaku-herdr armonizados con Niri]]).

![Vista completa de Herdr App con la sidebar Inbox y kaku-leader abierto al pie](/attachments/picture/kaku-leader-workspace.png)

Al recorrer estos 7 flujos sabrás cómo:

1. Arrancar varios agentes en paralelo y seguir su estado de un vistazo desde la **Inbox**.
2. Practicar *Inbox Zero* con agentes (Settle, Snooze, Pin, Undo y filtros combinados).
3. Alternar entre trabajo por urgencia (**Inbox**) y por estructura de repositorios y worktrees (**Lists**).
4. Aprovechar el panel derecho (**Files**, **Mentions** y **Chats** entre agentes con `hc`).
5. Usar **Pilot** y **Plannotator** para skills, sesiones y revisión visual de planes.
6. Liberar memoria/CPU con **Clean up** y diagnosticar cualquier problema en segundos.

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - [[Keybindings de kaku-herdr armonizados con Niri]]
> - **Guía del día a día con kaku-herdr y Herdr App** *(estás aquí)*
> - [[Enviar comandos a agentes en Herdr App desde bots externos con hc]]
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]

---

## Antes de empezar: el modelo mental en dos frases

- **Herdr App manda en la interfaz:** espacios, tabs, cards de atención, sidebar y panel derecho.
- **`herdr-core` (`hc`) manda en los terminales:** tus agentes y shells siguen corriendo en segundo plano aunque cierres la ventana, y pueden pasarse mensajes entre sí por dirección (`t1`, `t2`, …).

Comandos rápidos de estado que puedes correr en cualquier momento:

```bash
herdr-app status          # qué layout, espacio y pane están visibles
herdr-app ls              # espacios, tabs y terminales registrados
hc ls --table             # terminales vivos en herdr-core (t1, t2…)
hc get t1                 # detalle completo de un terminal
```

---

## 1. Tu primer agente dentro de Inbox

**Objetivo:** arrancar un agente y seguir su estado en tiempo real desde la sidebar izquierda.

1. Abre **Herdr App** (el layout `herdr-inbox` debe estar activo; si no, corre `kaku-herdr-apply`).
2. Pulsa `Alt+Space` luego `h` para ir a **Home**, o `Alt+Space` luego `n` (`Ctrl+Shift+N`) para abrir un **espacio nuevo** con su primer tab.
3. Dentro del terminal, navega a tu proyecto (`/ruta/a/tu-proyecto`) y arranca tu agente preferido (`pi`, `opencode`, `agy` o `cursor-agent`).
4. Observa la sidebar izquierda (**Inbox**): el agente aparece como una **card** con un indicador vivo:
   - **Círculo discontinuo:** trabajando.
   - **`!`:** esperando tu aprobación o respuesta.
   - **Punto sólido:** turno terminado, listo para revisar.
5. Usa `Ctrl+Shift+]` y `Ctrl+Shift+[` para saltar entre cards, y `Alt+Space` luego `.` para brincar directo al siguiente agente en espera (*idle*).

> **Cómo comprobar que funcionó**
>
> Al enviar un prompt corto al agente, su card en la sidebar cambia a estado activo y, al terminar, queda marcada como lista; `Ctrl+Shift+]` te lleva directo a ella sin usar el ratón.

---

## 2. Triaje rápido: Inbox Zero para agentes

**Objetivo:** mantener arriba solo lo que necesita tu atención sin cerrar terminales que quizá vuelvas a usar.

1. Revisa un agente terminado y pulsa `Alt+Space` luego `s` (**Settle**): la card pasa a la repisa plegada *Settled* sin matar el proceso. Si el agente vuelve a producir actividad, reaparece automáticamente arriba.
2. Si lo archivaste por accidente, pulsa `Alt+Space` luego `z` (**Undo**) antes de 5 segundos para traerlo de vuelta.
3. Haz hover sobre una card:
   - **Pin** (chincheta): fija agentes prioritarios arriba con tu propio orden.
   - **Snooze** (reloj): pospone la card a la repisa *Snoozed*; cuando venza el tiempo vuelve marcada `Woke`.
4. Click derecho sobre una card terminada → **Mark unread** para devolverla a pendientes, o **Copy address** si otro agente necesita su identificador `tN`.
5. También puedes arrastrar una card unos píxeles para soltarla directamente sobre *Pinned* o *Settled* (`Esc` cancela).

> **Cómo comprobar que funcionó**
>
> Al pulsar `Alt+Space` → `s` sobre un agente terminado, la card desaparece de la lista activa hacia *Settled*; al pulsar `Alt+Space` → `z` dentro de los 5 s siguientes, vuelve exactamente a su lugar.

---

## 3. Encontrar cualquier agente: Filter y Picker

**Objetivo:** saltar a un agente concreto cuando tienes 10 o 20 sesiones abiertas.

1. Pulsa `Alt+Space` luego `f` para abrir el popover **Filter**.
2. Combina facetas sin cerrar el popover: por ejemplo **Grouping → Status**, **Ordering → Updated**, **Filters → Not seen** y **Agent → opencode** (o escribe texto tras pulsar `/`).
3. Navega las opciones con `h/j/k/l` o flechas, `Enter` activa/desactiva y `Esc` cierra. El botón **Clear filters** limpia filtros pero mantiene tu agrupación y orden.
4. Para ir directo a un espacio o tab por nombre, pulsa `Alt+Space` luego `p` (**Picker**), escribe parte del nombre y pulsa `Enter`.

> **Cómo comprobar que funcionó**
>
> Con un filtro activo, `Ctrl+Shift+]` y `Ctrl+Shift+[` recorren únicamente las cards visibles (respetan filtros y secciones plegadas).

---

## 4. Lists, proyectos recordados y worktrees en paralelo

**Objetivo:** organizar el trabajo por repositorio y rama cuando quieras lanzar varios agentes sobre el mismo proyecto sin que se pisen archivos.

1. Pulsa `Alt+Space` luego `l` para enfocar la sidebar y cambia de **Inbox** a **Lists** (o desde `Alt+Space` → `,` → *Sidebar shows*).
2. En **Lists** cada espacio muestra su repositorio, rama y estado *ahead/behind*.
3. Haz click derecho sobre un espacio git → **New worktree**: crea un checkout aislado y abre un espacio nuevo sobre esa rama. En Lists el worktree aparece plegado bajo su repositorio principal.
4. Usa `Ctrl+1..9` para saltar entre espacios y `Alt+Space` → `1..9` para saltar entre tabs dentro del espacio actual.
5. Si cierras un espacio, su carpeta queda recordada bajo **Projects** en el menú *New* (`Alt+Space` → `c` en Home) para reabrirla en un clic.

> **Cómo comprobar que funcionó**
>
> Al crear un worktree desde Lists, aparece un nuevo espacio con su propia rama independiente y puedes arrancar otro agente en paralelo sin modificar el árbol de trabajo principal.

---

## 5. Panel derecho: Files, Mentions y Chats entre agentes

**Objetivo:** inspeccionar archivos del proyecto, revisar lo que citó el agente y ver hilos de comunicación entre agentes sin abandonar la ventana.

1. **Files (`Alt+Space` → `e`):** abre el explorador del proyecto en el panel derecho.
   - Busca rutas en *Search files*, abre un archivo para previsualizarlo o **arrastra cualquier fila al terminal** para pegar su ruta entrecomillada sin pulsar Enter.
   - Click derecho → **Copy path** o **Insert into this tab's last active terminal**.
2. **Alternar superficies (`Alt+Space` → `o`, `Ctrl+Tab` / `Ctrl+Shift+Tab`, `Alt+Space` → `t`):**
   - `Alt+Space` → `o` muestra u oculta el panel derecho en tu última superficie.
   - `Ctrl+Tab` y `Ctrl+Shift+Tab` rotan entre **Files**, **Mentions** y **Chats**.
   - `Alt+Space` → `t` abre el menú de superficies; `Ctrl+Alt+H` / `Ctrl+Alt+L` redimensionan el panel.
3. **Mentions:** recolecta automáticamente archivos, imágenes y URLs que el agente activo mencionó en su salida para abrirlos o copiarlos con un clic.
4. **Chats (`hc`):** cuando un agente envía un mensaje a otro usando `hc send` o `hc put`, el shim `~/.local/bin/hc` registra el intercambio y **Chats** lo dibuja como un hilo legible.

> **Cómo comprobar que funcionó**
>
> Ejecuta `which hc && hc --version`: debe responder con `/home/TU_USUARIO/.local/bin/hc` y la versión de `herdr-core` (p. ej. `hc 0.1.23`), confirmando que el shim envuelve al binario real sin errores.

---

## 6. Pilot y Plannotator: skills, sesiones y revisión visual

**Objetivo:** gestionar skills, retomar sesiones y revisar planes de agentes con interfaz visual.

1. Pulsa `Alt+Space` luego `k` para abrir **Herdr Pilot**.
2. Usa `Tab` y `Shift+Tab` para moverte entre sus pestañas (skills instaladas, sesiones recientes, acciones rápidas y puente de **Plannotator**).
3. Cuando un agente entra en modo plan o abre una revisión con **Plannotator**, puedes anotar comentarios directamente en el navegador y enviarlos de vuelta al agente.
4. Cierra Pilot con `Esc` o `Alt+Space`.

> **Cómo comprobar que funcionó**
>
> Ejecuta `plannotator --version` en un terminal dentro de Herdr App y pulsa `Alt+Space` → `k`: Pilot debe abrir como overlay y mostrar la integración lista sin errores en la esquina.

---

## 7. Clean up, personalización y recuperación

**Objetivo:** liberar procesos olvidados al terminar una jornada y saber recuperarte ante cualquier fallo.

1. Pulsa `Alt+Space` luego `r` (**Clean up**): separa en bloques *Settled*, *Idle shells* y *Left behind* (servidores de desarrollo u otros procesos en espacios sin agente trabajando). Puedes cerrar filas individuales (`Ctrl+D`) o todo un bloque sin afectar espacios activos.
2. Pulsa `Alt+Space` luego `,` para ajustar el comportamiento del layout (*After putting away*: volver a Home o saltar a la siguiente card; *Home shows*: página por defecto o terminal).
3. Si en algún momento un mod falla o una edición manual rompe el layout:
   - Pulsa **`Ctrl+Alt+Shift+Escape`** (escape hatch irrompible que regresa a `main`).
   - Revisa errores con:
     ```bash
     ls -la ~/.config/herdr-app/*.error 2>/dev/null || echo "sin errores"
     kaku-herdr-apply --check
     ```
   - Si algo quedó desalineado, corre `kaku-herdr-apply` para restaurar el estado SSoT desde `/usr/share/kaku-herdr/`.

> **Cómo comprobar que funcionó**
>
> Al correr `kaku-herdr-apply --check`, los **7 mods** (`kaku-leader` incluido) reportan `ok` y no existe ningún archivo `keys.error` ni `layout.error` en `~/.config/herdr-app/`.

---

## ¿Qué funciona hoy en Linux y qué sigue en hoja de ruta?

- **Funciona hoy al 100%:** todos los mods y verificaciones `herdr-app check`, `kaku-leader` (`Alt+Space` + `?` para todos los atajos), Inbox/Lists/filtros/settle/snooze/pin, Files (leer, buscar, copiar ruta, insertar, arrastrar), Mentions (listar, abrir en editor de terminal, copiar), Chats (`hc` shim + hilos), Pilot (skills, sesiones, copiar respuesta vía shim `pbcopy`, notificaciones vía shim `osascript`), Plannotator completo y todos los atajos armonizados con Niri.
- **Pendiente de portar en nuestras ramas `personal` (macOS-only por ahora):** *Open in* / *Reveal in Finder* en Files/Details (`open -Ra`/`-R`), *Open URL* / previews con `sips` / reproducción de audio JXA en Mentions. El plan técnico exacto para portar cada uno está en [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]].

---

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - [[Keybindings de kaku-herdr armonizados con Niri]]
> - **Guía del día a día con kaku-herdr y Herdr App** *(estás aquí)*
> - [[Enviar comandos a agentes en Herdr App desde bots externos con hc]]
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]
