---
date: 2026-12-12
summary: Por qué los atajos macOS de Herdr App chocan con Niri en Wayland, la regla Ctrl+Alt+<tecla> de kaku-herdr y la chuleta completa de keybindings armonizados sin colisiones.
tags: [kaku-herdr, keybindings, niri, wayland, herdr, referencia]
draft: false
toc: true
lang: en_US
---

Esta referencia explica cómo conviven sin pisarse los atajos de **Niri**, los atajos de tu **terminal** y todos los atajos de **Herdr App** (`herdr-inbox`, `herdr-pilot`, `herdr-mentions`, `herdr-chats`) gestionados por [**kaku-herdr**](https://github.com/kaku-app/kaku-herdr).

Al terminar de leerla sabrás:

1. Por qué los atajos `cmd-*` originales de macOS quedan bloqueados en Niri.
2. La regla mnemotécnica única (`Ctrl+Alt+<tecla>` + `Ctrl+Shift+B`) para recordar cualquier acción de Herdr App sin mirar una tabla.
3. Qué atajos exactos usar para navegación, triaje de Inbox, paneles laterales, Pilot y recuperación.
4. Dónde editar o añadir atajos personales para que sobrevivan a todas las actualizaciones.

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - **Keybindings de kaku-herdr armonizados con Niri** *(estás aquí)*
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]

---

## 1. El problema en Linux / Niri y la regla de armonización

En Wayland/GPUI (`herdr-app`), el modificador `cmd-` de macOS corresponde a la tecla **`Super` (`Mod`)**. Pero en un compositor tiling como **Niri**, el compositor captura `Mod+<tecla>` **antes** de que la pulsación llegue a ninguna ventana.

Por eso, sin armonización, atajos esenciales de `herdr-inbox` y `herdr-pilot` chocaban de frente contra tu escritorio:

| Atajo original (macOS) | Qué hacía en Herdr App | Qué interceptaba Niri en Linux |
|---|---|---|
| `cmd-b` | Mostrar/ocultar sidebar | `Mod+B` → abrir navegador Zen |
| `cmd-k` | Filtrar Inbox | `Mod+K` → foco ventana arriba |
| `cmd-shift-k` | Abrir Herdr Pilot | `Mod+Shift+K` → foco monitor arriba |
| `cmd-p` | Picker de workspaces/tabs | `Mod+P` → Clavis Clipboard |
| `cmd-t` | Nuevo tab / menú de superficie | `Mod+T` → abrir Kitty |
| `cmd-w` | Cerrar tab / overlay | `Mod+W` → Wallpaper aleatorio |
| `cmd-alt-b` | Toggle panel derecho | `Mod+Alt+B` → Toggle transparencia |
| `cmd-shift-h` / `cmd-shift-l` | Home / enfocar sidebar | `Mod+Shift+H/L` → foco monitor izq./der. |
| `cmd-1..9`, `cmd-[` / `cmd-]` | Tabs 1..9 y navegar cards | `Mod+1..9` workspaces, `Mod+[`/`]` columnas |

### La regla de tres capas (cero colisiones)

