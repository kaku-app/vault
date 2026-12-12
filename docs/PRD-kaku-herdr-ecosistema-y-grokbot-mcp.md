# PRD: Ecosistema `kaku-herdr` (4 repos + `hc`) e Integración End-to-End de Grok Bot vía MCP (`kaku-herdr-mcp`)

- **Estado:** Borrador listo para ejecución (pendiente de nueva sesión con cuota completa)
- **Autor / Owner:** Roberto Flores (`kaku-app`)
- **Fecha:** 2026-12-12
- **Versión base instalada:** `kaku-herdr` `v0.4.0` (`0.4.0-1` con `/usr/bin/kaku-herdr-bot`)
- **Repositorios involucrados:**
  - `kaku-app/kaku-herdr` (orquestador, `kaku-herdr-apply`, `kaku-herdr-bot`, `kaku-leader`, futuro `kaku-herdr-mcp`)
  - `kaku-app/herdr-inbox` (rama `personal`)
  - `kaku-app/herdr-mentions` (rama `personal`)
  - `kaku-app/herdr-chats` (rama `personal`)
  - `kaku-app/herdr-pilot` (rama `personal`)
  - `robert-flo/kaku-herdr-arch` (paquete Arch en `[omarchy-personal]`)
  - `kaku-app/vault` (cuaderno Daybook público + este PRD en `docs/`)

---

## 0. Visión de producto: Grok Bot como Orquestador (cero copy-paste manual)

### Problema actual
Hoy **Grok Bot** (`x.ai/bot`) ayuda a planear, investigar y redactar prompts, pero el usuario debe **copiar y pegar manualmente** cada prompt desde Grok Bot hacia los terminales de sus agentes de código (`agy`, `pi`, `opencode`, `claude`, `codex`, `cursor`) en **Herdr App**, y luego copiar resultados de vuelta a Grok Bot.

### Estado objetivo ("Grok Bot Orchestrator")
**Grok Bot actúa como el director/orquestador en la nube** y **Herdr App + `hc`** actúan como el taller de ejecución distribuido en todas las PCs de la red:

```text
  Usuario (en celular o escritorio) habla con Grok Bot ("implementa X, revisa Y")
        │
        ▼
  Grok Bot (x.ai/bot — Orquestador en la nube)
        │  1. Consulta agentes disponibles en la red (MCP: herdr_list_agents)
        │  2. Despacha tareas con task_id único (MCP: herdr_send_task / Qovery bridge)
        │  3. Espera turno o recibe callback al terminar (hc wait + Routine Webhook)
        │  4. Si un agente queda `blocked` o pide revisión, avisa al usuario
        ▼
  kaku-herdr-mcp (PC Hub Arch) + malla `hc machine` (todas las PCs en LAN/Tailscale)
        │
        ├──► Agente A (`desktop/t11`, p. ej. agy): implementa cambio
        ├──► Agente B (`desktop/t14`, p. ej. pi): corre pruebas / revisión
        └──► Agente C (`laptop/t4`, p. ej. opencode): valida en otra máquina
        │
        ▼
  Herdr App (Inbox + Agent Chat + Plannotator):
  • Cada orden y respuesta queda trazada en vivo en el hilo `Grok Bot` de Herdr Chats.
  • El usuario nunca pierde el control: puede intervenir en cualquier pane, revisar diffs
    en Plannotator o pausar el orquestador con un solo comando.
```

### Principios de diseño del orquestador
1. **Cero copy-paste, control humano total:** Grok Bot delega y recoge resultados automáticamente, pero toda ejecución ocurre en terminales interactivos reales de `hc` (nunca cajas negras) visibles en **Herdr Inbox** y **Herdr Chats**.
2. **Idempotencia estricta (`task_id` + ledger):** cada orden lleva un `task_id` único registrado en ledger local (patrón `runesleo`) para que un reintento o timeout jamás dispare dos veces la misma tarea.
3. **No interrumpir al humano:** `--if idle` por defecto en envíos automáticos; si el usuario está escribiendo o el agente está ocupado, el MCP informa `busy` en lugar de pisar el borrador.
4. **Escalación limpia ante bloqueos:** si `hc get` reporta `status: "blocked"` (p. ej. un agente pide confirmación de permiso o aprobación de plan en Plannotator), el puente devuelve ese estado a Grok Bot para que notifique al usuario sin intentar saltarse confirmaciones.
5. **Solo lectura / agentes por defecto:** prohibido despachar a shells interactivos crudos (`bash`/`zsh`/`fish`) salvo opt-in explícito, y secretos siempre fuera de prompts y fuera de JSONL.

