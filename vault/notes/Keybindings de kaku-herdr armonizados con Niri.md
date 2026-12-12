---
date: 2026-12-12
summary: "Por qué Alt+Space (mod Which-Key kaku-leader) es la única fuente de la verdad de atajos en Herdr App bajo Niri: 0 colisiones con Mod/Super, 0 choques con Vim/terminal y 0 acordes de 4 teclas."
tags: [kaku-herdr, keybindings, niri, wayland, herdr, referencia]
draft: false
toc: true
lang: en_US
---

Esta referencia explica cómo conviven sin fricción los atajos de **Niri**, los atajos de tu **terminal** y todas las acciones de **Herdr App** (`herdr-inbox`, `herdr-pilot`, `herdr-mentions`, `herdr-chats`) gestionados por [**kaku-herdr**](https://github.com/kaku-app/kaku-herdr).

Al terminar de leerla sabrás:

1. Por qué **`Alt+Space`** gana por goleada frente a `cmd-*` (choca con Niri) y `Ctrl+B` (choca con Neovim, Readline, tmux y Zed).
2. Cómo funciona el mini-mod *Which-Key* **`kaku-leader`**: pulsas **`Alt+Space`** y con **1 sola tecla** ejecutas cualquier acción (**0 acordes de 4 teclas**).
3. Qué atajos directos rápidos de 2–3 teclas se conservan para navegación repetitiva.
4. Cómo comprobar que `kaku-leader` y `keys.json` están activos sin errores.

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - **Keybindings de kaku-herdr armonizados con Niri** *(estás aquí)*
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - [[Enviar comandos a agentes en Herdr App desde bots externos con hc]]
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]

---

## 1. Por qué `Alt+Space` (`kaku-leader`) y no `Mod` ni `Ctrl+B`

En Wayland/GPUI (`herdr-app`), el modificador `cmd-` de macOS se mapea a **`Super` (`Mod`)**, tecla que **Niri** intercepta antes de que llegue a ninguna ventana (`Mod+B`, `Mod+K`, `Mod+P`, `Mod+T`, `Mod+W`, `Mod+1..9`, `Mod+Shift+H/K/L`, `Mod+Alt+B`, etc.).

Por otro lado:
- **`Ctrl+B`** está libre en Niri, pero choca dentro de los programas que corres en la terminal: en **Neovim/Vim** es *Page Up*, en **Bash/Fish/Readline** retrocede el cursor, en **tmux** es el prefijo y en **Zed** abre el dock derecho.
- **`Alt+Space`** tiene **0 colisiones** en Niri (todos los lanzadores de Niri/Clavis usan `Mod+Space`), **0 colisiones** en terminales/editores y permite erradicar todos los acordes incómodos de 4 teclas (`Ctrl+Alt+Shift+*`).

Al pulsar **`Alt+Space`**, `kaku-herdr` abre el overlay nativo **`kaku-leader`** al pie de Herdr App (una barra *Which-Key* de 4 columnas con estado vivo de agentes, barra interactiva de `Tabs 1..9` y `Spaces [ ]`): pulsas **1 sola tecla** (o haces click en la fila), se ejecuta el comando y la barra desaparece al instante (`Esc` o `Alt+Space` cancelan).

![Overlay Which-Key kaku-leader abierto con Alt+Space](/attachments/picture/kaku-leader-overlay.png)

### Regla de tres capas (cero colisiones)

1. **`Mod` / `Super`** (y `Ctrl+Alt+Delete`): **100% para Niri y Clavis.**
2. **`Ctrl+<letra>`**: **100% para tus programas en terminal** (`Ctrl+B`, `Ctrl+C`, `Ctrl+D`, `Ctrl+R`, `Ctrl+W`, `Ctrl+Z`, etc.).
3. **`Alt+Space` → 1 tecla**: **única fuente de la verdad** para todas las acciones de Herdr Inbox, Pilot, Mentions y Chats.

---

## 2. Chuleta `Alt+Space` → 1 tecla (`kaku-leader`)

### Navegación y paletas

| Tecla tras `Alt+Space` | Acción |
|---|---|
| `k` | Abrir **Herdr Pilot** (skills, sesiones y Plannotator) |
| `p` | **Picker** de workspaces y tabs |
| `/` | **Paleta de comandos** (`app.palette`) |
| `f` | **Filter** Inbox (estado, agente, máquina, texto) |
| `h` | Volver a **Home** |
| `l` | Enfocar **Sidebar** |
| `.` | Saltar al siguiente agente **idle** (con punto vivo si hay agentes esperando o listos) |

### Paneles laterales (Sidebar, Files, Review, Details, Mentions, Chats)

| Tecla tras `Alt+Space` | Acción |
|---|---|
| `b` | Mostrar / ocultar **Sidebar** |
| `o` | Mostrar / ocultar **Panel derecho** (última superficie) |
| `e` | Abrir panel **Files** |
| `g` | Abrir panel **Git Review** |
| `d` | Abrir panel **Details** |
| `t` | Abrir **menú de superficies** del panel derecho |

