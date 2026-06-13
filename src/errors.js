export const ERRORS = {
  invalid_json: { message: "Message must be valid JSON.", retryable: true },
  not_matched: { message: "You are not in a chat session.", retryable: true },
  unknown_message_type: { message: "Unknown command.", retryable: false },
  rate_limited: { message: "Too many requests. Please wait.", retryable: true },
  cooldown_active: { message: "You are temporarily restricted. Please wait.", retryable: true },
  message_too_large: { message: "Message exceeds the 64 KB limit.", retryable: true },
  invalid_target: { message: "A valid target user is required.", retryable: false },
  missing_fields: { message: "Required fields are missing.", retryable: false },
  client_not_found: { message: "Client is not connected.", retryable: false },
  not_found: { message: "Endpoint not found.", retryable: false },
  internal_error: { message: "An unexpected error occurred.", retryable: true },
};

export const PARTNER_DISCONNECT_MESSAGES = {
  disconnect: "Your partner disconnected.",
  stale: "Your partner lost connection.",
  next: "Your partner skipped to someone else.",
  stopped: "Your partner ended the chat.",
  blocked: "Your partner blocked this session.",
  error: "Your partner's connection failed.",
  left: "Your partner left the chat.",
  shutdown: "The server is shutting down.",
};

export function partnerDisconnectMessage(reason) {
  return PARTNER_DISCONNECT_MESSAGES[reason] ?? PARTNER_DISCONNECT_MESSAGES.left;
}

export function formatWsError(code, extra = {}) {
  const entry = ERRORS[code] ?? { message: "Something went wrong.", retryable: false };
  return { type: "error", error: code, message: entry.message, retryable: entry.retryable, ...extra };
}

export function formatRestError(code, extra = {}) {
  const entry = ERRORS[code] ?? { message: "Something went wrong.", retryable: false };
  return { ok: false, error: code, message: entry.message, ...extra };
}
