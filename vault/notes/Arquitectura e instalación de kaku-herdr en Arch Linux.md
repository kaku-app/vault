---
date: 2026-12-12
summary: Arquitectura SSoT de kaku-herdr, por qué está diseñada en dos capas (pacman + systemd user), cómo se conecta con los 4 forks en kaku-app y pasos exactos de instalación en Arch Linux / Omarchy.
tags: [kaku-herdr, herdr, arquitectura, arch, pacman, guia]
draft: false
toc: true
lang: en_US
---

Esta guía explica cómo está construida [**kaku-herdr**](https://github.com/kaku-app/kaku-herdr) —la suite de **Herdr App** para trabajar con agentes de IA en **Arch Linux + Niri**—, por qué cada pieza vive donde vive y cómo instalarla en tu PC desde [`[omarchy-personal]`](https://github.com/robert-flo/omarchy-personal-repo).

Al terminar vas a obtener:

1. **Una sola fuente de la verdad (SSoT)** instalada a nivel de sistema por `pacman`, completamente independiente de Chezmoi y sin tocar `.bashrc`, `.zshrc` ni `config.fish`.
2. **Actualizaciones controladas y reactivas:** tú decides cuándo subir versión; `pacman -Syu` actualiza el paquete y `systemd --user` sincroniza tu sesión automáticamente.
3. **Protección contra sobrescrituras:** tus atajos quedan blindados como symlink frente a `omarchy-refresh-herdr-app`, y el shim de `herdr-chats` convive sin colisiones con `/usr/bin/hc` de `herdr-core`.
4. **Experiencia completa por defecto:** mods pinneados (`herdr-inbox`, `herdr-mentions`, `herdr-chats`, `herdr-pilot`), atajos armonizados con Niri y [Plannotator](https://plannotator.ai/) con sus hooks y skills.

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - **Arquitectura e instalación de kaku-herdr en Arch Linux** *(estás aquí)*
> - [[Keybindings de kaku-herdr armonizados con Niri]]
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - [[Enviar comandos a agentes en Herdr App desde bots externos con hc]]
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]

---

## Requisitos

- **Arch Linux / Omarchy** con el repositorio [`[omarchy-personal]`](https://github.com/robert-flo/omarchy-personal-repo) activado (si aún no lo configuraste, sigue el paso 1 de [[Cómo instalar y usar kaku-board en tu PC]]).
- **`herdr-app`** instalado y abierto al menos una vez para que exista `~/.config/herdr-app`.
- **Node.js 22.5+** (requerido por el mod `herdr-pilot`, que usa `node:sqlite`).
- Opcionales recomendados en Linux/Wayland: `wl-clipboard`, `libnotify`, `curl` y `github-cli` (`gh`).

---

## 1. Cómo y por qué se conecta todo

Herdr App tiene dos características técnicas que definen toda la arquitectura:

1. **`pacman` instala en `/usr/*` y nunca toca tu `$HOME`**, pero Herdr App lee sus mods, layouts y atajos desde `~/.config/herdr-app/`, **modifica archivos en caliente** (`shared.json`, `layouts/herdr-inbox.json`) y **no carga íconos SVG propios de un mod a través de symlinks** (por eso `herdr-inbox` y `herdr-chats` deben copiarse como archivos reales).
2. **Los repositorios upstream cambian rápido y nacieron para macOS:** hacer `git pull` automático a diario contra `upstream/main` expone tu escritorio a roturas sorpresa (como un renombrado de layout a medianoche) y a atajos `cmd-*` que chocan con Niri.

La solución separa el sistema en **tres capas limpias** que se encadenan solas:

```text
CAPA 1 · Código y versiones pinneadas (GitHub org: kaku-app)
├── kaku-app/herdr-inbox     (ramas: upstream + personal) ──┐
├── kaku-app/herdr-mentions  (ramas: upstream + personal) ──┼─ SHAs exactos en mods.lock.json
├── kaku-app/herdr-chats     (ramas: upstream + personal) ──┤
├── kaku-app/herdr-pilot     (ramas: upstream + personal) ──┘
└── kaku-app/kaku-herdr      (aplicador, keys Niri-safe, shims, systemd --user, cli-backup)
        │
        ▼  tag vX.Y.Z
CAPA 2 · Distribución inmutable (Arch Linux / pacman)
└── robert-flo/kaku-herdr-arch (PKGBUILD arch=('any'), 5 tarballs verificados con sha256sums)
        │  sync horario + firma GPG + publicación en gh-pages
        ▼
    [omarchy-personal] ──► sudo pacman -Syu
        │  instala en /usr/*
        ▼
    /usr/bin/kaku-herdr-apply, /usr/bin/kaku-herdr-bot
    /usr/share/kaku-herdr/{version, mods.lock.json, config/, mods/kaku-leader/, shims/, src/}
    /usr/lib/systemd/user/kaku-herdr-{sync.service, bootstrap.{path,service}}
    /usr/share/libalpm/hooks/95-kaku-herdr-activate.hook
        │
        ▼  100% automático (PostTransaction ALPM + bootstrap al 1er arranque + --if-needed al login)
CAPA 3 · Sesión de usuario ($HOME)
├── ~/.config/herdr-app/
│   ├── layouts/herdr-inbox.json        (layout activo)
│   ├── mods/t3-*, chats                (copias reales vía rsync para SVGs)
│   ├── mods/kaku-leader, mentions, pilot (symlinks a /usr/share/kaku-herdr/)
│   └── keys.json ──► ~/.local/share/kaku-herdr/keys.json (symlink blindado)
└── ~/.local/bin/
    ├── hc ─────────► /usr/share/kaku-herdr/src/herdr-chats/bin/hc (shim sobre /usr/bin/hc)
    ├── pbcopy      (shim Wayland/X11: wl-copy / xclip / xsel)
    └── osascript   (shim mínimo: notify-send)
```

### Por qué cada pieza está diseñada así

- **Convención de 2 ramas en los 4 forks (`upstream` y `personal`):** `upstream` sigue intacta a `iurysza/*` (`main`), y `personal` (rama por defecto) suma nuestras adaptaciones a Linux y Niri. `kaku-herdr` pinnea commits exactos en [`mods.lock.json`](https://github.com/kaku-app/kaku-herdr/blob/main/mods.lock.json) para que nada cambie sin tu aprobación.
- **Disparo 100% automático y sin condición de carrera (hook ALPM `PostTransaction` + `systemd --user`):**
  1. **`95-kaku-herdr-activate.hook` (`PostTransaction`)**: se ejecuta cuando `pacman` ya terminó de desempaquetar el 100% de los archivos (nunca a mitad de una transacción). Enciende el bootstrap para usuarios nuevos y lanza `kaku-herdr-sync.service` sin bloquear `pacman`.
  2. **`kaku-herdr-bootstrap.path`**: vigila `~/.config/herdr-app/shared.json`. En una PC nueva, apenas abres Herdr App por primera vez (o al instante si ya la habías abierto), aplica todo automáticamente, crea `~/.local/share/kaku-herdr/state.json` y se detiene solo (cero bucles, cero comandos manuales).
  3. **`kaku-herdr-sync.service` (`--if-needed`)**: habilitado en `default.target.wants` para cubrir cualquier `pacman -Syu` corrido fuera de sesión; si la versión ya coincide con `state.json`, sale al instante sin hacer nada.
  Así tu repo de dotfiles (Chezmoi) únicamente declara `"kaku-herdr"` en su lista de paquetes y nunca necesita scripts ni bloques en shells.
- **Sin colisión con `herdr-core` ni con tus shells:** `herdr-core` es dueño de `/usr/bin/hc`. El shim de `herdr-chats` (que registra mensajes `hc send` y `hc put`) se enlaza en `~/.local/bin/hc` —carpeta que ya va antes de `/usr/bin` en `PATH`— y encuentra `log-hc.mjs` junto al archivo real vía `readlink`. Resultado: cero ediciones a `.bashrc`, `.zshrc` o `config.fish`.
- **Symlink blindado para `keys.json`:** el script upstream `omarchy-refresh-herdr-app` respeta cualquier `keys.json` gestionado por symlink (`Preserving symlink-managed Herdr keys`). Al mantener el archivo real en `~/.local/share/kaku-herdr/keys.json` y enlazar `~/.config/herdr-app/keys.json`, tus atajos sobreviven a migraciones de Omarchy.
- **Plannotator completo por defecto:** `kaku-herdr-apply` consulta si [Plannotator](https://plannotator.ai/) está instalado y al día; solo si falta o salió una nueva versión corre su instalador oficial (`--non-interactive`), conservando binario + skills (`~/.agents`) + hooks de Gemini, OpenCode y Pi sin inflar el paquete Arch `any` con un binario de ~260 MB.
- **Respaldo de Herdr CLI (`cli-backup/`):** la configuración previa de Herdr CLI/TUI extraída de dotfiles quedó resguardada en [`kaku-herdr/cli-backup/`](https://github.com/kaku-app/kaku-herdr/tree/main/cli-backup) para migrarse en una fase posterior sin frenar el flujo actual de Herdr App.

---

## 2. Instalar `kaku-herdr` en una PC con Arch Linux

### 2.1. Instalar el paquete desde `[omarchy-personal]`

```bash
sudo pacman -Syu kaku-herdr
```

**Eso es todo.** El hook ALPM `95-kaku-herdr-activate.hook` activa automáticamente los watchers en tu sesión de usuario:
- Si ya habías abierto **Herdr App**, `kaku-herdr-bootstrap` sincroniza mods, layout `herdr-inbox`, atajos Niri y Plannotator en pocos segundos.
- Si todavía no la abriste, queda armado y se aplica solo en cuanto abras **Herdr App** por primera vez (o al iniciar sesión tras reiniciar).

### 2.2. Ejecución manual (solo para diagnóstico u opciones especiales)

No necesitas correr `kaku-herdr-apply` a mano en el uso diario, pero siempre está disponible si quieres inspeccionar o forzar algo:

| Flag | Cuándo usarlo |
|---|---|
| `--check` | Solo verifica los 7 mods (`kaku-leader` incluido), `keys.json` y errores sin modificar nada. |
| `--skip-plannotator` | Sincroniza completamente offline sin consultar GitHub ni Plannotator. |
| `--force-plannotator` | Reinstala Plannotator aunque ya reporte la última versión. |
| `--no-switch-layout` | Aplica mods y atajos sin cambiar el layout activo en la ventana. |

> **Cómo comprobar que funcionó**
>
> Tras instalar `kaku-herdr` y abrir Herdr App (espera ~5 segundos a que termine la sincronización automática), ejecuta:
>
> ```bash
> pacman -Q kaku-herdr
> kaku-herdr-apply --check
> jq -r '.layout' ~/.config/herdr-app/shared.json
> ls -l ~/.config/herdr-app/keys.json ~/.local/bin/hc
> ```
>
> Señales esperadas:
> - `kaku-herdr 0.4.0-1` (o superior) instalado por `pacman`.
> - `Verificación ok` con los **7 mods** en verde (`kaku-leader`, `mentions`, `chats`, `pilot`, `t3-tabs`, `t3-inbox`, `t3-chrome`).
> - Layout activo: `herdr-inbox`.
> - `keys.json` enlazado a `~/.local/share/kaku-herdr/keys.json` y `hc` enlazado a `/usr/share/kaku-herdr/src/herdr-chats/bin/hc`.

---

## 3. Actualizaciones, respaldos y recuperación

- **Actualizar en el día a día:** basta con `sudo pacman -Syu`. Al terminar la transacción, el hook ALPM `95-kaku-herdr-activate.hook` (`PostTransaction`) lanza `kaku-herdr-sync.service` en tu sesión activa (y `--if-needed` cubre también actualizaciones fuera de sesión), aplicando los cambios sin condición de carrera.
- **Idempotencia y respaldos:** antes de modificar `keys.json`, un layout o un shim, `kaku-herdr-apply` guarda una copia en `~/.local/share/kaku-herdr/backups/<fecha>/` (conserva los últimos 10). Repetir `kaku-herdr-apply` sin cambios no crea respaldos nuevos.
- **Estado de la última sincronización:** consulta `~/.local/share/kaku-herdr/state.json` para ver la versión aplicada, los SHAs exactos de los 4 mods y si hubo algún fallo.
- **Botón de pánico de Herdr App:** si un cambio manual en un layout o en `keys.json` deja la interfaz inutilizable, pulsa `Ctrl+Alt+Shift+Escape`. Herdr App aparta el layout y `keys.json` (`*.reset-<hora>`) y vuelve al layout `main` por defecto; luego `kaku-herdr-apply` restaura todo limpio.

---

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - **Arquitectura e instalación de kaku-herdr en Arch Linux** *(estás aquí)*
> - [[Keybindings de kaku-herdr armonizados con Niri]]
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - [[Enviar comandos a agentes en Herdr App desde bots externos con hc]]
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]
