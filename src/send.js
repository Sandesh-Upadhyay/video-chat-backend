import { clients } from "./state.js";

export function safeSend(clientId, payload) {
  const c = clients.get(clientId);
  if (!c) return;
  if (c.ws.readyState !== c.ws.OPEN) return;
  c.ws.send(JSON.stringify(payload));
}
