---
date: 2026-12-12
summary: "Cómo enviar órdenes a agentes vivos en Herdr App desde bots externos (Grok Bot, Telegram, webhooks, SSH o cron) con kaku-herdr-bot y hc, registrando ambos lados del hilo en Herdr Chats."
tags: [kaku-herdr, herdr-chats, hc, grokbot, bots, automatizacion, guia]
draft: false
toc: true
lang: en_US
---

Esta guía explica cómo enviar comandos y tareas a tus agentes vivos dentro de **Herdr App** desde procesos externos —**Grok Bot**, un bot de **Telegram**, un **webhook HTTP**, **SSH** desde el celular o un **timer de systemd/cron**— usando el helper **`kaku-herdr-bot`** (incluido desde `kaku-herdr` `v0.4.0`) y **`hc` (`herdr-core`)**, de modo que toda la conversación quede trazada en vivo dentro del panel **Chats** y cuente en los badges de **Herdr Inbox**.

Al terminar sabrás:

1. Cómo se conectan `kaku-herdr-bot`, el shim de `hc` (`herdr-chats`) y `log-grokbot.mjs`.
2. Cómo enviar órdenes entrantes (`send`) y registrar respuestas salientes (`reply`) correlacionadas por `task_id`.
3. Cómo conectar distintos canales externos (Grok Bot, Telegram/webhook, SSH remoto y timers) sin depender de `~/.local/bin` en `PATH`.
4. Qué medidas de seguridad aplicar (`--if idle`, aislamiento de secretos y verificación en vivo).

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - [[Keybindings de kaku-herdr armonizados con Niri]]
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - **Enviar comandos a agentes en Herdr App desde bots externos con hc** *(estás aquí)*
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]

---

## 1. Cómo funciona el puente `bot externo ↔ hc ↔ Herdr Chats`

**Herdr App** no expone un servidor público ni un cliente de Telegram/Grok por sí solo: **separa el canal de transporte** (tu bot, webhook o SSH) **de la entrega al terminal y la trazabilidad**.

```text
Canal externo (Grok Bot / Telegram / webhook / SSH / cron)
        │
        ▼  kaku-herdr-bot send <terminal> "<orden>" --bot grokbot --task t42
/usr/share/kaku-herdr/src/herdr-chats/bin/hc  (shim transparente)
        ├──► /usr/bin/hc send <t> "[grokbot task t42] <orden>"  ──► Agente vivo en Herdr App
        └──► bin/log-hc.mjs  ──► ~/.local/state/herdr-chats/threads/<bot>--<t>@<pid>.jsonl
                                         │
Agente / bridge responde hacia afuera    │  watchFolder() en tiempo real
        │                                ▼
        ▼  kaku-herdr-bot reply --bridge <t> --task t42 --status done "<resumen>"
bin/log-grokbot.mjs out  ──► mismo hilo JSONL ──► Panel Chats + badge en Herdr Inbox
```

![Hilo bidireccional de Grok Bot y Antigravity dentro de Agent Chat en Herdr App](/attachments/picture/kaku-herdr-grokbot-thread.png)

### Por qué usar `kaku-herdr-bot` en lugar de llamar `hc` a pelo

- **Funciona desde `systemd`, `cron`, SSH no interactivo y webhooks:** invoca directamente `/usr/share/kaku-herdr/src/herdr-chats/bin/hc` con `HERDR_CHATS_REAL_HC=/usr/bin/hc`, sin depender de que `~/.local/bin` esté en el `PATH` del servicio.
- **Limpia `HC_TERMINAL_ID` en `send`:** incluso si haces pruebas desde dentro de un terminal de Herdr App, `log-hc.mjs` clasifica el envío correctamente como bot externo (en vez de confundirlo con una charla entre dos agentes).
- **Auto-enrutado por `task_id` en `reply`:** si el mensaje entrante vino de `HAL`, `Seek Deep` o cualquier `--bot <nombre>`, al llamar `kaku-herdr-bot reply --bridge <t> --task <id> "..."` sin `--bot`, `log-grokbot.mjs` busca automáticamente qué bot abrió ese `task_id` y deposita la respuesta en su mismo hilo (por defecto usa **Grok Bot**).
- **Privacidad por diseño:** solo se guardan cuerpos de texto (truncados a 4000 caracteres); nunca se persisten URLs de webhook, tokens ni encabezados HTTP, y el logger nunca cambia el código de salida real de `hc`.