### Inbox y aplicación

| Tecla tras `Alt+Space` | Acción |
|---|---|
| `s` | **Settle** (archivar agente terminado) |
| `z` | **Undo** (deshacer settle/cierre dentro de 5 s) |
| `r` | **Clean up** (liberar settled, shells idle y procesos) |
| `,` | **Ajustes Inbox** (comportamiento del layout) |
| `a` | **Ajustes Herdr** (`app.settings`) |
| `?` | **Todos los atajos** (abre el buscador vivo `app.help` con todos los keybindings de `keys.json`) |

![Buscador nativo de todos los atajos abierto con Alt+Space y ?](/attachments/picture/kaku-herdr-keybinds-help.png)

### Panes, Tabs y Spaces

| Tecla tras `Alt+Space` | Acción |
|---|---|
| `v` (o `\|`) | **Split derecha** (`pane.split` right) |
| `-` | **Split abajo** (`pane.split` down) |
| `m` | **Maximizar / restaurar pane** (`pane.zoom`) |
| `x` | **Cerrar pane** |
| `c` | **Nuevo tab** (o menú *New* en Home) |
| `q` | **Cerrar tab** (pide confirmación si hay agente activo) |
| `n` | **Nuevo espacio** |
| `[` / `]` | Space **anterior / siguiente** (también clickeables en el footer) |
| `1` … `9` | Ir a **Tab 1..9** (también clickeables en el footer) |
| `Esc` o `Alt+Space` | Cancelar sin ejecutar nada |

---

## 3. Atajos directos rápidos (máximo 2–3 teclas, cero acordes de 4 teclas)

Para acciones de repetición continua donde un prefijo sería más lento, se mantienen solo los atajos directos cómodos:

| Acción | Atajo directo |
|---|---|
| Mover foco entre panes | `Alt+H` / `Alt+J` / `Alt+K` / `Alt+L` |
| Intercambiar panes | `Alt+Shift+H` / `J` / `K` / `L` |
| Ir a Space 1..9 | `Ctrl+1` … `Ctrl+9` |
| Ciclar tabs o superficies del panel | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| Agente / card anterior / siguiente | `Ctrl+Shift+[` / `Ctrl+Shift+]` |
| Toggle rápido de Sidebar | `Ctrl+Shift+B` |
| Redimensionar sidebar o panel derecho | `Ctrl+Alt+H` / `Ctrl+Alt+L` |
| Paleta de comandos (`app.palette`) | `Ctrl+Shift+P` |
| Cambiar de layout (`layout.switch`) | `Ctrl+Shift+L` |
| Dividir pane derecha / abajo | `Ctrl+Shift+O` / `Ctrl+Shift+E` |
| Zoom de pane | `Ctrl+Shift+Z` |
| Renombrar tab / space | `F2` / `Shift+F2` |
| Copiar / pegar / buscar en terminal | `Ctrl+Shift+C` / `Ctrl+Shift+V` / `Ctrl+Shift+F` |
| **Escape hatch** (reset a layout `main`) | `Ctrl+Alt+Shift+Escape` |

> **Nota sobre Herdr CLI:** el prefijo `Ctrl+Space` pertenece al cliente de terminal `herdr` (CLI), no a **Herdr App**. En Herdr App la tecla líder es **`Alt+Space`**.

---

## 4. Cómo personalizar `kaku-leader` o `keys.personal.json`

- Para añadir o reasignar letras dentro de `Alt+Space`, edita [`mods/kaku-leader/main.js`](https://github.com/kaku-app/kaku-herdr/blob/main/mods/kaku-leader/main.js) en `kaku-app/kaku-herdr`.
- Para añadir o retirar (`null`) atajos directos en `keys.json`, edita [`config/keys.personal.json`](https://github.com/kaku-app/kaku-herdr/blob/main/config/keys.personal.json).

> **Cómo comprobar que funcionó**
>
> Verifica que `kaku-leader` pasa `herdr-app check` y que `Alt+Space` está enlazado sin errores:
>
> ```bash
> kaku-herdr-apply --check
> jq '{
>   global_leader: .global["alt-space"],
>   inbox_leader: .["layout:herdr-inbox"]["alt-space"],
>   sidebar: .["layout:herdr-inbox"]["ctrl-shift-b"]
> }' ~/.config/herdr-app/keys.json
> ```
>
> Debe mostrar **7 mods `ok`** (`kaku-leader` incluido) y `mod.open:kaku-leader` en `alt-space`. Con Herdr App enfocada en Niri, pulsa **`Alt+Space`** → aparece la barra *Which-Key* al pie; pulsa **`k`** → se abre Pilot sin tocar Niri; pulsa **`Esc`** → se cierra limpio.

---

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - **Keybindings de kaku-herdr armonizados con Niri** *(estás aquí)*
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - [[Enviar comandos a agentes en Herdr App desde bots externos con hc]]
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]
