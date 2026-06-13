import http from "node:http";
import { WebSocketServer } from "ws";
import express from "express";
import cors from "cors";
import { registerRoutes } from "./routes.js";
import { registerWebSocket } from "./wsHandlers.js";
import { startHeartbeat, stopHeartbeat } from "./heartbeat.js";
import { disconnectClient } from "./clients.js";
import { clients } from "./state.js";
import { formatRestError } from "./errors.js";

const PORT = process.env.PORT ? Number(process.env.PORT) : 8080;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "*";

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json({ limit: "2mb" }));

registerRoutes(app);

app.use((req, res) => {
  res.status(404).json(formatRestError("not_found"));
});

app.use((err, req, res, _next) => {
  // eslint-disable-next-line no-console
  console.error("Unhandled error:", err);
  res.status(500).json(formatRestError("internal_error"));
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/api/ws" });

registerWebSocket(wss);

function handleListenError(err) {
  if (err.code === "EADDRINUSE") {
    // eslint-disable-next-line no-console
    console.error(`Port ${PORT} is already in use. Stop the other process or set PORT to a different value.`);
    // eslint-disable-next-line no-console
    console.error(`Example: $env:PORT="8081"; npm run dev`);
  } else {
    // eslint-disable-next-line no-console
    console.error("Server failed to start:", err.message);
  }
  process.exit(1);
}

server.on("error", handleListenError);
wss.on("error", handleListenError);

let shuttingDown = false;

function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  // eslint-disable-next-line no-console
  console.log(`Received ${signal}, shutting down gracefully...`);

  stopHeartbeat();

  for (const id of [...clients.keys()]) {
    disconnectClient(id, "shutdown");
  }

  wss.close(() => {
    server.close(() => {
      process.exit(0);
    });
  });

  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

server.listen(PORT, () => {
  startHeartbeat();
  // eslint-disable-next-line no-console
  console.log(`Server listening on http://localhost:${PORT}`);
  // eslint-disable-next-line no-console
  console.log(`REST: http://localhost:${PORT}/api/  | WS: ws://localhost:${PORT}/api/ws`);
});
