---
date: 2026-12-12
summary: Manual técnico paso a paso para agentes de IA que adapten las ramas personal de los 4 forks de kaku-herdr (herdr-pilot, herdr-mentions, herdr-inbox, herdr-chats) a Linux nativo y Niri, más el flujo exacto de empaquetado y release.
tags: [kaku-herdr, agentes, linux, niri, forks, arch, mantenimiento]
draft: false
toc: true
lang: en_US
---

Esta nota es el **punto de entrada técnico para cualquier agente de IA** (o desarrollador) que tome una tarea para portar a Linux nativo las ramas `personal` de nuestros 4 forks de Herdr App dentro de la organización [`kaku-app`](https://github.com/kaku-app) y publicar una nueva versión de [**kaku-herdr**](https://github.com/kaku-app/kaku-herdr).

Al seguir esta guía vas a saber:

1. La convención exacta de ramas y dónde debe vivir cada tipo de cambio (para no generar conflictos de rebase).
2. El **inventario verificado archivo por archivo y línea por línea** de todas las llamadas exclusivas de macOS que faltan por portar, ordenado de menor a mayor riesgo.
3. Qué comandos de verificación obligatoria correr antes de abrir PR o cortar release.
4. El flujo completo de publicación (`fork` → `kaku-herdr` → `kaku-herdr-arch` → `[omarchy-personal]`) y cuándo retirar los shims temporales `pbcopy`/`osascript`.

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - [[Keybindings de kaku-herdr armonizados con Niri]]
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - [[Enviar comandos a agentes en Herdr App desde bots externos con hc]]
> - **Cómo adaptar los forks de kaku-herdr a Linux y Niri** *(estás aquí)*

---

## 1. Reglas de oro antes de tocar código

### 1.1. Convención de 2 ramas en los 4 forks
Todos los forks bajo `kaku-app` (`herdr-inbox`, `herdr-mentions`, `herdr-chats`, `herdr-pilot`) mantienen **estrictamente 2 ramas**:

- **`upstream`**: espejo fiel de `iurysza/<repo>` (`main`). **Nunca commitees parches propios en `upstream`.**
- **`personal`** *(rama por defecto)*: `upstream` + nuestros parches Linux/Niri/Kaku.

Al sincronizar cambios nuevos de `iurysza`:

```bash
git fetch upstream
git checkout upstream && git merge --ff-only upstream/main && git push origin upstream
git checkout personal && git rebase upstream
```

Mantén cada adaptación como un commit pequeño y temático (`feat(linux): ...`, `fix(linux): ...`) para que los rebases futuros contra `upstream` sean indoloros.

### 1.2. Dónde vive cada cambio (no mezcles capas)

| Tipo de cambio | Repositorio correcto | Por qué |
|---|---|---|
| Atajos Linux/Niri (`Ctrl+Alt+*`, `Ctrl+Shift+B`) o overrides de `settings.json` | `kaku-app/kaku-herdr` (`config/keys.personal.json`, `config/settings.json`) | Se aplica después de `herdr-inbox/scripts/update.sh`; evita conflictos en `herdr-inbox/keys.json` al hacer rebase. |
| Reemplazar `open`, `pbcopy`, `osascript`, `sips` por herramientas nativas Linux | Rama `personal` del fork correspondiente (`kaku-app/herdr-*`) | Vive junto al código del mod y sus tests `check*.cjs`. |
| Empaquetado Arch, `sha256sums` y contrato de archivos del `.pkg.tar.zst` | `robert-flo/kaku-herdr-arch` (`PKGBUILD`, `.SRCINFO`) | `omarchy-personal-repo` sincroniza este `PKGBUILD` automáticamente hacia `[omarchy-personal]`. |
| Respaldo pendiente de Herdr CLI | `kaku-app/kaku-herdr` (`cli-backup/`) | Mantener intacto hasta diseñar el módulo opcional `--with-cli`. |

### 1.3. Guardrails de Niri y Wayland
- Nunca asignes atajos Linux en `Mod`/`Super` (`cmd-*`): Niri los intercepta.
- Nunca uses `Ctrl+Alt+Delete` (recarga Niri/Clavis) ni `Ctrl+<letra>` plano en contexto de terminal.
- En Linux, prefiere detección explícita de plataforma (`process.platform === "linux"` en Node/MJS o `window()?.platform === "linux"` en mods GPUI) con fallbacks limpios (`xdg-open`, `wl-copy`/`xclip`, `notify-send`, `magick`, `mpv`), **sin romper macOS** para no divergir innecesariamente de los tests upstream.

---

## 2. Inventario verificado de deuda macOS (orden de ataque recomendado)

Basado en el árbol real empaquetado en `kaku-herdr v0.2.0` (`/usr/share/kaku-herdr/src/`):

### Prioridad 1 — `kaku-app/herdr-pilot` *(20 archivos · riesgo bajo · impacto alto)*

**Objetivo:** eliminar las llamadas a `osascript`, `pbcopy` y `open` en Pilot.

| Archivo | Líneas | Llamada macOS actual | Reemplazo Linux nativo recomendado |
|---|---|---|---|
| `mod/pilot/plannotator-bridge.mjs` | `41` | `execFileSync("osascript", ["-e", 'display notification ...'])` | En `process.platform === "linux"`: `execFileSync("notify-send", ["--app-name=Herdr", title, body])` (ignorar si no está instalado). |
| `mod/pilot/plannotator-bridge.mjs` | `199–200` | `spawnSync("pbcopy", [], { input: text })` | Helper `copyClipboard(text)`: en Linux probar `wl-copy`, luego `xclip -selection clipboard`, luego `xsel --clipboard --input`. |
| `mod/pilot/plannotator-bridge.mjs` | `244–253` | `open -Ra <app>`, `open -a <app> --`, `open --` | En Linux detectar editores vía `which` (`zed`, `code`, `cursor`, `nvim`, `hx`) y fallback a `["xdg-open"]`. |
| `mod/pilot/main.js` | `2051` | `exec("open", [SKILL_STATS_DOCS_URL])` | Helper `openExternal(url)`: `macos` → `open`, `linux` → `xdg-open`. |

**Verificación obligatoria en `herdr-pilot`:**

```bash
node mod/pilot/check-pilot.cjs
herdr-app check ./mod/pilot
```

---

### Prioridad 2 — `kaku-app/herdr-mentions` *(38 archivos · riesgo medio · desbloquea URLs, imágenes y audio)*

**Objetivo:** hacer que abrir URLs/archivos, generar thumbnails y reproducir audio funcionen nativamente en Arch Linux.

| Archivo | Líneas | Llamada macOS actual | Reemplazo Linux nativo recomendado |
|---|---|---|---|
| `mod/mentions/main.js` | `2112, 2136, 2775, 2776` | `exec("open", [...])` | Helper `opener()`: `window()?.platform === "macos" ? "open" : "xdg-open"`. |
| `mod/mentions/main.js` | `1175, 1179, 1190` | `sips -g pixelWidth -g pixelHeight`, `sips -s format png` | En Linux usar ImageMagick 7: `magick identify -format "%w %h"` y `magick <src> ... <dest>` (con fallback a `convert` si hace falta). |
| `mod/mentions/browserd.mjs` | `185` | `run("sips", ["--resampleWidth", W, "-c", H, W, "--cropOffset", "1", "0", png, "--out", out])` | En Linux: `run("magick", [png, "-resize", `${W}x`, "-gravity", "North", "-crop", `${W}x${H}+0+0`, "+repage", out])`. |
| `mod/mentions/audiod.mjs` | `346` | `spawn("osascript", ["-l", "JavaScript", "-e", JXA_PLAYER])` | En Linux: reproductor ligero vía `mpv --no-video --really-quiet` (o `ffplay -nodisp -autoexit` / `pw-play` para WAV/FLAC). |

**Verificación obligatoria en `herdr-mentions`:**

```bash
for t in mod/mentions/check*.cjs; do node "$t"; done
herdr-app check ./mod/mentions
```

---

### Prioridad 3 — `kaku-app/herdr-inbox` *(484 archivos · riesgo alto de rebase · cambios quirúrgicos)*

**Objetivo:** habilitar *Open in*, *Reveal in file manager* y apertura de hilos de Plannotator tocando el mínimo de archivos posible.

> **Cuidado con archivos espejados en `herdr-inbox`:** `shared/open-in.js`, `shared/menus.js` y `shared/plannotator.js` se replican dentro de `mods/t3-actions/`, `mods/t3-files/`, `mods/t3-agents/` y `mods/t3-inbox/`. Antes de editar, revisa los scripts del repo para confirmar si existe un generador que sincroniza `shared/` → `mods/` o si deben actualizarse en conjunto con sus tests `shared/check-*.cjs`.

| Archivo(s) | Líneas | Llamada macOS actual | Reemplazo Linux nativo recomendado |
|---|---|---|---|
| `shared/open-in.js` (y espejos en `t3-actions`, `t3-files`) | `20, 35, 39` | `open -Ra <name>`, `open -a <name> -- <path>`, `open -- <path>` | En Linux: mapear `Finder` → gestor de archivos (`xdg-open`), detectar editores con `command -v` (`zed`, `code`, `cursor`, `nautilus`, `dolphin`) y lanzar con `argv` literal (nunca shell). |
| `shared/menus.js` (y espejo en `t3-files/menus.js`) | `137` | `exec("open", ["-R", "--", path])` | En Linux: `dbus-send --session --dest=org.freedesktop.FileManager1 --type=method_call /org/freedesktop/FileManager1 org.freedesktop.FileManager1.ShowItems array:string:"file://<path>" string:""` con fallback a `xdg-open <dirname>`. |
| `shared/plannotator.js` (y espejos en `t3-agents`, `t3-inbox`) | `325` | `["open", [url]]` | En Linux: `["xdg-open", [url]]`. |
| `extras/mods/asciicn-wallpaper/source.js` | `25` | Usa `convert` en Linux | Verificar compatibilidad con ImageMagick 7 (`magick` además de `convert`). |

**Verificación obligatoria en `herdr-inbox`:**

```bash
for t in shared/check*.cjs; do node "$t"; done
for m in mods/t3-*; do herdr-app check "$m"; done
```

---

### Prioridad 4 — `kaku-app/herdr-chats` *(20 archivos · ya compatible con Linux)*

`herdr-chats` ya funciona nativamente en Linux con el shim `~/.local/bin/hc`. Solo verifica al sincronizar `upstream` que no introduzcan llamadas nuevas a `pbcopy` o `open`, y que `bin/hc` siga resolviendo `log-hc.mjs` a través de symlinks (`readlink`).

---

## 3. Flujo paso a paso para publicar una adaptación (end-to-end)

Cada vez que completes una o más prioridades en las ramas `personal`:

### Paso 1 · Commitear y pushear en el fork
```bash
git -C /ruta/a/herdr-<mod> checkout personal
# ... aplicar cambios y correr tests del mod ...
git -C /ruta/a/herdr-<mod> commit -m "feat(linux): <descripción concisa>"
git -C /ruta/a/herdr-<mod> push origin personal
git -C /ruta/a/herdr-<mod> rev-parse HEAD   # copiar el SHA completo de 40 caracteres
```

### Paso 2 · Actualizar `kaku-app/kaku-herdr` y cortar tag
1. Actualiza el `rev` en `mods.lock.json` y sube `VERSION` (p. ej. `0.3.0`).
2. Descarga los commits pinneados y corre toda la suite:
   ```bash
   make fetch-mods
   make check
   ```
3. Haz commit, tag y release en GitHub:
   ```bash
   git add VERSION mods.lock.json
   git commit -m "chore(mods): pinnear herdr-<mod> con soporte Linux nativo (v0.3.0)"
   git tag -a v0.3.0 -m "kaku-herdr v0.3.0"
   git push origin main --tags
   gh release create v0.3.0 --repo kaku-app/kaku-herdr --generate-notes
   ```

### Paso 3 · Actualizar `robert-flo/kaku-herdr-arch` y validar el paquete
1. Sube `pkgver` y la variable `_<mod>_rev` en `PKGBUILD`.
2. Regenera checksums, `.SRCINFO`, compila y valida el contrato del paquete (sin colisión `/usr/bin/hc`, permisos world-readable `0755`/`0644`, sin `/home`):
   ```bash
   updpkgsums
   makepkg --printsrcinfo > .SRCINFO
   makepkg --cleanbuild --force --noconfirm
   shellcheck tests/test-contrato-empaquetado.sh
   bash tests/test-contrato-empaquetado.sh
   ```
3. Haz commit y `git push origin main`.

### Paso 4 · Publicar en `[omarchy-personal]` y verificar en vivo
1. Dispara el sync automático (o espera al cron horario):
   ```bash
   gh workflow run sync-arch-pkgbuilds.yml --repo robert-flo/omarchy-personal-repo --ref main
   ```
2. Confirma que `Sync -arch PKGBUILDs`, `Release` y `pages build and deployment` cierren en verde:
   ```bash
   gh run list --repo robert-flo/omarchy-personal-repo --limit 5
   ```
3. En tu PC, actualiza y comprueba que `kaku-herdr-sync.path` sincronizó todo sin errores:
   ```bash
   sudo pacman -Syu
   kaku-herdr-apply --check
   ```

> **Cómo comprobar que funcionó**
>
> - `make check` en `kaku-herdr` pasa con `0 fallos` y `0 warnings` de `shellcheck`.
> - `bash tests/test-contrato-empaquetado.sh` en `kaku-herdr-arch` pasa todos los checks.
> - `kaku-herdr-apply --check` reporta los 6 mods `ok`, sin `keys.error` ni `layout.error`, y la funcionalidad portada (por ejemplo, abrir URL desde Mentions o notificación desde Pilot) funciona en Niri sin depender del shim.

---

## 4. Hitos posteriores cuando terminen las prioridades 1–3

1. **Retirar los shims temporales `pbcopy` y `osascript`:** cuando `herdr-pilot` y `herdr-mentions` llamen directamente a `wl-copy` y `notify-send` en Linux, elimina `install_linux_shims` de `kaku-herdr-apply` y limpia los shims marcados `# managed-by: kaku-herdr` en `~/.local/bin/` para que ninguna herramienta externa confunda Linux con macOS.
2. **Migrar Herdr CLI desde `cli-backup/`:** convertir el respaldo en [`kaku-herdr/cli-backup/`](https://github.com/kaku-app/kaku-herdr/tree/main/cli-backup) en un módulo opcional (`--with-cli`), instalando `herdr-move-workspace` en `/usr/bin/`, `herdr.service` en `/usr/lib/systemd/user/` y armonizando `config.toml` con el mismo estándar sin colisiones con Niri.

---

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - [[Keybindings de kaku-herdr armonizados con Niri]]
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - [[Enviar comandos a agentes en Herdr App desde bots externos con hc]]
> - **Cómo adaptar los forks de kaku-herdr a Linux y Niri** *(estás aquí)*