---

## 2. Referencia de `kaku-herdr-bot`

Instalado en `/usr/bin/kaku-herdr-bot` como parte del paquete `kaku-herdr` (`>= 0.4.0-1`).

### 2.1. Descubrir terminales destino (`targets`)

```bash
kaku-herdr-bot targets          # tabla legible (equivalente a hc ls --table)
kaku-herdr-bot targets --json   # JSON para scripts y bots
```

Anota la dirección del agente objetivo (por ejemplo `t11`) o un nombre asignado con `hc label`.

### 2.2. Enviar una orden al agente (`send`)

```bash
# Orden básica (bot por defecto: grokbot, task_id automático t-HHMMSS)
kaku-herdr-bot send t11 "Revisa los tests del repo"

# Especificando bot, task_id y esperando solo si el agente está idle
kaku-herdr-bot send t11 "Ejecuta make check y reporta fallos" \
  --bot grokbot \
  --task t42 \
  --if idle \
  --json
```

Opciones principales de `send`:

| Flag | Efecto |
|---|---|
| `--bot <nombre>` | Identidad del bot: `grokbot` (ícono nativo), `HAL`, `Seek Deep`, `telegram`, `cron`, etc. |
| `--task <id>` | ID de correlación (`[t42]`) usado para emparejar la respuesta en `reply`. |
| `--kind <task\|note>` | Etiqueta estructurada `[<bot> task <id>]` (defecto) o `[<bot> note <id>]`. |
| `--wait` | Bloquea hasta que el agente termine el turno (`hc send --wait`). |
| `--timeout <seg>` | Límite de espera para `--wait` (defecto de `herdr-core`: 180 s). |
| `--if <idle\|working>` | Solo inyecta el texto si el agente está en ese estado (recomendado `--if idle`). |
| `--force` | Inyecta incluso si el agente está bloqueado esperando confirmación. |
| `--json` | Devuelve `{ok, direction, bot, kind, task_id, target, text}` en stdout. |

### 2.3. Registrar la respuesta saliente (`reply`)

Cuando tu puente o agente termina la tarea y responde hacia el bot externo, registra ese lado en el mismo hilo:

```bash
# Auto-enruta al bot que envió --task t42 (o Grok Bot si no se especifica)
kaku-herdr-bot reply \
  --bridge t11 \
  --task t42 \
  --status done \
  --agent agy \
  "35/35 pruebas en verde y 0 avisos de shellcheck."

# También acepta payloads JSON crudos compatibles con grokbot-send:
kaku-herdr-bot reply --bridge t11 \
  --json-payload '{"task_id":"t42","status":"done","agent":"lead","summary":"All green"}'
```

### 2.4. Registrar entrada sin `hc send` (`log-in`) e inspeccionar hilos (`threads`)

```bash
# Para bridges que inyectan texto por otro canal y solo quieren registrar el hilo
kaku-herdr-bot log-in t11 "Nota recibida por webhook" --bot telegram --task tg-9

# Ver todos los hilos registrados en ~/.local/state/herdr-chats/index.json
kaku-herdr-bot threads
kaku-herdr-bot threads --json
```

---

## 3. Recetas para conectar canales externos

### 3.1. Bot multi-identidad (`Grok Bot`, `HAL`, `Seek Deep`, etc.)

Cada nombre distinto abre su propio hilo 1:1 contra la sesión del agente (`grokbot--t11@<pid>`, `hal--t11@<pid>`, `seek-deep--t11@<pid>`):

```bash
kaku-herdr-bot send t11 "Audita seguridad del PR #12" --bot HAL --task sec-12
kaku-herdr-bot reply --bridge t11 --task sec-12 --status done "Sin hallazgos críticos."
```

En el panel **Chats** de Herdr App (`Alt+Space` → `o` y `Ctrl+Tab` hasta **Chats**, o `mod.open:chats`), **Grok Bot** muestra su ícono dedicado y los demás bots muestran una insignia con sus iniciales (`HA`, `SD`, etc.) y la etiqueta `Bot`.

