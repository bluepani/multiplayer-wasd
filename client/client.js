const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const nameInput = document.getElementById("name");
const serverInput = document.getElementById("server");
const joinBtn = document.getElementById("join");
const statusEl = document.getElementById("status");

let ws = null;
let myId = null;
let world = { width: canvas.width, height: canvas.height };

const players = new Map(); // id -> {id, name, x, y}
const keys = new Set();

function setStatus(s) {
  statusEl.textContent = s;
}

function connect() {
  const url = serverInput.value.trim();
  const name = nameInput.value.trim() || "Player";

  if (!url.startsWith("ws://") && !url.startsWith("wss://")) {
    alert("Server must start with ws:// or wss://");
    return;
  }

  ws = new WebSocket(url);

  ws.addEventListener("open", () => {
    setStatus(`Connected. Joining as "${name}"...`);
    ws.send(JSON.stringify({ type: "join", name }));
  });

  ws.addEventListener("message", (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }

    if (msg.type === "welcome") {
      myId = msg.id;
      world = msg.world ?? world;

      // Resize canvas to server world (optional)
      canvas.width = world.width;
      canvas.height = world.height;

      setStatus(`Joined as "${name}". Your id: ${myId.slice(0, 6)}...`);
      return;
    }

    if (msg.type === "state") {
      // Replace all players snapshot
      players.clear();
      for (const p of msg.players ?? []) {
        players.set(p.id, p);
      }
      return;
    }

    if (msg.type === "player_left") {
      players.delete(msg.id);
      return;
    }
  });

  ws.addEventListener("close", () => {
    setStatus("Disconnected.");
    ws = null;
    myId = null;
    players.clear();
  });

  ws.addEventListener("error", () => {
    setStatus("Connection error (check server URL / CORS isn’t a thing for WS, but server must be running).");
  });
}

function currentInputs() {
  return {
    up: keys.has("KeyW"),
    down: keys.has("KeyS"),
    left: keys.has("KeyA"),
    right: keys.has("KeyD"),
  };
}

let lastSent = "";
function sendInputs() {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  if (!myId) return;

  const inputs = currentInputs();
  const packed = JSON.stringify(inputs);

  // Only send when changed (reduces spam)
  if (packed !== lastSent) {
    lastSent = packed;
    ws.send(JSON.stringify({ type: "input", inputs }));
  }
}

window.addEventListener("keydown", (e) => {
  if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
    keys.add(e.code);
    sendInputs();
    e.preventDefault();
  }
});

window.addEventListener("keyup", (e) => {
  if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(e.code)) {
    keys.delete(e.code);
    sendInputs();
    e.preventDefault();
  }
});

joinBtn.addEventListener("click", () => {
  if (ws && ws.readyState === WebSocket.OPEN) return;
  connect();
});

function draw() {
  // background
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // border
  ctx.strokeStyle = "#333";
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, canvas.width, canvas.height);

  // draw players
  for (const p of players.values()) {
    const isMe = p.id === myId;

    // player body
    ctx.fillStyle = isMe ? "#4ade80" : "#60a5fa";
    ctx.fillRect(p.x - 10, p.y - 10, 20, 20);

    // name tag
    ctx.font = "12px system-ui";
    ctx.textAlign = "center";
    ctx.fillStyle = "#ddd";
    ctx.fillText(p.name, p.x, p.y - 16);
  }

  requestAnimationFrame(draw);
}

// send inputs a few times a second too (helps if key events missed)
setInterval(sendInputs, 50);

draw();