---

## 1. Contexto y hallazgos de investigación

### 1.1. Búsqueda de `grokbot-bridge` y `grokbot-send` en upstream (`iurysza`)
Se ejecutó una búsqueda completa de código en todos los repositorios públicos de `owner:iurysza`:
- **`grokbot-bridge`** y **`grokbot-send`** **NO existen en ningún repositorio público** de `iurysza`.
- Las únicas referencias públicas viven en `iurysza/herdr-chats` (`README.md`, `bin/log-grokbot.mjs`, `bin/log-hc.mjs`, `mod/chats/model.js`, `tests/grokbot.test.mjs`) y una prueba de `iurysza/herdr-mentions` (`mod/mentions/check-mentions.cjs`).
- **Conclusión:** `grokbot-bridge` y `grokbot-send` eran scripts privados del entorno personal macOS del autor. Lo que sí heredamos intacto en `kaku-app/herdr-chats` es el **protocolo de hilos bidireccionales** (`[<bot> task <id>] <texto>` + `log-grokbot.mjs out '<json>'`), el ícono nativo `grokbot.png` y la visualización en **Agent Chat** + badges en **Herdr Inbox**.

### 1.2. Hallazgos de 4 proyectos open-source sobre Grok Bot (`x.ai/bot`)

Se analizaron 4 implementaciones comunitarias para definir qué reutilizar y qué evitar en **Arch Linux**:

