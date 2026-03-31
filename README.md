## RandomTalk server

Node.js backend providing:

- **REST** (`/api/`) for basic status
- **WebSocket** (`/api/ws`) for matchmaking + chat + WebRTC signaling relay

### Run locally

```bash
npm install
npm run dev
```

### Environment

- **`PORT`**: defaults to `8080`
- **`CLIENT_ORIGIN`**: CORS origin for REST (defaults to `*`)

### Endpoints

- `GET /api/`
- `GET /api/stats`
- `WS /api/ws?country=all&gender=all`
