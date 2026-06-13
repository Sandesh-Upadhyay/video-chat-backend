import { HEARTBEAT_INTERVAL_MS, STALE_TIMEOUT_MS } from "./config.js";
import { clients } from "./state.js";
import { disconnectClient } from "./clients.js";
import { sweepStaleQueues } from "./matchmaker.js";

/** @type {ReturnType<typeof setInterval>|null} */
let heartbeatTimer = null;

export function startHeartbeat() {
  if (heartbeatTimer) return heartbeatTimer;

  heartbeatTimer = setInterval(() => {
    const now = Date.now();
    const staleIds = [];

    sweepStaleQueues();

    for (const [id, c] of clients) {
      if (c.ws.readyState !== c.ws.OPEN) {
        staleIds.push(id);
        continue;
      }

      if (now - c.lastPongAt > STALE_TIMEOUT_MS) {
        staleIds.push(id);
        continue;
      }

      if (c.pingedOnce && !c.isAlive) {
        staleIds.push(id);
        continue;
      }

      c.pingedOnce = true;
      c.isAlive = false;
      try {
        c.ws.ping();
      } catch {
        staleIds.push(id);
      }
    }

    for (const id of staleIds) {
      disconnectClient(id, "stale");
    }
  }, HEARTBEAT_INTERVAL_MS);

  return heartbeatTimer;
}

export function stopHeartbeat() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}

export function attachPongHandler(ws, clientId) {
  ws.on("pong", () => {
    const c = clients.get(clientId);
    if (!c) return;
    c.lastPongAt = Date.now();
    c.isAlive = true;
  });
}
