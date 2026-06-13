import WebSocket from "ws";

const ws1 = new WebSocket("ws://localhost:8083/api/ws?country=in&gender=male");
const ws2 = new WebSocket("ws://localhost:8083/api/ws?country=in&gender=male");
const events = { ws1: [], ws2: [] };

function attach(label, ws) {
  ws.on("message", (d) => {
    const m = JSON.parse(d);
    events[label].push(m.type);
    console.log(label, m.type, m.position ?? m.partnerId ?? "");
  });
}

attach("ws1", ws1);
attach("ws2", ws2);

setTimeout(async () => {
  const stats = await fetch("http://localhost:8083/api/stats").then((r) => r.json());
  console.log("stats", stats);
  console.log("events", events);
  ws1.close();
  ws2.close();
  process.exit(events.ws1.includes("matched") || events.ws2.includes("matched") ? 0 : 1);
}, 1500);
