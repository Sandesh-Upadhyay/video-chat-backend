import { COOLDOWN_MS, RATE_LIMITS } from "./config.js";
import { clients } from "./state.js";
import { safeSend } from "./send.js";
import { formatWsError } from "./errors.js";

/** @type {Map<string, Map<string, number[]>>} */
const actionTimestamps = new Map();

function getActionMap(clientId) {
  let map = actionTimestamps.get(clientId);
  if (!map) {
    map = new Map();
    actionTimestamps.set(clientId, map);
  }
  return map;
}

export function clearRateLimit(clientId) {
  actionTimestamps.delete(clientId);
}

function applyCooldown(clientId) {
  const c = clients.get(clientId);
  if (!c) return;
  c.cooldownUntil = Date.now() + COOLDOWN_MS;
}

export function sendRateLimitError(clientId, error) {
  const c = clients.get(clientId);
  const cooldownUntil = c?.cooldownUntil ?? Date.now() + COOLDOWN_MS;
  safeSend(
    clientId,
    formatWsError(error, {
      cooldownUntil,
      retryAfterMs: Math.max(0, cooldownUntil - Date.now()),
    }),
  );
}

export function isInCooldown(clientId) {
  const c = clients.get(clientId);
  if (!c) return false;
  return Date.now() < c.cooldownUntil;
}

/**
 * @param {string} clientId
 * @param {"next"|"chat"} action
 * @returns {boolean} true if allowed
 */
export function checkRateLimit(clientId, action) {
  const limit = RATE_LIMITS[action];
  if (!limit) return true;

  const now = Date.now();
  const map = getActionMap(clientId);
  let timestamps = map.get(action) ?? [];
  timestamps = timestamps.filter((t) => now - t < limit.windowMs);

  if (timestamps.length >= limit.max) {
    applyCooldown(clientId);
    sendRateLimitError(clientId, "rate_limited");
    return false;
  }

  timestamps.push(now);
  map.set(action, timestamps);
  return true;
}

export function applyMessageTooLargeCooldown(clientId) {
  applyCooldown(clientId);
  sendRateLimitError(clientId, "message_too_large");
}

export function sendCooldownError(clientId) {
  const c = clients.get(clientId);
  const cooldownUntil = c?.cooldownUntil ?? Date.now();
  safeSend(
    clientId,
    formatWsError("cooldown_active", {
      cooldownUntil,
      retryAfterMs: Math.max(0, cooldownUntil - Date.now()),
    }),
  );
}