### 3.2. Desde el celular o cualquier máquina vía SSH (p. ej. Termux + Tailscale)

```bash
ssh tu-pc "kaku-herdr-bot send t11 'Corre los tests de integración y dime si pasan' --bot telegram --task mob-1 --if idle --wait"
```

Si ya vinculaste máquinas con `hc machine add <alias>`, también puedes apuntar directamente a `alias/t11` como `<terminal>`.

### 3.3. Desde un webhook HTTP, bot de Telegram o n8n

El patrón completo de un handler de puente (en Bash, Node o Python) son tres pasos:

```bash
#!/usr/bin/env bash
set -euo pipefail
TARGET="${1:?terminal}"
TASK_ID="${2:?task_id}"
PROMPT="${3:?mensaje}"

# 1. Entregar orden al agente y esperar fin de turno
kaku-herdr-bot send "$TARGET" "$PROMPT" --bot telegram --task "$TASK_ID" --if idle --wait --timeout 300

# 2. Capturar la última pantalla/salida del agente
SUMMARY="$(hc read "$TARGET" | tail -n 25)"

# 3. Enviar $SUMMARY a tu API (Telegram / Discord / webhook) y registrar el reply en Chats
# curl -sS -X POST "https://api.telegram.org/bot${TG_TOKEN}/sendMessage" ...
kaku-herdr-bot reply --bridge "$TARGET" --task "$TASK_ID" --status done "${SUMMARY:0:3500}"
```

### 3.4. Tareas programadas con `systemd --user` timer

Un servicio `oneshot` disparado por timer puede pedir a un agente residente que ejecute una revisión diaria sin necesitar shell interactivo:

```ini
[Service]
Type=oneshot
ExecStart=/usr/bin/kaku-herdr-bot send t11 "Revisa PRs abiertos y resume bloqueos" --bot cron --if idle
```

---

## 4. Buenas prácticas y seguridad

- **Usa `--if idle` por defecto en automatizaciones:** evita inyectar una orden en mitad de un turno activo o mientras estás escribiendo un borrador (aunque `hc send` ya respeta `draft_wait`).
- **Nunca metas secretos en el texto del comando:** todo texto enviado a través de `send` o `reply` se guarda en claro en `~/.local/state/herdr-chats/threads/*.jsonl`. Pasa secretos por variables de entorno o archivos con permisos `600`, jamás dentro del mensaje.
- **Aislamiento automático por proceso (`address@pid`):** si cierras el agente en `t11` y abres otro distinto en el mismo pane, el nuevo agente arranca con hilos limpios y no hereda chats viejos.
- **Escape / desactivación temporal:** define `HERDR_CHATS_DISABLE=1` si quieres que una llamada puntual a `hc send` no registre nada en el store.

> **Cómo comprobar que funcionó**
>
> Prueba el circuito completo sin tocar tus agentes activos usando un terminal efímero con `cat`:
>
> ```bash
> T="$(hc run --bg --json cat | jq -r '.address')"
> kaku-herdr-bot send "$T" "ping desde grokbot" --bot grokbot --task check1 --json
> hc read "$T"
> kaku-herdr-bot threads
> hc kill "$T" && hc rm "$T"
> ```
>
> Debe responder `{"ok": true, ...}`, mostrar `[grokbot task check1] ping desde grokbot` en `hc read "$T"` y listar el hilo `grokbot--<T>` en `kaku-herdr-bot threads`. Para ver cómo se renderiza en la interfaz sobre un agente real, abre el panel **Chats** en Herdr App (`Alt+Space` → `o` y `Ctrl+Tab`).

---

> **Serie completa de `kaku-herdr` en este cuaderno:**
> - [[Arquitectura e instalación de kaku-herdr en Arch Linux]]
> - [[Keybindings de kaku-herdr armonizados con Niri]]
> - [[Guía del día a día con kaku-herdr y Herdr App]]
> - **Enviar comandos a agentes en Herdr App desde bots externos con hc** *(estás aquí)*
> - [[Cómo adaptar los forks de kaku-herdr a Linux y Niri]]
