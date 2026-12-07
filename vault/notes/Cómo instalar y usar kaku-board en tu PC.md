---
date: 2026-12-07
summary: Guía paso a paso en Arch Linux / Omarchy para instalar kaku-board desde el repositorio personal, compartir una sola base entre varios usuarios, conectar agentes de IA por MCP, actualizar y respaldar entre PCs.
tags: [kaku-board, guia, arch, multiusuario]
draft: false
toc: true
lang: en_US
---

Esta guía explica paso a paso cómo dejar funcionando [**kaku-board**](https://github.com/kaku-app/kaku-board) en una PC con **Arch Linux / Omarchy** exactamente con el mismo flujo multiusuario que uso a diario:

1. Instalar la aplicación en todo el sistema desde mi repositorio personal de paquetes.
2. Compartir **un solo archivo de base de datos** (`.sqlite`) entre todos los usuarios de la misma PC, con recarga en vivo.
3. Conectar un agente de IA por **MCP** para que lea y actualice el tablero solo.
4. Mantener la aplicación actualizada en un comando.
5. Respaldar o llevar el tablero a otra PC sin riesgo de corromper los datos.

No hace falta compilar código ni saber programar: cada paso explica qué hace antes de los comandos para copiar y pegar, y cierra con una comprobación rápida.

---

## 1. Activar el repositorio personal e instalar `kaku-board`

En Arch Linux, `pacman` instala programas desde «tiendas» llamadas repositorios. Para que tu PC pueda instalar `kaku-board` —y recibir actualizaciones automáticas igual que cualquier otro programa del sistema— primero hay que registrar mi repositorio personal [`[omarchy-personal]`](https://github.com/robert-flo/omarchy-personal-repo) y confiar en su firma criptográfica (una especie de sello de autenticidad que garantiza que el paquete no fue alterado).

### 1.1. Importar y firmar la llave del repositorio (solo una vez)

```bash
curl -fsSL https://robert-flo.github.io/omarchy-personal-repo/keys/omarchy-personal-repo.pub.asc \
  -o /tmp/omarchy-personal-repo.pub.asc
sudo pacman-key --add /tmp/omarchy-personal-repo.pub.asc
sudo pacman-key --lsign-key 14EDEAC8B295BB30CA6249A9E954119B629B58F6
rm -f /tmp/omarchy-personal-repo.pub.asc
```

### 1.2. Agregar `[omarchy-personal]` a `/etc/pacman.conf`

Abrí `/etc/pacman.conf` con tu editor (por ejemplo `sudo nano /etc/pacman.conf`) y agregá este bloque **antes** de `[omarchy]` o `[core]`:

```ini
[omarchy-personal]
Server = https://robert-flo.github.io/omarchy-personal-repo/stable/$arch
Server = https://github.com/robert-flo/omarchy-personal-repo/releases/download/pkg-stable
```

### 1.3. Instalar `kaku-board`

```bash
sudo pacman -Syu kaku-board
```

Esto instala el programa en `/usr/bin/kaku-board`, su lanzador de aplicaciones y sus íconos para **todos los usuarios** de la máquina.

> **Cómo comprobar que funcionó:**
> Corré `which kaku-board` y `pacman -Q kaku-board`. Debe responder `/usr/bin/kaku-board` y la versión instalada (por ejemplo `kaku-board 0.1.0-1`), y la app **KakuBoard** con el ícono del dragón ya debe aparecer en tu menú de aplicaciones.

---

## 2. Compartir una sola base `.sqlite` entre varios usuarios

Por defecto, `kaku-board` guarda tu tablero dentro de tu carpeta personal (`~/.local/share/OpenBoard/OpenBoard.sqlite`). Como las carpetas personales son privadas, si otra cuenta de la misma PC abre la aplicación, vería un tablero vacío distinto.

### Cómo funciona por debajo (en palabras simples)

Todo el tablero vive en un solo archivo SQLite (`OpenBoard.sqlite`) en modo **WAL** (*Write-Ahead Logging*). Imaginalo como un cuaderno principal acompañado de una libreta temporal de apuntes rápidos (`-wal` y `-shm`) al lado: cuando la aplicación o un agente escribe una tarea, la anota al instante en esa libreta y la ventana abierta recarga el cambio en menos de un segundo.

Para que **dos o más usuarios** de la misma PC puedan leer y escribir sobre ese mismo cuaderno sin chocarse por permisos, necesitamos dos cosas:

1. **Una carpeta compartida fuera de `$HOME`** (`/z/kaku-board/`) donde todos los usuarios del grupo `wheel` hereden permiso de escritura automáticamente (incluso para los archivos temporales `-wal` y `-shm` que SQLite crea al vuelo).
2. **Una variable de entorno global (`OPENBOARD_STORE`)** que le diga a la app gráfica, a la terminal y a los agentes dónde vive el archivo compartido.

> **Importante:** nunca guardes el archivo `OpenBoard.sqlite` vivo dentro de una carpeta sincronizada automáticamente con la nube (Google Drive, Dropbox, rclone, etc.). Si la nube sincroniza a mitad de una escritura, puede corromper el archivo `-wal`.

### 2.1. Crear la carpeta compartida con permisos de grupo y ACL

```bash
sudo mkdir -p /z/kaku-board
sudo chgrp wheel /z/kaku-board
sudo chmod 2770 /z/kaku-board
sudo setfacl -m g:wheel:rwx /z/kaku-board
sudo setfacl -d -m g:wheel:rwx /z/kaku-board
```

*(Asegurate de que las cuentas que van a compartir el tablero pertenezcan al grupo `wheel`: podés verificarlo con `groups`.)*

Si ya venías usando `kaku-board` en una cuenta y querés migrar tus tareas existentes sin perder nada, hacé un respaldo seguro en caliente en vez de usar `cp`:

```bash
sqlite3 ~/.local/share/OpenBoard/OpenBoard.sqlite ".backup '/z/kaku-board/OpenBoard.sqlite'"
sudo chgrp wheel /z/kaku-board/OpenBoard.sqlite
sudo chmod 660 /z/kaku-board/OpenBoard.sqlite
sudo setfacl -m g:wheel:rw /z/kaku-board/OpenBoard.sqlite
```

### 2.2. Apuntar toda la PC a `/z/kaku-board/OpenBoard.sqlite`

Creá un archivo de entorno a nivel de sistema para que **todas** las sesiones gráficas (al iniciar sesión) sepan dónde está el tablero:

```bash
sudo mkdir -p /etc/environment.d
printf 'OPENBOARD_STORE=/z/kaku-board/OpenBoard.sqlite\n' | sudo tee /etc/environment.d/90-kaku-board.conf >/dev/null
```

Y para que las terminales nuevas lo tomen de inmediato (sin esperar al próximo reinicio de sesión), agregá esta línea a tu shell:

- **Bash (`~/.bashrc`) o Zsh (`~/.zshenv`):**
  ```bash
  export OPENBOARD_STORE=/z/kaku-board/OpenBoard.sqlite
  ```
- **Fish (`~/.config/fish/conf.d/kaku-board.fish`):**
  ```fish
  set -gx OPENBOARD_STORE /z/kaku-board/OpenBoard.sqlite
  ```

> **Cómo comprobar que funcionó:**
> Cerrá sesión y volvé a entrar (o abrí una terminal nueva). Corré `echo "$OPENBOARD_STORE"` y `kaku-board projects`: debe imprimir `/z/kaku-board/OpenBoard.sqlite` y listar tus proyectos en JSON. Si probás lo mismo desde un segundo usuario del grupo `wheel`, ambos verán exactamente los mismos proyectos y cualquier cambio hecho por uno aparecerá en la ventana del otro en menos de un segundo.

---

## 3. Conectar tus agentes de IA por MCP

**MCP** (*Model Context Protocol*) es el enchufe estándar que permite que un agente de IA lea, cree y mueva tareas en tu tablero sin que vos tengas que arrastrarlas manualmente. Como `kaku-board` trae el servidor MCP integrado dentro del mismo binario, solo hay que registrarlo apuntando al comando del sistema y pasando explícitamente `OPENBOARD_STORE` (así funciona incluso si un subproceso no hereda la configuración de la sesión).

### En Antigravity CLI (`agy`)

Editá `~/.gemini/config/mcp_config.json` en cada cuenta que use `agy` y asegurá la entrada `openboard` dentro de `mcpServers` (sin borrar otros servidores que ya tengas):

```json
{
  "mcpServers": {
    "openboard": {
      "command": "kaku-board",
      "args": ["mcp"],
      "env": {
        "OPENBOARD_STORE": "/z/kaku-board/OpenBoard.sqlite"
      },
      "disabled": false
    }
  }
}
```

### En Claude Code

```bash
claude mcp add -e OPENBOARD_STORE=/z/kaku-board/OpenBoard.sqlite openboard -- kaku-board mcp
```

*(Nota: si en tu máquina también usás mis dotfiles públicos [`rf-dotfiles`](https://github.com/robert-flo/rf-dotfiles) con `chezmoi`, tanto `/etc/environment.d/90-kaku-board.conf`, los shells y la actualización no destructiva de `mcp_config.json` se aplican automáticamente.)*

> **Cómo comprobar que funcionó:**
> Corré `agy mcp list` — debe mostrar `openboard | stdio | enabled | kaku-board mcp`. Al abrir una conversación nueva con el agente y pedirle «listá los proyectos de mi tablero», debe responder con tus datos reales.

---

## 4. Cómo se actualiza `kaku-board`

No necesitás volver a descargar instaladores ni compilar nada manualmente. Cuando se publica una nueva versión estable en [`kaku-app/kaku-board`](https://github.com/kaku-app/kaku-board), el paquete [`kaku-board-arch`](https://github.com/robert-flo/kaku-board-arch) la detecta, compila el binario, firma el índice y lo sube al canal `stable` de `[omarchy-personal]`.

En tu PC, actualizar `kaku-board` es exactamente igual que actualizar el resto del sistema:

```bash
sudo pacman -Syu
```

O si querés actualizar únicamente el paquete del tablero:

```bash
sudo pacman -Sy kaku-board
```

Si tenías la ventana de KakuBoard abierta, cerrala y volvela a abrir para empezar a usar la versión nueva.

> **Cómo comprobar que funcionó:**
> Corré `pacman -Q kaku-board` y verificá que el número de versión haya subido. Tus tareas en `/z/kaku-board/OpenBoard.sqlite` quedan intactas porque los datos viven separados del programa.

---

## 5. Respaldar y llevar tu tablero a otra PC

Como la base viva no está en la nube para proteger el WAL, tenés dos formas simples y seguras de respaldarla o moverla a otra máquina:

### Opción A — Respaldo rápido en un disco externo (en caliente)

Nunca uses `cp` directamente sobre un `.sqlite` activo. Usá el comando `.backup` de SQLite, que toma una foto completa e íntegra incluso mientras tenés la app y los agentes abiertos:

```bash
sqlite3 /z/kaku-board/OpenBoard.sqlite ".backup '/run/media/TU_USUARIO/TU_DISCO/OpenBoard.sqlite'"
```

Para restaurarlo en otra PC (con `kaku-board` y sus agentes MCP cerrados), copiá ese archivo a `/z/kaku-board/OpenBoard.sqlite` y aplicá los permisos del Paso 2.1.

### Opción B — Sincronizar por turnos con un repositorio privado en GitHub

En vez de versionar el binario `.sqlite` en Git, guardás un **volcado en texto SQL** (`board.sql`) en un repositorio privado tuyo. Así Git guarda diffs legibles tarea por tarea sin arriesgar el WAL:

- **Al terminar en la PC 1 (subir):**
  ```bash
  sqlite3 /z/kaku-board/OpenBoard.sqlite .dump > /ruta/a/tu-repo-privado/board.sql
  git -C /ruta/a/tu-repo-privado add board.sql
  git -C /ruta/a/tu-repo-privado commit -m "sync $(hostname) $(date '+%F %H:%M')"
  git -C /ruta/a/tu-repo-privado push
  ```
- **Al empezar en la PC 2 (bajar, con KakuBoard y agentes MCP cerrados):**
  ```bash
  git -C /ruta/a/tu-repo-privado pull --ff-only
  rm -f /z/kaku-board/OpenBoard.sqlite*
  sqlite3 /z/kaku-board/OpenBoard.sqlite < /ruta/a/tu-repo-privado/board.sql
  sqlite3 /z/kaku-board/OpenBoard.sqlite "PRAGMA journal_mode=WAL;"
  sudo chgrp -R wheel /z/kaku-board && sudo chmod 2770 /z/kaku-board && sudo chmod 660 /z/kaku-board/OpenBoard.sqlite
  ```

*(Además, `kaku-board` guarda automáticamente una copia diaria en JSON dentro de `/z/kaku-board/Backups/` como red de seguridad adicional.)*

> **Cómo comprobar que funcionó:**
> Corré `sqlite3 /z/kaku-board/OpenBoard.sqlite "PRAGMA integrity_check;"` — debe responder **`ok`**, y `kaku-board projects` debe mostrar todos tus proyectos intactos.
