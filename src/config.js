export const HEARTBEAT_INTERVAL_MS = 30_000;
export const STALE_TIMEOUT_MS = 60_000;
export const MAX_WS_MESSAGE_BYTES = 64 * 1024;
export const COOLDOWN_MS = 15_000;

export const RATE_LIMITS = {
  next: { max: 5, windowMs: 10_000 },
  chat: { max: 10, windowMs: 5_000 },
};
