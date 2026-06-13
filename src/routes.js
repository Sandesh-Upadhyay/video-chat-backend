import { clients } from "./state.js";
import { stats as clientStats } from "./clients.js";
import { totalQueued } from "./matchmaker.js";
import { getBlockedIds, listReports, reports, totalBlocksCount } from "./moderation.js";
import { handleBlock, handleUnblock, handleReport } from "./moderationActions.js";
import { formatRestError } from "./errors.js";

const startedAt = Date.now();

function apiWelcome(req, res) {
  res.json({
    message: "Welcome to the RandomTalk backend API.",
    endpoints: {
      health: "/api/health",
      stats: "/api/stats",
      websocket: "/api/ws",
    },
  });
}

export function registerRoutes(app) {
  app.get("/", apiWelcome);
  app.get("/api", apiWelcome);
  app.get("/api/", apiWelcome);

  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      uptime: Math.floor((Date.now() - startedAt) / 1000),
      connections: clients.size,
    });
  });

  app.get("/api/stats", (req, res) => {
    const base = clientStats();
    res.json({
      ...base,
      usersOnline: base.usersOnline ?? base.activeConnections,
      waitingQueue: totalQueued(),
      reportsCount: reports.length,
      blocksCount: totalBlocksCount(),
    });
  });

  app.post("/api/report", (req, res) => {
    const { clientId, targetId, reason } = req.body ?? {};
    if (!clientId || !targetId) {
      return res.status(400).json(formatRestError("missing_fields"));
    }
    if (!clients.has(clientId)) {
      return res.status(404).json(formatRestError("client_not_found"));
    }

    const result = handleReport(clientId, targetId, reason);
    if (!result.ok) return res.status(400).json(formatRestError(result.error));
    return res.json(result);
  });

  app.post("/api/block", (req, res) => {
    const { clientId, targetId } = req.body ?? {};
    if (!clientId || !targetId) {
      return res.status(400).json(formatRestError("missing_fields"));
    }
    if (!clients.has(clientId)) {
      return res.status(404).json(formatRestError("client_not_found"));
    }

    const result = handleBlock(clientId, targetId);
    if (!result.ok) return res.status(400).json(formatRestError(result.error));
    return res.json(result);
  });

  app.delete("/api/block", (req, res) => {
    const { clientId, targetId } = req.body ?? {};
    if (!clientId || !targetId) {
      return res.status(400).json(formatRestError("missing_fields"));
    }

    const result = handleUnblock(clientId, targetId);
    if (!result.ok) return res.status(400).json(formatRestError(result.error));
    return res.json(result);
  });

  app.get("/api/blocks/:clientId", (req, res) => {
    const { clientId } = req.params;
    res.json({ clientId, blockedIds: getBlockedIds(clientId) });
  });

  app.get("/api/reports", (req, res) => {
    const targetId = req.query.targetId?.toString();
    res.json({ reports: listReports(targetId) });
  });
}