En nuestra configuración armonizada ([`config/keys.personal.json`](https://github.com/kaku-app/kaku-herdr/blob/main/config/keys.personal.json)):

1. **`Mod` / `Super`** (y `Ctrl+Alt+Delete`): **100% reservados para Niri y Clavis.**
2. **`Ctrl+<letra>`**: **100% reservados para tus programas en terminal** (`Ctrl+C`, `Ctrl+D`, `Ctrl+R`, `Ctrl+W`, `Ctrl+A/E/U/K`, `Ctrl+Z`, `Ctrl+[`).
3. **`Ctrl+Alt+<tecla>`** (y `Ctrl+Shift+B` para el sidebar): **todas las acciones de Herdr Inbox, Pilot, Mentions y Chats**, con la inicial en inglés de cada función (`K` Pilot, `F` Filter, `P` Picker, `E` Explorer/Files, `G` Git review, `D` Details, `S` Settle, `Z` Undo, `R` Cleanup/Reset, `B` Panel derecho).

---

## 2. Chuleta completa (`layout:herdr-inbox`)

### Navegación, espacios y tabs

| Acción | Atajo Linux / Niri | Notas |
|---|---|---|
| Volver a **Home** | `Ctrl+Alt+Shift+H` | Reemplaza `cmd-shift-h` |
| **Picker** de workspaces y tabs | `Ctrl+Alt+P` | Reemplaza `cmd-p` (deja libre `Ctrl+Shift+P` para Command Palette) |
| **Nuevo tab** (o abrir *New* en Home) | `Ctrl+Alt+C` | Equivalente Linux de `cmd-t` |
| **Nuevo espacio** | `Ctrl+Shift+N` | Atajo global de Herdr App |
| Ir a **Tab 1..9** | `Ctrl+Alt+1` … `Ctrl+Alt+9` | Reemplaza `cmd-1..9` |
| Ir a **Space 1..9** | `Ctrl+1` … `Ctrl+9` *(o `Ctrl+Alt+Shift+1..9`)* | Nativo del layout |
| Tab anterior / siguiente | `Ctrl+Alt+[` / `Ctrl+Alt+]` | Reemplaza `cmd-shift-[` / `]` |
| Agente / card anterior / siguiente | `Ctrl+Shift+[` / `Ctrl+Shift+]` | Reemplaza `cmd-[` / `]` |
| Space anterior / siguiente | `Ctrl+Alt+Shift+[` / `Ctrl+Alt+Shift+]` | Reemplaza `cmd-alt-[` / `]` |
| Ciclar tabs o superficies del panel | `Ctrl+Tab` / `Ctrl+Shift+Tab` | Funciona en terminal y en paneles |
| Cerrar **pane** / cerrar **overlay** | `Ctrl+Alt+X` | También cierra `mod:pilot` |
| Cerrar **tab** / cerrar **overlay** | `Ctrl+Alt+Shift+X` | Pide confirmación si hay un agente activo |

### Triaje y control de la Inbox

| Acción | Atajo Linux / Niri | Mnemotecnia |
|---|---|---|
| Mostrar / ocultar **Sidebar** | `Ctrl+Shift+B` | **B**ar (gana el fork sobre el toggle genérico) |
| Enfocar **Sidebar** | `Ctrl+Alt+Shift+L` | **L**ista / Sidebar (deja libre `Ctrl+Shift+L` para `layout.switch`) |
| **Filtrar** Inbox (estado, agente, máquina, texto) | `Ctrl+Alt+F` | **F**ilter |
| **Settle** (archivar agente terminado) | `Ctrl+Alt+S` | **S**ettle |
| **Undo** (deshacer settle/cierre dentro de 5 s) | `Ctrl+Alt+Z` | **Z** Undo (deja libre `Ctrl+Shift+Z` para `pane.zoom`) |
| Siguiente agente **idle** | `Ctrl+Alt+.` | Punto = siguiente pendiente |
| **Clean up** (liberar settled, shells idle, procesos) | `Ctrl+Alt+R` | **R**eclaim / clean up |
| **Ajustes** del layout Inbox | `Ctrl+Alt+,` | Coma = Settings del layout |

### Panel derecho (Files, Mentions, Chats, Review) y Pilot

| Acción | Atajo Linux / Niri | Mnemotecnia |
|---|---|---|
| Abrir **Herdr Pilot** (skills, sesiones, Plannotator) | `Ctrl+Alt+K` | **K** command/pilot (en `global` y `layout:herdr-inbox`) |
| Mostrar / ocultar **Panel derecho** | `Ctrl+Alt+B` | **B**ox / Panel derecho |
| Abrir panel **Files** | `Ctrl+Alt+E` | **E**xplorer |
| Abrir panel **Git Review** | `Ctrl+Alt+G` | **G**it review |
| Abrir panel **Details** | `Ctrl+Alt+D` | **D**etails |
| Menú de superficies *(dentro de Mentions/Chats/Files/Review)* | `Ctrl+Alt+T` o `Ctrl+Alt+C` | **T**ab / superficie |
| Redimensionar sidebar o panel derecho | `Ctrl+Alt+H` / `Ctrl+Alt+L` | Vim `H` / `L` |
| Navegar dentro de **Pilot** | `Tab` / `Shift+Tab` / `Esc` | Pestaña siguiente, anterior, volver |

### Atajos globales de Herdr App preservados

| Acción | Atajo |
|---|---|
| Paleta de comandos (`app.palette`) | `Ctrl+Shift+P` |
| Cambiar de layout (`layout.switch`) | `Ctrl+Shift+L` |
| Dividir panel derecha / abajo | `Ctrl+Shift+O` / `Ctrl+Shift+E` |
| Mover foco entre panes | `Alt+H` / `Alt+J` / `Alt+K` / `Alt+L` |
| Intercambiar panes | `Alt+Shift+H` / `J` / `K` / `L` |
| Zoom de pane | `Ctrl+Shift+Z` |
| Renombrar tab / space | `F2` / `Shift+F2` |
| Zoom de ventana (aumentar / reducir / reset) | `Ctrl++` / `Ctrl+-` / `Ctrl+0` |
| Copiar / pegar / buscar en terminal | `Ctrl+Shift+C` / `Ctrl+Shift+V` / `Ctrl+Shift+F` |
| **Escape hatch** (reset a layout `main`) | `Ctrl+Alt+Shift+Escape` |

> **Nota sobre Herdr CLI:** el prefijo `Ctrl+Space` pertenece al cliente de terminal `herdr` (CLI), no a **Herdr App**. En Herdr App no hay tecla prefijo; todos los atajos son directos.

---

## 3. Cómo agregar o ajustar atajos propios sin perderlos

No edites `~/.config/herdr-app/keys.json` a mano si quieres que tus cambios viajen a todas tus PCs y sobrevivan a actualizaciones de los mods:

1. Edita [`config/keys.personal.json`](https://github.com/kaku-app/kaku-herdr/blob/main/config/keys.personal.json) en el repo `kaku-app/kaku-herdr`.
2. `kaku-herdr-apply` fusiona `keys.personal.json` **después** de `herdr-inbox/scripts/update.sh`, por lo que tus claves explícitas siempre ganan sobre los defaults upstream.
3. Antes de elegir un atajo nuevo, comprueba que Niri no lo use (solo evita `Mod`/`Super` y `Ctrl+Alt+Delete`) y corre `make check` en `kaku-herdr`.

> **Cómo comprobar que funcionó**
>
> Verifica que el archivo vivo en Herdr App tiene tus atajos armonizados y cero errores de parseo:
>
> ```bash
> ls -l ~/.config/herdr-app/keys.json ~/.config/herdr-app/keys.error 2>&1
> jq '{
>   pilot: .["layout:herdr-inbox"]["ctrl-alt-k"],
>   sidebar: .["layout:herdr-inbox"]["ctrl-shift-b"],
>   panel: .["layout:herdr-inbox"]["ctrl-alt-b"],
>   filter: .["layout:herdr-inbox"]["ctrl-alt-f"],
>   picker: .["layout:herdr-inbox"]["ctrl-alt-p"],
>   pilot_close: .["mod:pilot"]["ctrl-alt-x"]
> }' ~/.config/herdr-app/keys.json
> ```
>
> Debe mostrar las 6 acciones asignadas, `keys.json` apuntando a `~/.local/share/kaku-herdr/keys.json` y ningún archivo `keys.error`. Luego pruébalo en vivo dentro de Herdr App: `Ctrl+Alt+K` debe abrir Pilot sin que Niri cambie de monitor.

---

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - **Keybindings de kaku-herdr armonizados con Niri** *(estás aquí)*
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]
