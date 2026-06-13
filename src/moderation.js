import { v4 as uuidv4 } from "uuid";
import { clients } from "./state.js";

/** @type {Array<{ id: string, reporterId: string, targetId: string, reason: string|null, at: number }>} */
export const reports = [];

/** @type {Map<string, Set<string>>} */
export const blocks = new Map();

export function isBlocked(aId, bId) {
  const aBlocks = blocks.get(aId);
  const bBlocks = blocks.get(bId);
  if (aBlocks?.has(bId)) return true;
  if (bBlocks?.has(aId)) return true;
  return false;
}

export function getBlockedIds(clientId) {
  const set = blocks.get(clientId);
  return set ? [...set] : [];
}

export function blockUser(blockerId, targetId) {
  let set = blocks.get(blockerId);
  if (!set) {
    set = new Set();
    blocks.set(blockerId, set);
  }
  set.add(targetId);
}

export function unblockUser(blockerId, targetId) {
  const set = blocks.get(blockerId);
  if (!set) return false;
  const removed = set.delete(targetId);
  if (set.size === 0) blocks.delete(blockerId);
  return removed;
}

export function createReport(reporterId, targetId, reason) {
  const report = {
    id: uuidv4(),
    reporterId,
    targetId,
    reason: reason ?? null,
    at: Date.now(),
  };
  reports.push(report);
  return report;
}

export function listReports(targetId) {
  if (targetId) return reports.filter((r) => r.targetId === targetId);
  return [...reports];
}

export function totalBlocksCount() {
  let count = 0;
  for (const set of blocks.values()) count += set.size;
  return count;
}

export function validateReporter(clientId) {
  return clients.has(clientId);
}
