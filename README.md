## RandomTalk server

Node.js backend providing:

- **REST** (`/api/`) for status, health, reports, and blocks
- **WebSocket** (`/api/ws`) for matchmaking + chat + WebRTC signaling relay
- **Heartbeat** — ping every 30s, disconnect stale clients after 60s
- **Auto-reconnect** — survivors auto-requeue when a partner leaves (opt-out via `autoRequeue=false`)
- **Anti-spam** — rate limits + 15s cooldown + 64KB message cap
- **Graceful shutdown** — SIGTERM/SIGINT cleans up all clients

### Run locally

```bash
npm install
npm run dev
```

### Environment

- **`PORT`**: defaults to `8080`
- **`CLIENT_ORIGIN`**: CORS origin for REST (defaults to `*`)

### REST endpoints

- `GET /api/`
- `GET /api/health` — `{ status, uptime, connections }`
- `GET /api/stats`
- `POST /api/report` — body: `{ clientId, targetId, reason? }`
- `POST /api/block` — body: `{ clientId, targetId }`
- `DELETE /api/block` — body: `{ clientId, targetId }`
- `GET /api/blocks/:clientId`
- `GET /api/reports` — optional `?targetId=`

REST errors return `{ ok: false, error, message }`.

### WebSocket

- `WS /api/ws?country=all&gender=all&autoRequeue=true`
- Commands: `enqueue`, `reconnect`, `stop`, `next`, `chat`, `report`, `block`, `unblock`, `set_auto_requeue`
- Errors include `{ type: "error", error, message, retryable, ... }`

### Reconnect flow

When a partner disconnects, the survivor receives:

```json
{
  "type": "partner_disconnected",
  "reason": "disconnect",
  "message": "Your partner disconnected.",
  "autoRequeue": true,
  "reconnecting": true
}
```

If `autoRequeue` is true (default), the server immediately re-queues the survivor (`queued` or `matched` follows).

### Source layout

```
src/
├── index.js
├── config.js
├── errors.js
├── state.js
├── send.js
├── clients.js
├── heartbeat.js
├── rateLimit.js
├── matchmaker.js
├── moderation.js
├── moderationActions.js
├── routes.js
└── wsHandlers.js
```
