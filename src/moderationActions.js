import { clients } from "./state.js";
import { safeSend } from "./send.js";
import { endSession } from "./clients.js";
import { dequeue } from "./matchmaker.js";
import { blockUser, unblockUser, createReport } from "./moderation.js";

export function handleBlock(blockerId, targetId) {
  if (!targetId) return { ok: false, error: "invalid_target" };
  if (blockerId === targetId) return { ok: false, error: "invalid_target" };

  blockUser(blockerId, targetId);

  const c = clients.get(blockerId);
  if (c?.partnerId === targetId) {
    endSession(blockerId, "blocked");
  }
  dequeue(blockerId);

  safeSend(blockerId, { type: "blocked", targetId });
  return { ok: true, blocked: true, targetId };
}

export function handleUnblock(blockerId, targetId) {
  if (!targetId) return { ok: false, error: "invalid_target" };

  const removed = unblockUser(blockerId, targetId);
  if (clients.has(blockerId)) {
    safeSend(blockerId, { type: "unblocked", targetId });
  }
  return { ok: true, blocked: false, targetId, removed };
}

export function handleReport(reporterId, targetId, reason) {
  if (!targetId) return { ok: false, error: "invalid_target" };

  const report = createReport(reporterId, targetId, reason);
  if (clients.has(reporterId)) {
    safeSend(reporterId, { type: "reported", reportId: report.id, targetId });
  }
  return { ok: true, reportId: report.id, targetId };
}
