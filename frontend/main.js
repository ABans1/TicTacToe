import { Client, Socket } from "https://esm.sh/@heroiclabs/nakama-js@2.8.0";

const OP_CODES = {
  START: 1,
  MOVE: 2,
  STATE: 10,
  ERROR: 11,
  END: 12
};

const config = {
  host: "127.0.0.1",
  port: "7350",
  ssl: false,
  serverKey: "defaultkey"
};

let client;
let socket;
let session;
let match;
let user;
let board = ["", "", "", "", "", "", "", "", ""];
let players = [];
let currentTurn = "";
let winner = "";
let status = "Disconnected";

const ui = {
  username: document.getElementById("username"),
  symbol: document.getElementById("symbol"),
  matchId: document.getElementById("match-id"),
  status: document.getElementById("status"),
  turn: document.getElementById("turn"),
  winner: document.getElementById("winner"),
  board: document.getElementById("board"),
  message: document.getElementById("message"),
  list: document.getElementById("match-list"),
  manualMatchId: document.getElementById("manual-match-id"),
  connectBtn: document.getElementById("connect-btn"),
  createBtn: document.getElementById("create-btn"),
  listBtn: document.getElementById("list-btn"),
  autoBtn: document.getElementById("auto-btn"),
  joinBtn: document.getElementById("join-btn")
};

function getOrCreateDeviceId() {
  const existing = localStorage.getItem("ttt-device-id");
  if (existing) return existing;
  const generated = `web-${crypto.randomUUID()}`;
  localStorage.setItem("ttt-device-id", generated);
  return generated;
}

function getOrCreateUsername() {
  const existing = localStorage.getItem("ttt-username");
  if (existing) return existing;
  const generated = `player-${Math.floor(Math.random() * 10000)}`;
  localStorage.setItem("ttt-username", generated);
  return generated;
}

function selfPlayer() {
  return players.find((p) => p.sessionId === socket?.sessionId);
}

function setMessage(text) {
  ui.message.textContent = text;
}

function setButtonsConnected(connected) {
  ui.createBtn.disabled = !connected;
  ui.listBtn.disabled = !connected;
  ui.autoBtn.disabled = !connected;
  ui.joinBtn.disabled = !connected;
}

function renderBoard() {
  ui.board.innerHTML = "";
  for (let i = 0; i < 9; i++) {
    const button = document.createElement("button");
    button.className = "cell";
    button.textContent = board[i];
    button.disabled = !canPlayCell(i);
    button.addEventListener("click", () => playCell(i));
    ui.board.appendChild(button);
  }
}

function canPlayCell(index) {
  if (!match) return false;
  if (status !== "active") return false;
  if (board[index]) return false;
  const me = selfPlayer();
  if (!me) return false;
  return me.symbol === currentTurn;
}

function updateStatus() {
  const me = selfPlayer();
  ui.username.textContent = user?.username || "-";
  ui.symbol.textContent = me?.symbol || "-";
  ui.matchId.textContent = match?.match_id || "-";
  ui.status.textContent = status;
  ui.turn.textContent = currentTurn || "-";
  ui.winner.textContent = winner || "-";
}

function applyServerState(payload) {
  board = payload.board || board;
  players = payload.players || players;
  currentTurn = payload.currentTurn || "";
  winner = payload.winner || "";
  status = payload.status || status;
  updateStatus();
  renderBoard();

  if (status === "finished") {
    if (winner === "draw") setMessage("Game ended in a draw.");
    else if (winner === "abandoned") setMessage("Opponent disconnected.");
    else setMessage(`Winner: ${winner}`);
  } else if (status === "active") {
    setMessage(`Live match. ${currentTurn}'s turn.`);
  } else {
    setMessage("Waiting for opponent...");
  }
}