| Proyecto | Enfoque técnico | Compatibilidad Linux | Qué aprovechar / descartar |
|---|---|---|---|
| **[Qovery `grokbot-bridge`](https://grokbotbridge.qovery.com/)** (`Qovery/grokbot-bridge`, MIT, gratis o self-hosted) | Puente **MCP** entre Grok Bots y otros asistentes, con invitaciones, mensajes efímeros en memoria, defensa contra *prompt injection* y cifrado E2E (protocolo Signal). | **100% compatible** (web / MCP / self-hosted) | **Candidato top** como capa de transporte MCP segura sin reinventar autenticación, anti-inyección ni cifrado E2E. Evaluar primero en Fase 3 antes de escribir relay propio. |
| **[`ramarivera/grok-bot-bridge`](https://github.com/ramarivera/grok-bot-bridge)** (TypeScript + Executor) | Usa la única API oficial de Grok Bot (**Routine Webhook** `POST` + key) con un bot enrutador (*Bridge*) + **callback URL** para respuestas concurrentes por `runId`. | **100% compatible** (HTTP puro, sin app desktop) | **Adoptar el patrón bidireccional oficial:** salida `Herdr → Grok Bot` vía Routine Webhook HTTPS y correlación concurrente por `task_id`/`runId` (calza exacto con `kaku-herdr-bot reply` y `log-grokbot.mjs`). |
| **[`runesleo/grok-bot-bridge`](https://github.com/runesleo/grok-bot-bridge)** (Python sin dependencias) | Envío `send` vía Routine Webhook oficial + **ledger local de idempotencia** (`job_id` único, estado `UNKNOWN` en timeout, `BRIDGE_DUP` para evitar reenvíos duplicados) + `harvest` leyendo storage local. | `send` + ledger **100% Linux**; `harvest` **solo macOS** | **Adoptar su ledger de idempotencia y manejo de secretos** (`~/.config/kaku-herdr/bots.env` `chmod 600`, solo HTTPS, nunca reenviar ciegamente un `task_id`). Descartar `harvest` (depende de app macOS). |
| **[`TheSethRose/grokbot-bridge`](https://github.com/TheSethRose/grokbot-bridge)** (TypeScript CLI + MCP de 12 tools) | Conduce la **Grok Bot desktop app** vía debug port local (`grokbot ask/send/wait/read/watch --json`) y expone 12 tools MCP. | **macOS** (app desktop Linux sin probar) | **No usar como base en Arch Linux** por depender de la app desktop, pero **tomar como inspiración de UX** sus verbos (`ask`, `send`, `wait`, `read`, `watch --json`) y la regla de `confirm` en acciones destructivas. |

**Conclusión arquitectónica clave:**
En Linux podemos lograr **comunicación bidireccional completa sin depender de ninguna app desktop de macOS**:
- **Entrante (`Grok Bot en x.ai/bot → agentes en Herdr`):** vía **MCP remoto** (`kaku-herdr-mcp` por Cloudflare Tunnel o evaluando **`Qovery/grokbot-bridge`**) conectado a `kaku-herdr-bot send` + malla `hc machine`.
- **Saliente (`agentes en Herdr → Grok Bot en x.ai/bot`):** vía **Routine Webhook oficial** de Grok Bot (`POST` HTTPS con `key` en `~/.config/kaku-herdr/bots.env`, ledger idempotente por `task_id` estilo `runesleo`) + registro automático con `kaku-herdr-bot reply`.

### 1.3. Por qué hoy el ecosistema está incompleto en documentación y conectividad
1. **Falta una guía dedicada por cada uno de los 4 repositorios del ecosistema:** hoy las notas cubren arquitectura, keybindings, día a día y bots, pero no existe una entrada profunda por cada mod (`herdr-inbox`, `herdr-mentions`, `herdr-chats`, `herdr-pilot`) explicando exactamente qué capacidades ocultas tiene cada uno, sus comandos CLI (`hc`, `pilot-sessions`), sus atajos internos y cómo exprimirlo al máximo.
2. **Los comandos de `hc` (`herdr-core`) no están bien documentados en el cuaderno:** `hc --skill` y `herdr-app --skill` contienen el manual técnico real (`hc run --bg`, `hc templates`, `hc send --wait`, `hc wait --children all`, `hc read --lines`, `hc put`, `hc exec --on`, `hc file`, `hc machine add`, `hc keep`), que es la base tanto de `herdr-chats` como de la malla multi-PC y de cualquier bot externo.
3. **Falta el tramo externo para Grok Bot:** hoy ya tenemos el receptor local (`/usr/bin/kaku-herdr-bot` en `v0.4.0`), pero aún falta el puente remoto (**`kaku-herdr-mcp`**) para que **Grok** (`grok.com/connectors`, app móvil de Grok, API/CLI de xAI) pueda enviar órdenes y leer resultados de agentes en **cualquier PC de la red**.

---

## 2. Objetivos del proyecto

### Objetivo A — Documentación profunda del ecosistema (4 entradas + referencia `hc`)
Publicar en `kaku-app/vault` (`vault/notes/`) **una nota dedicada por cada uno de los 4 repositorios**, comenzando por **`herdr-chats` + manual práctico de `hc`** (donde además se expondrá nuestra implementación de bots externos):

| # | Nota en `vault/notes/` | Repo cubierto | Contenido clave |
|---|---|---|---|
| 1 | `Herdr Chats y manual práctico de hc (herdr-core)` *(prioridad 1)* | `kaku-app/herdr-chats` + `hc` | Manual completo de `hc` (`run --bg`, `templates`, `send`, `wait --children`, `read`, `put`, `exec --on`, `file`, `machine add`, `keep`), shim transparente `bin/hc`, aislamiento `address@pid`, hilos 1:1, deep links `herdr-chat://`, y nuestra implementación `kaku-herdr-bot` + puente **Grok Bot**. |
| 2 | `Herdr Inbox a fondo: Inbox Zero, Lists, worktrees y Clean up` | `kaku-app/herdr-inbox` | Modelo de atención (`working`/`blocked`/`done`/`idle`), Settle/Undo/Snooze/Pin, filtros facetados, Lists + worktrees, Projects recordados, panel derecho unificado, Clean up, máquinas remotas (`keeps_running_after_logout`) y ajustes (`settings.json`). |
| 3 | `Herdr Pilot a fondo: skills, búsqueda FTS5 de sesiones y Plannotator` | `kaku-app/herdr-pilot` | Paleta de acordes (`k`, `c`, `r`, `a`, `p`, `y`, `w`, `s`), adaptación a los 6 harnesses (`agy`, `pi`, `opencode`, `claude`, `codex`, `cursor`), CLI `pilot-sessions` (`sync`, `search`, `list`, `skill-counts`, `stats`), puente detached de Plannotator y edición en `$EDITOR`. |
| 4 | `Herdr Mentions a fondo: seguimiento vivo de archivos, imágenes y URLs` | `kaku-app/herdr-mentions` | Vistas Turns vs. Files, prioridades (`M > R > $ > text`), atajos internos (`j/k`, `t/f/r`, `/`, `Enter`, `e` Neovim con línea, `y`), `open_externally` en `settings.json`, soporte de máquinas enlazadas y estado de portabilidad Linux. |

Todas las notas incluirán:
- Capturas reales tomadas con `herdr-app shot` guardadas en `vault/attachments/picture/`.
- Ejemplos reproducibles y sección *"Cómo comprobar que funcionó"*.
- Navegación cruzada consistente al inicio y al final de cada nota.

---

### Objetivo B — Implementación End-to-End de Grok Bot multi-PC vía MCP (`kaku-herdr-mcp`)

Construir, empaquetar en `kaku-herdr` (`v0.5.0`) y desplegar un servidor **MCP remoto (Streamable HTTP)** que conecte **Grok** (`grok.com/connectors`, app móvil de Grok, xAI API y Grok CLI) con los agentes vivos de **cualquier PC de la red** mediante la malla nativa de `hc machine`.

#### 2.1. Arquitectura objetivo

```text
  Grok (grok.com / app móvil / API xAI / Grok CLI / OpenCode / Antigravity)
        │
        │  MCP Streamable HTTP (POST /mcp, GET /mcp SSE)
        │  Authorization: Bearer <KAKU_MCP_TOKEN>  (o OAuth 2.1)
        ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  Transporte según modo de uso:                                      │
  │  • Modo Internet (grok.com / celular): Cloudflare Tunnel HTTPS      │
  │  • Modo Red Privada (LAN / Tailscale): http://<tailscale-ip>:8787   │
  └─────────────────────────────────────────────────────────────────────┘
        │
        ▼  127.0.0.1:8787/mcp (servicio systemd --user: kaku-herdr-mcp.service)
  PC Hub (Arch Linux principal) — /usr/bin/kaku-herdr-mcp (Node >= 22)
        │
        ├──► kaku-herdr-bot / hc (local):       t11, t12, ...
        ├──► hc machine (SSH/Tailscale):        laptop/t4, ...
        └──► hc machine (SSH/Tailscale):        server/t2, ...
        │
        ▼
  ~/.local/state/herdr-chats/  ──► Hilo "Grok Bot" en vivo en Herdr Chats + badge en Inbox
```

#### 2.2. Herramientas MCP a exponer (`kaku-herdr-mcp`)

| Tool MCP | Parámetros | Acción interna | Notas de seguridad |
|---|---|---|---|
| `herdr_list_agents` | `{ machine?: string, include_shells?: boolean }` | `hc ls --json` filtrado (solo agentes por defecto) | Solo lectura; nunca expone variables de entorno ni secretos. |
| `herdr_get_agent` | `{ target: string }` | `hc get --json <target>` | Devuelve estado (`idle`/`working`/`blocked`), app, `cwd`, turno y `first_message`. |
| `herdr_send_task` | `{ target: string, message: string, task_id?: string, bot?: string, wait?: boolean, timeout?: number, force?: boolean }` | `kaku-herdr-bot send <target> "<message>" --bot <bot\|grokbot> --if idle [--wait] --json` | **Bloquea envío a shells puros** (`bash`/`zsh`/`fish`) salvo opt-in explícito (`KAKU_MCP_ALLOW_SHELLS=1`). Usa `--if idle` por defecto para no pisar borradores ni turnos activos. |
| `herdr_read_agent` | `{ target: string, lines?: number }` | `hc read --lines <N> <target>` (default `N=80`, tope `200`) | Trunca a máximo 8 KB y redacta patrones obvios de secretos si se habilita. |
| `herdr_wait_agent` | `{ target: string, timeout?: number }` | `hc wait <target>` | Permite flujo asíncrono (enviar sin bloquear HTTP largo y luego esperar/leer). |
| `herdr_reply_log` | `{ bridge: string, task_id: string, summary: string, status?: string, bot?: string }` | `kaku-herdr-bot reply ...` | Registra la respuesta final en el mismo hilo de Herdr Chats. |
| `herdr_threads` | `{ limit?: number }` | `kaku-herdr-bot threads --json` | Consulta rápida del historial de hilos recientes. |

#### 2.3. Requisitos no funcionales y de seguridad (obligatorios)
1. **Cero dependencias pesadas:** implementar en Node.js nativo (`node >= 22`, ya requerido por `herdr-pilot`) o con el SDK oficial `@modelcontextprotocol/sdk` empaquetado/bundleado en un solo archivo `.mjs` limpio dentro de `kaku-herdr` (`arch=('any')`).
2. **Autenticación obligatoria:** si `KAKU_MCP_TOKEN` no existe o tiene menos de 32 caracteres, `kaku-herdr-mcp` **se niega a arrancar** (fail-closed). Comparación en tiempo constante (`crypto.timingSafeEqual`).
3. **Configuración fuera del paquete:** secreto y opciones en `~/.config/kaku-herdr/mcp.env` (permisos `0600`), nunca en `/usr/share/kaku-herdr/` ni en git.
4. **Política de destino seguro:**
   - Validación previa con `hc get --json <target>`: rechazar envío si es un shell interactivo (`isPlainShell`) a menos que `KAKU_MCP_ALLOW_SHELLS=1`.
   - Opcional `KAKU_MCP_ALLOWED_MACHINES` (lista blanca separada por comas, ej. `local,laptop`).
   - Límite de tamaño de mensaje (4000 chars) y rate-limit básico (p. ej. 20 req/min).
5. **Kill switch inmediato:** `systemctl --user stop kaku-herdr-mcp.service` (y en modo internet, detener el servicio de `cloudflared`).
6. **Multi-PC sin duplicar servidores:** documentar el wizard de vinculación `hc machine add <alias> ssh://<user>@<host>` sobre Tailscale/LAN, verificando `keeps_running_after_logout` (`loginctl enable-linger`).
7. **Compatibilidad verificada con `grok.com/connectors`:**
   - Soportar **Streamable HTTP** (`POST /mcp` JSON-RPC 2.0 + `DELETE /mcp` + headers `Mcp-Session-Id` / `Accept: application/json, text/event-stream`).
   - Probar primero localmente con `curl` y un cliente MCP CLI (`agy` / `opencode`), y luego conectar en `grok.com/connectors` vía Cloudflare Tunnel (`cloudflared tunnel`).

---

## 3. Plan recomendado de ejecución por fases (cuando recuperes cuota)

Para aprovechar al máximo la cuota y poder validar cada avance de forma independiente, **no hagas todo en una sola sesión gigante**. Divide el trabajo en **4 bloques cortos y verificables**:

### Fase 1 — Documentación del ecosistema: Entrada 1 (`herdr-chats` + manual completo de `hc`)
- **Alcance:** leer `hc --skill` completo y `herdr-chats/ai-artifacts/`, redactar la nota maestra `Herdr Chats y manual práctico de hc (herdr-core).md` integrando `kaku-herdr-bot` y el protocolo Grok Bot, con capturas y ejemplos probados en vivo.
- **Entregable:** PR + merge + deploy en `kaku-app/vault`.
- **Criterio de éxito:** cualquier comando `hc` y `kaku-herdr-bot` del día a día está documentado con ejemplos verificados en Arch Linux.

### Fase 2 — Documentación del ecosistema: Entradas 2, 3 y 4 (`herdr-inbox`, `herdr-pilot`, `herdr-mentions`)
- **Alcance:** una nota detallada por cada mod (leyendo sus `README.md` y `ai-artifacts/` para no inventar nada), con capturas reales de **Inbox/Lists/Filter**, **Pilot (Skills/Chats/Plannotator)** y **Mentions (Turns/Files)**, y tabla de navegación unificada en toda la serie.
- **Entregable:** PR + merge + deploy en `kaku-app/vault`.
- **Criterio de éxito:** cada uno de los 4 repos de `kaku-app/herdr-*` tiene su entrada propia, navegable y con capturas reales (`200 OK` en Cloudflare Workers).

### Fase 3 — Implementación de `kaku-herdr-mcp` (servidor MCP Streamable HTTP + pruebas + paquete `v0.5.0`)
- **Alcance:**
  1. Implementar `mcp/kaku-herdr-mcp.mjs` + wrapper `/usr/bin/kaku-herdr-mcp` + unidad `systemd/user/kaku-herdr-mcp.service` (desactivada por defecto hasta que el usuario cree `~/.config/kaku-herdr/mcp.env` con su token).
  2. Agregar un generador/helper `kaku-herdr-mcp --init` que cree `~/.config/kaku-herdr/mcp.env` (`chmod 600`) con un token aleatorio de 256 bits (`openssl rand -hex 32`) y muestre la URL/configuración lista para copiar.
  3. Escribir pruebas unitarias e integración aisladas (auth 401 sin token, bloqueo de shells puros, envío a agente mockeado, correlación en `HERDR_CHATS_DIR`).
  4. Liberar `kaku-herdr` `v0.5.0` → `kaku-herdr-arch` `0.5.0-1` → instalar vía `pacman`.
- **Entregable:** servidor MCP corriendo en `127.0.0.1:8787/mcp` (y opcionalmente en IP Tailscale) verificado contra un agente vivo y contra `hc machine`.

### Fase 4 — Conexión real con `grok.com/connectors` (Cloudflare Tunnel) + guía paso a paso
- **Alcance:**
  1. Configurar túnel `cloudflared` dedicado (ej. `https://herdr-mcp.<tu-dominio>/mcp` → `http://127.0.0.1:8787/mcp`) o usar el skill `wizard` para los pasos interactivos en Cloudflare + `grok.com/connectors`.
  2. Vincular al menos una segunda PC de la red con `hc machine add` y comprobar envío remoto desde Grok (`grok.com` / app móvil) → `kaku-herdr-mcp` → `hc` → hilo **Grok Bot** en **Herdr Chats**.
  3. Actualizar la guía en `kaku-app/vault` con capturas reales de la conversación desde Grok y del hilo en Herdr Chats.
- **Entregable:** flujo end-to-end funcionando desde Grok en cualquier dispositivo hacia cualquier PC de tu red, completamente documentado.

---

## 4. Decisiones abiertas a confirmar antes de arrancar Fase 3

1. **Dominio para Cloudflare Tunnel:** ¿qué dominio propio tienes ya en Cloudflare para exponer `https://herdr-mcp.<dominio>/mcp` (o prefieres arrancar primero solo en Tailscale/LAN y añadir el túnel después)?
2. **Autenticación con `grok.com/connectors`:** confirmar al inicio de Fase 4 si tu plan de `grok.com/connectors` acepta **static Bearer token** directo o exige **OAuth 2.1 + DCR** (el servidor soportará Bearer desde Fase 3 y se puede añadir OAuth 2.1 si `grok.com` lo pide).
3. **Topología de red multi-PC:** confirmar qué PCs enlazarás con `hc machine add` (p. ej. `desktop` como hub + `laptop` vía Tailscale SSH) y habilitar `loginctl enable-linger` en cada una para que los agentes sobrevivan al cierre de sesión.
4. **Nivel de permiso por defecto:** mantener bloqueados los shells crudos (`bash`/`zsh`/`fish`) y exigir `--if idle` por defecto (recomendado), o permitir también comandos `hc exec` de solo lectura.
