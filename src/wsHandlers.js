import { v4 as uuidv4 } from "uuid";
import { HEARTBEAT_INTERVAL_MS, MAX_WS_MESSAGE_BYTES, STALE_TIMEOUT_MS } from "./config.js";
import { clients } from "./state.js";
import { safeSend } from "./send.js";
import { disconnectClient, endSession, stats } from "./clients.js";
import { enqueue, dequeue, totalQueued } from "./matchmaker.js";
import { attachPongHandler } from "./heartbeat.js";
import {
  checkRateLimit,
  isInCooldown,
  sendCooldownError,
  applyMessageTooLargeCooldown,
} from "./rateLimit.js";
import { handleBlock, handleUnblock, handleReport } from "./moderationActions.js";
import { formatWsError } from "./errors.js";

function getMessageType(msg) {
  return (msg.type || msg.action || msg.event || "").toString();
}

function isEssentialCommand(type) {
  return type === "stop" || type === "leave";
}

function parseAutoRequeue(value) {
  if (value === null || value === undefined) return true;
  const normalized = value.toLowerCase();
  return normalized !== "false" && normalized !== "0" && normalized !== "no";
}

export function registerWebSocket(wss) {
  wss.on("connection", (ws, req) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const country = (url.searchParams.get("country") || "all").toLowerCase();
    const gender = (url.searchParams.get("gender") || "all").toLowerCase();
    const autoRequeue = parseAutoRequeue(url.searchParams.get("autoRequeue"));

    const id = uuidv4();
    const now = Date.now();
    clients.set(id, {
      ws,
      country,
      gender,
      partnerId: null,
      sessionId: null,
      lastPongAt: now,
      isAlive: true,
      pingedOnce: false,
      cooldownUntil: 0,
      autoRequeue,
      disconnecting: false,
    });

    attachPongHandler(ws, id);
    safeSend(id, {
      type: "welcome",
      clientId: id,
      country,
      gender,
      autoRequeue,
      heartbeat: { intervalMs: HEARTBEAT_INTERVAL_MS, staleTimeoutMs: STALE_TIMEOUT_MS },
      stats: { ...stats(), waitingQueue: totalQueued() },
    });

    enqueue(id);

    ws.on("message", (data) => {
      const bytes = Buffer.isBuffer(data) ? data.length : Buffer.byteLength(data);
      if (bytes > MAX_WS_MESSAGE_BYTES) {
        applyMessageTooLargeCooldown(id);
        return;
      }

      let msg;
      try {
        msg = JSON.parse(data.toString("utf8"));
      } catch {
        safeSend(id, formatWsError("invalid_json"));
        return;
      }

      const c = clients.get(id);
      if (!c) return;

      c.lastPongAt = Date.now();
      c.isAlive = true;

      const t = getMessageType(msg);

      if (!isEssentialCommand(t) && isInCooldown(id)) {
        sendCooldownError(id);
        return;
      }

      if (t === "set_auto_requeue") {
        c.autoRequeue = Boolean(msg.enabled);
        safeSend(id, { type: "auto_requeue_updated", autoRequeue: c.autoRequeue });
        return;
      }

      if (
        t === "enqueue" ||
        t === "join" ||
        t === "start" ||
        t === "find" ||
        t === "queue" ||
        t === "reconnect" ||
        t === "search" ||
        t === "find_partner" ||
        t === "connect"
      ) {
        enqueue(id);
        return;
      }

      if (t === "stop" || t === "leave") {
        dequeue(id);
        endSession(id, "stopped");
        safeSend(id, { type: "stopped" });
        return;
      }

      if (t === "next" || t === "skip") {
        if (!checkRateLimit(id, "next")) return;
        dequeue(id);
        endSession(id, "next");
        enqueue(id);
        return;
      }

      if (t === "report") {
        const result = handleReport(id, msg.targetId, msg.reason);
        if (!result.ok) safeSend(id, formatWsError(result.error));
        return;
      }

      if (t === "block") {
        const result = handleBlock(id, msg.targetId);
        if (!result.ok) safeSend(id, formatWsError(result.error));
        return;
      }

      if (t === "unblock") {
        const result = handleUnblock(id, msg.targetId);
        if (!result.ok) safeSend(id, formatWsError(result.error));
        return;
      }

      const partnerId = c.partnerId;
      if (!partnerId) {
        safeSend(id, formatWsError("not_matched"));
        return;
      }

      const isDirectSignal = t === "offer" || t === "answer" || t === "ice-candidate";
      const isWrappedSignal =
        t === "signal" &&
        (msg.signalType === "offer" || msg.signalType === "answer" || msg.signalType === "ice-candidate");

      if (isDirectSignal || isWrappedSignal) {
        const signalType = isDirectSignal ? t : msg.signalType;
        const payload = isDirectSignal ? msg : msg.data;
        safeSend(partnerId, { type: "signal", signalType, data: payload });
        return;
      }

      if (t === "chat" || t === "message") {
        if (!checkRateLimit(id, "chat")) return;
        const text = (msg.text ?? msg.message ?? "").toString();
        if (!text) return;
        safeSend(partnerId, { type: "chat", text, at: Date.now() });
        return;
      }

      safeSend(id, formatWsError("unknown_message_type", { receivedType: t }));
    });

    ws.on("close", () => {
      disconnectClient(id, "disconnect");
    });

    ws.on("error", () => {
      disconnectClient(id, "error");
    });
  });
}
