var OpCode = {
  START: 1,
  MOVE: 2,
  STATE: 10,
  ERROR: 11,
  END: 12
};

var SYMBOLS = ["X", "O"];

function InitModule(ctx, logger, nk, initializer) {
  initializer.registerMatch("tic_tac_toe", {
    matchInit: matchInit,
    matchJoinAttempt: matchJoinAttempt,
    matchJoin: matchJoin,
    matchLeave: matchLeave,
    matchLoop: matchLoop,
    matchTerminate: matchTerminate,
    matchSignal: matchSignal
  });

  initializer.registerRpc("create_tictactoe_match", rpcCreateMatch);
  initializer.registerRpc("list_tictactoe_matches", rpcListMatches);
  initializer.registerMatchmakerMatched(matchmakerMatched);

  logger.info("Tic-Tac-Toe module loaded.");
}

function createInitialState() {
  return {
    board: ["", "", "", "", "", "", "", "", ""],
    players: [],
    presences: {},
    currentTurn: "",
    winner: "",
    status: "waiting",
    winningLine: [],
    moveCount: 0
  };
}

function publicState(state) {
  return {
    board: state.board,
    players: state.players,
    currentTurn: state.currentTurn,
    winner: state.winner,
    status: state.status,
    winningLine: state.winningLine,
    moveCount: state.moveCount
  };
}

function winnerFor(board) {
  var lines = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6]
  ];

  for (var i = 0; i < lines.length; i++) {
    var a = lines[i][0];
    var b = lines[i][1];
    var c = lines[i][2];
    if (board[a] && board[a] === board[b] && board[b] === board[c]) {
      return { winner: board[a], line: lines[i] };
    }
  }
  return { winner: "", line: [] };
}

function sendFullState(dispatcher, state) {
  dispatcher.broadcastMessage(OpCode.STATE, JSON.stringify(publicState(state)));
}

function findPlayerByPresence(state, presence) {
  for (var i = 0; i < state.players.length; i++) {
    if (state.players[i].sessionId === presence.sessionId) {
      return state.players[i];
    }
  }
  return null;
}

function newPlayer(presence, symbol) {
  return {
    userId: presence.userId,
    sessionId: presence.sessionId,
    username: presence.username || "player",
    symbol: symbol
  };
}

function reject(dispatcher, presence, message) {
  dispatcher.broadcastMessage(OpCode.ERROR, JSON.stringify({ error: message }), [presence], null, true);
}

function matchInit(_ctx, _logger, _nk, params) {
  var state = createInitialState();
  var label = "tictactoe.waiting";
  var tickRate = 10;

  if (params && params.seedPlayers && params.seedPlayers.length === 2) {
    state.status = "active";
  }

  return {
    state: state,
    tickRate: tickRate,
    label: label
  };
}

function matchJoinAttempt(_ctx, _logger, _nk, dispatcher, tick, state, presence, metadata) {
  if (state.status !== "waiting" && !state.presences[presence.sessionId]) {
    return {
      state: state,
      accept: false,
      rejectMessage: "Match already started."
    };
  }

  if (state.players.length >= 2 && !state.presences[presence.sessionId]) {
    return {
      state: state,
      accept: false,
      rejectMessage: "Match is full."
    };
  }

  return { state: state, accept: true };
}

function matchJoin(_ctx, logger, _nk, dispatcher, tick, state, presences) {
  for (var i = 0; i < presences.length; i++) {
    var presence = presences[i];
    state.presences[presence.sessionId] = presence;

    if (!findPlayerByPresence(state, presence) && state.players.length < 2) {
      var symbol = SYMBOLS[state.players.length];
      state.players.push(newPlayer(presence, symbol));
    }
  }

  if (state.players.length === 2 && state.status === "waiting") {
    state.currentTurn = state.players[0].symbol;
    state.status = "active";
    dispatcher.broadcastMessage(OpCode.START, JSON.stringify(publicState(state)));
  } else {
    sendFullState(dispatcher, state);
  }

  logger.debug("Players in match: %v", state.players.length);
  return { state: state };
}

function matchLeave(_ctx, _logger, _nk, dispatcher, tick, state, presences) {
  for (var i = 0; i < presences.length; i++) {
    var presence = presences[i];
    delete state.presences[presence.sessionId];
  }

  if (state.status === "active") {
    state.status = "finished";
    state.winner = "abandoned";
    dispatcher.broadcastMessage(OpCode.END, JSON.stringify(publicState(state)));
  }

  if (Object.keys(state.presences).length === 0) {
    return null;
  }

  return { state: state };
}

function matchLoop(_ctx, _logger, _nk, dispatcher, tick, state, messages) {
  for (var i = 0; i < messages.length; i++) {
    var message = messages[i];

    if (message.opCode !== OpCode.MOVE) {
      continue;
    }

    if (state.status !== "active") {
      reject(dispatcher, message.sender, "Match is not active.");
      continue;
    }

    var senderPlayer = findPlayerByPresence(state, message.sender);
    if (!senderPlayer) {
      reject(dispatcher, message.sender, "Player not part of this match.");
      continue;
    }

    if (senderPlayer.symbol !== state.currentTurn) {
      reject(dispatcher, message.sender, "Not your turn.");
      continue;
    }

    var payload;
    try {
      payload = JSON.parse(message.data);
    } catch (e) {
      reject(dispatcher, message.sender, "Invalid move payload.");
      continue;
    }

    var index = payload && payload.index;
    if (typeof index !== "number" || index < 0 || index > 8 || index % 1 !== 0) {
      reject(dispatcher, message.sender, "Move must target a valid board cell.");
      continue;
    }

    if (state.board[index] !== "") {
      reject(dispatcher, message.sender, "Cell already occupied.");
      continue;
    }

    state.board[index] = senderPlayer.symbol;
    state.moveCount += 1;

    var winnerResult = winnerFor(state.board);
    if (winnerResult.winner) {
      state.status = "finished";
      state.winner = winnerResult.winner;
      state.winningLine = winnerResult.line;
      dispatcher.broadcastMessage(OpCode.END, JSON.stringify(publicState(state)));
      continue;
    }

    if (state.moveCount === 9) {
      state.status = "finished";
      state.winner = "draw";
      dispatcher.broadcastMessage(OpCode.END, JSON.stringify(publicState(state)));
      continue;
    }

    state.currentTurn = senderPlayer.symbol === "X" ? "O" : "X";
    sendFullState(dispatcher, state);
  }

  return { state: state };
}

function matchTerminate(_ctx, _logger, _nk, dispatcher, tick, state, graceSeconds) {
  dispatcher.broadcastMessage(OpCode.END, JSON.stringify({ message: "Server shutting down." }));
  return { state: state };
}

function matchSignal(_ctx, _logger, _nk, dispatcher, tick, state, data) {
  return { state: state, data: "signal-received" };
}

function rpcCreateMatch(ctx, logger, nk, payload) {
  var matchId = nk.matchCreate("tic_tac_toe", {});
  return JSON.stringify({ matchId: matchId });
}

function rpcListMatches(ctx, logger, nk, payload) {
  var matches = nk.matchList(20, true, "tictactoe.waiting", 0, 2, "");
  var data = [];
  for (var i = 0; i < matches.length; i++) {
    data.push({
      matchId: matches[i].matchId,
      size: matches[i].size
    });
  }
  return JSON.stringify({ matches: data });
}

function matchmakerMatched(ctx, logger, nk, entries) {
  var matchId = nk.matchCreate("tic_tac_toe", {});
  logger.info("Created authoritative match from matchmaker: %v", matchId);
  return matchId;
}
