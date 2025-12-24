import { WebSocketServer } from "ws";
import crypto from "crypto";

const PORT = process.env.PORT || 8080;
const TICK_RATE = 20; // server updates per second
const DT = 1 / TICK_RATE;

const WORLD = {
  width: 900,
  height: 600,
};

const SPEED = 220; // pixels / second

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function makeId() {
  // short-ish id
  return crypto.randomBytes(8).toString("hex");
}

const wss = new WebSocketServer({ port: PORT });
console.log(`WebSocket server running on ws://localhost:${PORT}`);

const players = new Map(); // id -> {id, name, x, y, vx, vy, inputs}
const sockets = new Map(); // ws -> playerId

function broadcast(obj) {
  const msg = JSON.stringify(obj);
  for (const ws of wss.clients) {
    if (ws.readyState === ws.OPEN) ws.send(msg);
  }
}

function safeSend(ws, obj) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

wss.on("connection", (ws) => {
  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    // First message should be "join"
    if (msg.type === "join") {
      const name = (msg.name ?? "").toString().trim().slice(0, 16) || "Player";
      const id = makeId();

      const spawnX = 50 + Math.random() * (WORLD.width - 100);
      const spawnY = 50 + Math.random() * (WORLD.height - 100);

      players.set(id, {
        id,
        name,
        x: spawnX,
        y: spawnY,
        vx: 0,
        vy: 0,
        inputs: { up: false, down: false, left: false, right: false },
      });

      sockets.set(ws, id);

      // Tell this client their id + world size
      safeSend(ws, { type: "welcome", id, world: WORLD });

      // Inform everyone a player joined (optional)
      broadcast({ type: "player_joined", id, name });

      return;
    }

    // Ignore other messages until joined
    const pid = sockets.get(ws);
    if (!pid) return;

    const p = players.get(pid);
    if (!p) return;

    if (msg.type === "input") {
      // input message: { up, down, left, right }
      const i = msg.inputs ?? {};
      p.inputs = {
        up: !!i.up,
        down: !!i.down,
        left: !!i.left,
        right: !!i.right,
      };
    }
  });

  ws.on("close", () => {
    const pid = sockets.get(ws);
    sockets.delete(ws);

    if (pid && players.has(pid)) {
      players.delete(pid);
      broadcast({ type: "player_left", id: pid });
    }
  });
});

// Game loop: apply inputs -> update positions -> broadcast state
setInterval(() => {
  for (const p of players.values()) {
    // Build velocity from inputs
    let dx = 0;
    let dy = 0;
    if (p.inputs.left) dx -= 1;
    if (p.inputs.right) dx += 1;
    if (p.inputs.up) dy -= 1;
    if (p.inputs.down) dy += 1;

    // Normalize diagonal so speed is consistent
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      dx /= len;
      dy /= len;
    }

    p.vx = dx * SPEED;
    p.vy = dy * SPEED;

    p.x = clamp(p.x + p.vx * DT, 0, WORLD.width);
    p.y = clamp(p.y + p.vy * DT, 0, WORLD.height);
  }

  // Send snapshot
  const snapshot = [];
  for (const p of players.values()) {
    snapshot.push({ id: p.id, name: p.name, x: p.x, y: p.y });
  }

  broadcast({ type: "state", players: snapshot });
}, 1000 / TICK_RATE);