async function connect() {
  try {
    client = new Client(config.serverKey, config.host, config.port, config.ssl);
    const deviceId = getOrCreateDeviceId();
    const username = getOrCreateUsername();
    session = await client.authenticateDevice(deviceId, username, true);

    socket = client.createSocket(config.ssl, false);
    await socket.connect(session, true);

    user = { username };
    status = "Connected";
    setButtonsConnected(true);
    updateStatus();
    renderBoard();

    socket.onmatchdata = (message) => {
      const payload = JSON.parse(new TextDecoder().decode(message.data));
      if (
        message.op_code === OP_CODES.START ||
        message.op_code === OP_CODES.STATE ||
        message.op_code === OP_CODES.END
      ) {
        applyServerState(payload);
      } else if (message.op_code === OP_CODES.ERROR) {
        setMessage(payload.error || "Server rejected request.");
      }
    };

    socket.onmatchmakermatched = async (matched) => {
      setMessage("Match found. Joining authoritative room...");
      await joinMatch(matched.match_id);
    };

    socket.ondisconnect = () => {
      status = "Disconnected";
      setButtonsConnected(false);
      updateStatus();
      setMessage("Socket disconnected.");
    };

    setMessage("Connected to Nakama.");
  } catch (err) {
    console.error(err);
    setMessage(`Connect failed: ${err.message || err}`);
  }
}

async function createRoom() {
  try {
    const response = await client.rpc(session, "create_tictactoe_match", "{}");
    const data = JSON.parse(response.payload);
    await joinMatch(data.matchId);
  } catch (err) {
    console.error(err);
    setMessage(`Create room failed: ${err.message || err}`);
  }
}

async function discoverRooms() {
  try {
    const response = await client.rpc(session, "list_tictactoe_matches", "{}");
    const data = JSON.parse(response.payload);
    renderRoomList(data.matches || []);
  } catch (err) {
    console.error(err);
    setMessage(`Discover failed: ${err.message || err}`);
  }
}

function renderRoomList(matches) {
  ui.list.innerHTML = "";
  if (matches.length === 0) {
    const li = document.createElement("li");
    li.textContent = "No open rooms found.";
    ui.list.appendChild(li);
    return;
  }

  matches.forEach((m) => {
    const li = document.createElement("li");
    const meta = document.createElement("span");
    meta.textContent = `${m.matchId} (${m.size}/2)`;
    const join = document.createElement("button");
    join.textContent = "Join";
    join.addEventListener("click", () => joinMatch(m.matchId));
    li.appendChild(meta);
    li.appendChild(join);
    ui.list.appendChild(li);
  });
}

async function autoMatchmake() {
  try {
    await socket.addMatchmaker(
      "*",
      2,
      2,
      { mode: "tictactoe" },
      { mode: "tictactoe" }
    );
    setMessage("Matchmaking started. Waiting for another player...");
  } catch (err) {
    console.error(err);
    setMessage(`Matchmaking failed: ${err.message || err}`);
  }
}

async function joinMatch(matchId) {
  if (!matchId) return;
  try {
    match = await socket.joinMatch(matchId);
    status = "waiting";
    board = ["", "", "", "", "", "", "", "", ""];
    players = [];
    currentTurn = "";
    winner = "";
    updateStatus();
    renderBoard();
    setMessage("Joined room. Waiting for server state...");
  } catch (err) {
    console.error(err);
    setMessage(`Join failed: ${err.message || err}`);
  }
}

async function playCell(index) {
  if (!match) return;
  try {
    await socket.sendMatchState(match.match_id, OP_CODES.MOVE, JSON.stringify({ index }));
  } catch (err) {
    console.error(err);
    setMessage(`Move failed: ${err.message || err}`);
  }
}

ui.connectBtn.addEventListener("click", connect);
ui.createBtn.addEventListener("click", createRoom);
ui.listBtn.addEventListener("click", discoverRooms);
ui.autoBtn.addEventListener("click", autoMatchmake);
ui.joinBtn.addEventListener("click", () => joinMatch(ui.manualMatchId.value.trim()));

renderBoard();
