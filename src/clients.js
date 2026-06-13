import { clients, sessions } from "./state.js";
import { safeSend } from "./send.js";
import { dequeue, enqueue } from "./matchmaker.js";
import { clearRateLimit } from "./rateLimit.js";
import { partnerDisconnectMessage } from "./errors.js";

export function endSession(clientId, reason) {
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
      const willRequeue = p.autoRequeue;
      safeSend(partnerId, {
        type: "partner_disconnected",
        reason: reason || "left",
        message: partnerDisconnectMessage(reason || "left"),
        autoRequeue: willRequeue,
        reconnecting: willRequeue,
      });
      if (willRequeue) {
        enqueue(partnerId);
      }
    }
  }
}

export function disconnectClient(clientId, reason) {
  const c = clients.get(clientId);
  if (!c || c.disconnecting) return;
  c.disconnecting = true;

  dequeue(clientId);
  endSession(clientId, reason);

  if (c.ws.readyState === c.ws.OPEN || c.ws.readyState === c.ws.CONNECTING) {
    try {
      c.ws.terminate();
    } catch {
      // socket may already be closing
    }
  }

  clients.delete(clientId);
  clearRateLimit(clientId);
}

export function stats() {
  const activeConnections = clients.size;
  return {
    activeConnections,
    usersOnline: activeConnections,
    activeSessions: sessions.size,
  };
}
