import http from "node:http";
import { WebSocketServer } from "ws";
import express from "express";
import cors from "cors";
import { v4 as uuidv4 } from "uuid";

const PORT = process.env.PORT ? Number(process.env.PORT) : 8080;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "*";

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN }));
app.use(express.json({ limit: "2mb" }));

// --- State ---
/** @type {Map<string, { ws: import('ws').WebSocket, country: string, gender: string, partnerId: string|null, sessionId: string|null }>} */
const clients = new Map();
/** @type {string[]} */
let waitingQueue = [];
/** @type {Map<string, { a: string, b: string, startedAt: number }>} */
const sessions = new Map();

function stats() {
  return {
    activeConnections: clients.size,
    waitingQueue: waitingQueue.length,
    activeSessions: sessions.size,
  };
}

function safeSend(clientId, payload) {
  const c = clients.get(clientId);
  if (!c) return;
  if (c.ws.readyState !== c.ws.OPEN) return;
  c.ws.send(JSON.stringify(payload));
}

function removeFromQueue(clientId) {
  if (!waitingQueue.length) return;
  waitingQueue = waitingQueue.filter((id) => id !== clientId);
}

function areCompatible(a, b) {
  // Country: if both set and not "all", require same
  if (a.country && b.country && a.country !== "all" && b.country !== "all" && a.country !== b.country) return false;

  // Gender: "all" matches anything; otherwise require same selection (simple, predictable)
  if (a.gender && b.gender && a.gender !== "all" && b.gender !== "all" && a.gender !== b.gender) return false;

  return true;
}

function tryMatch() {
  // Greedy match: scan for first compatible pair
  for (let i = 0; i < waitingQueue.length; i++) {
    const aId = waitingQueue[i];
    const a = clients.get(aId);
    if (!a) continue;
    if (a.partnerId) continue;

    for (let j = i + 1; j < waitingQueue.length; j++) {
      const bId = waitingQueue[j];
      const b = clients.get(bId);
      if (!b) continue;
      if (b.partnerId) continue;
      if (!areCompatible(a, b)) continue;

      // Remove both from queue
      waitingQueue = waitingQueue.filter((id) => id !== aId && id !== bId);

      const sessionId = uuidv4();
      a.partnerId = bId;
      b.partnerId = aId;
      a.sessionId = sessionId;
      b.sessionId = sessionId;
      sessions.set(sessionId, { a: aId, b: bId, startedAt: Date.now() });

      // Decide initiator deterministically (lower uuid initiates)
      const initiatorId = aId < bId ? aId : bId;

      safeSend(aId, { type: "matched", partnerId: bId, sessionId, role: initiatorId === aId ? "initiator" : "responder" });
      safeSend(bId, { type: "matched", partnerId: aId, sessionId, role: initiatorId === bId ? "initiator" : "responder" });
      return true;
    }
  }
  return false;
}

function enqueue(clientId) {
  const c = clients.get(clientId);
  if (!c) return;
  if (c.partnerId) return;
  if (!waitingQueue.includes(clientId)) waitingQueue.push(clientId);
  safeSend(clientId, { type: "queued", position: waitingQueue.indexOf(clientId) + 1 });
  // attempt match until no more matches
  while (tryMatch()) {}
}

function endSession(clientId, reason) {
  const c = clients.get(clientId);
  if (!c) return;
  const partnerId = c.partnerId;
  const sessionId = c.sessionId;

  c.partnerId = null;
  c.sessionId = null;

  if (sessionId && sessions.has(sessionId)) sessions.delete(sessionId);

  if (partnerId) {
    const p = clients.get(partnerId);
    if (p) {
      p.partnerId = null;
      p.sessionId = null;
      safeSend(partnerId, { type: "partner_disconnected", reason: reason || "left" });
    }
  }
}

// --- REST API ---
app.get("/api/", (req, res) => {
  res.json({ message: "Welcome to the RandomTalk backend API." });
});

app.get("/api/stats", (req, res) => {
  res.json(stats());
});

const server = http.createServer(app);

// --- WebSocket ---
const wss = new WebSocketServer({ server, path: "/api/ws" });

wss.on("connection", (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const country = (url.searchParams.get("country") || "all").toLowerCase();
  const gender = (url.searchParams.get("gender") || "all").toLowerCase();

  const id = uuidv4();
  clients.set(id, { ws, country, gender, partnerId: null, sessionId: null });

  safeSend(id, { type: "welcome", clientId: id, country, gender, stats: stats() });

  ws.on("message", (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString("utf8"));
    } catch {
      safeSend(id, { type: "error", error: "invalid_json" });
      return;
    }

    const c = clients.get(id);
    if (!c) return;

    // Normalized commands
    const t = (msg.type || msg.action || msg.event || "").toString();

    if (t === "enqueue" || t === "join" || t === "start" || t === "find" || t === "queue") {
      enqueue(id);
      return;
    }

    if (t === "stop" || t === "leave") {
      removeFromQueue(id);
      endSession(id, "stopped");
      safeSend(id, { type: "stopped" });
      return;
    }

    if (t === "next" || t === "skip") {
      removeFromQueue(id);
      endSession(id, "next");
      enqueue(id);
      return;
    }

    // Forward partner messages if paired
    const partnerId = c.partnerId;
    if (!partnerId) {
      safeSend(id, { type: "error", error: "not_matched" });
      return;
    }

    // Signaling (support multiple shapes)
    const isDirectSignal = t === "offer" || t === "answer" || t === "ice-candidate";
    const isWrappedSignal = t === "signal" && (msg.signalType === "offer" || msg.signalType === "answer" || msg.signalType === "ice-candidate");

    if (isDirectSignal || isWrappedSignal) {
      const signalType = isDirectSignal ? t : msg.signalType;
      const payload = isDirectSignal ? msg : msg.data;
      safeSend(partnerId, { type: "signal", signalType, data: payload });
      return;
    }

    if (t === "chat" || t === "message") {
      const text = (msg.text ?? msg.message ?? "").toString();
      if (!text) return;
      safeSend(partnerId, { type: "chat", text, at: Date.now() });
      return;
    }

    safeSend(id, { type: "error", error: "unknown_message_type", receivedType: t });
  });

  ws.on("close", () => {
    removeFromQueue(id);
    endSession(id, "disconnect");
    clients.delete(id);
  });

  ws.on("error", () => {
    removeFromQueue(id);
    endSession(id, "error");
    clients.delete(id);
  });
});

server.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Server listening on http://localhost:${PORT}`);
  // eslint-disable-next-line no-console
  console.log(`REST: http://localhost:${PORT}/api/  | WS: ws://localhost:${PORT}/api/ws`);
});

