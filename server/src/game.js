// Reglas de una sala. Sin red ni almacenamiento: recibe un estado y lo modifica.
import "../../words.js";
import "../../mascots.js";

const { CATEGORIES, PROMPTS } = globalThis;
const MASCOT_IDS = globalThis.MASCOTS.map((m) => m.id);

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 20;
export const DEBATE_MS = 120_000;
export const CLAIM_MS = 20_000;

export class GameError extends Error {}
const fail = (message) => { throw new GameError(message); };

const randomInt = (n) => {
  const limit = Math.floor(2 ** 32 / n) * n;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % n;
};
const pick = (arr) => arr[randomInt(arr.length)];
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const normalize = (s) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
const cleanText = (value, max) =>
  (typeof value === "string" ? value : "").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, max).trim();
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const maxImpostors = (count) => Math.max(1, Math.floor((count - 1) / 2));

export function newRoom(code, hostToken) {
  return {
    code,
    hostToken,               // solo sirve para que quien creó la sala entre como organizador
    hostId: null,
    hostAwaySince: null,
    options: { impostors: 1, rounds: 2, showHint: true, categories: Object.keys(CATEGORIES) },
    players: [],             // { id, token, name, score }
    game: null,
    gameNo: 0,
    step: 0,                 // cambia en cada avance; evita que un doble toque se salte un turno
    used: [],
    usedPrompts: [],         // preguntas ya salidas en esta sala; no se repiten hasta agotarlas
  };
}

const playing = (s) => !!s.game && s.game.phase !== "end";
const nameOf = (s, id) => s.players.find((p) => p.id === id)?.name ?? "Jugador";

// ---------- entrar y salir ----------
const freeMascots = (s) => MASCOT_IDS.filter((m) => !s.players.some((p) => p.mascot === m));

export function join(s, rawName, hostToken, wanted) {
  const name = cleanText(rawName, 20);
  if (!name) fail("Escribe tu nombre.");
  if (s.players.length >= MAX_PLAYERS) fail(`La sala está llena (${MAX_PLAYERS} jugadores).`);
  if (s.players.some((p) => normalize(p.name) === normalize(name))) fail(`Ya hay alguien que se llama ${name}.`);
  const player = { id: crypto.randomUUID().slice(0, 8), token: crypto.randomUUID(), name, score: 0 };
  // Si su mascota favorita está libre, la conserva; si no, le toca otra al azar.
  const free = freeMascots(s);
  player.mascot = free.includes(wanted) ? wanted : pick(free);
  s.players.push(player);
  if (s.hostToken && hostToken === s.hostToken) {
    s.hostId = player.id;
    s.hostToken = null;
  } else if (!s.hostId && !s.hostToken) {
    s.hostId = player.id;
  }
  return player;
}

export function leave(s, id, onlineIds) {
  if (!playing(s)) s.players = s.players.filter((p) => p.id !== id);
  if (s.hostId === id) {
    s.hostId = s.players.find((p) => p.id !== id && onlineIds.includes(p.id))?.id ?? (playing(s) ? id : null);
    s.hostAwaySince = null;
  }
}

// ---------- acciones ----------
const HOST_ACTIONS = new Set(["options", "kick", "start", "clues", "next", "debate", "timer", "moreRound",
  "vote", "closeVote", "revote", "reveal", "skipGuess", "lobby", "restart"]);
// Acciones que hacen avanzar la partida: solo valen si se enviaron viendo el paso actual.
const STEP_ACTIONS = new Set(["start", "clues", "next", "debate", "moreRound", "vote", "closeVote", "revote",
  "reveal", "skipGuess", "lobby", "cast", "guess"]);
const PHASES = {
  ready: ["reveal"], clues: ["reveal"], next: ["clues"], debate: ["clues"], timer: ["debate"],
  moreRound: ["debate", "tally", "between"], vote: ["debate"], cast: ["vote"], closeVote: ["vote"],
  revote: ["tally"], reveal: ["tally"], guess: ["guess"], skipGuess: ["guess"], lobby: ["end"],
  restart: ["reveal", "clues", "debate", "vote", "tally", "guess", "between"],
};

export function act(s, id, msg, now) {
  if (!s.players.some((p) => p.id === id)) fail("Ya no estás en esta sala.");
  const t = msg.t;
  if (t === "claimHost") {
    if (s.hostId === id) return;
    if (s.hostAwaySince === null || now - s.hostAwaySince < CLAIM_MS) fail("El organizador sigue conectado.");
    s.hostId = id;
    s.hostAwaySince = null;
    return;
  }
  if (!Object.hasOwn(handlers, t)) fail("Acción desconocida.");
  if (HOST_ACTIONS.has(t) && s.hostId !== id) fail("Solo el organizador puede hacer eso.");
  if (STEP_ACTIONS.has(t) && msg.step !== s.step) return;
  if (PHASES[t] && !PHASES[t].includes(s.game?.phase)) return;
  handlers[t](s, id, msg, now);
}

const enter = (s, phase) => { s.game.phase = phase; s.step++; };
const aliveImpostors = (g) => g.alive.filter((id) => g.impostors.includes(id));
const aliveCivilians = (g) => g.alive.filter((id) => !g.impostors.includes(id));

const handlers = {
  options(s, _id, msg) {
    if (playing(s)) return;
    const o = s.options;
    if (Number.isInteger(msg.impostors)) o.impostors = clamp(msg.impostors, 1, maxImpostors(s.players.length));
    if (Number.isInteger(msg.rounds)) o.rounds = clamp(msg.rounds, 1, 5);
    if (typeof msg.showHint === "boolean") o.showHint = msg.showHint;
    if (Array.isArray(msg.categories)) {
      const valid = Object.keys(CATEGORIES).filter((c) => msg.categories.includes(c));
      if (valid.length) o.categories = valid;
    }
  },

  mascot(s, id, msg) {
    if (playing(s) || !MASCOT_IDS.includes(msg.id)) return;
    const owner = s.players.find((p) => p.mascot === msg.id);
    if (owner && owner.id !== id) fail(`${owner.name} ya eligió esa mascota.`);
    s.players.find((p) => p.id === id).mascot = msg.id;
  },

  kick(s, id, msg) {
    if (playing(s) || msg.id === id) return;
    s.players = s.players.filter((p) => p.id !== msg.id);
  },

  start(s) {
    if (playing(s)) return;
    if (s.players.length < MIN_PLAYERS) fail(`Se necesitan al menos ${MIN_PLAYERS} jugadores.`);
    const members = s.players.map((p) => p.id);
    const category = pick(s.options.categories);
    const all = CATEGORIES[category];
    const fresh = all.filter((w) => !s.used.includes(w));
    const word = pick(fresh.length ? fresh : all);
    s.used = [...s.used, word].slice(-60);
    s.game = {
      no: ++s.gameNo,
      category,
      word,
      showHint: s.options.showHint,
      impostors: shuffle(members).slice(0, clamp(s.options.impostors, 1, maxImpostors(members.length))),
      members,
      alive: [...members],
      ready: [],
      round: 0,
      maxRounds: s.options.rounds,
      order: [],
      idx: 0,
      prompt: "",
      timer: { endsAt: null, left: DEBATE_MS },
      candidates: [],
      votes: {},
      tally: [],
      accused: null,
      message: "",
      result: null,
    };
    enter(s, "reveal");
  },

  ready(s, id) {
    const g = s.game;
    if (g.members.includes(id) && !g.ready.includes(id)) g.ready.push(id);
  },

  clues: startRound,

  next(s) {
    const g = s.game;
    if (g.idx + 1 < g.order.length) {
      g.idx++;
      newPrompt(s);
      s.step++;
    } else if (g.round < g.maxRounds) startRound(s);
    else startDebate(s);
  },

  debate: startDebate,

  timer(s, _id, _msg, now) {
    const timer = s.game.timer;
    if (timer.endsAt === null) {
      timer.endsAt = now + (timer.left > 0 ? timer.left : DEBATE_MS);
    } else {
      timer.left = Math.max(0, timer.endsAt - now);
      timer.endsAt = null;
      if (timer.left === 0) timer.left = DEBATE_MS;
    }
  },

  moreRound(s) {
    // Con un acusado único sin revelar no hay otra ronda: primero se revela su rol.
    if (s.game.phase === "tally" && s.game.accused) return;
    s.game.maxRounds = Math.max(s.game.maxRounds, s.game.round + 1);
    startRound(s);
  },

  vote(s) { startVote(s, [...s.game.alive]); },

  cast(s, id, msg) {
    const g = s.game;
    if (!g.alive.includes(id) || g.votes[id]) return;
    if (msg.id === id || !g.candidates.includes(msg.id)) return;
    g.votes[id] = msg.id;
    if (Object.keys(g.votes).length === g.alive.length) closeVote(s);
  },

  closeVote(s) {
    if (!Object.keys(s.game.votes).length) fail("Todavía no hay votos.");
    closeVote(s);
  },

  revote(s) {
    if (s.game.accused) return;
    startVote(s, leaders(s.game));
  },

  reveal(s) {
    const g = s.game;
    if (!g.accused) return;
    const name = nameOf(s, g.accused);
    g.alive = g.alive.filter((id) => id !== g.accused);
    if (g.impostors.includes(g.accused)) return enter(s, "guess");
    if (aliveImpostors(g).length >= aliveCivilians(g).length) {
      return finish(s, "impostors", `${name} era inocente y los impostores ya no pueden perder.`);
    }
    const left = aliveImpostors(g).length;
    g.message = `${name} era inocente. ${left === 1 ? "El impostor sigue" : `Siguen ${left} impostores`} entre ustedes.`;
    enter(s, "between");
  },

  guess(s, id, msg) {
    const g = s.game;
    if (id !== g.accused) return;
    const guess = cleanText(msg.text, 40);
    if (!guess) return caught(s, `${nameOf(s, id)} no supo la palabra.`);
    if (normalize(guess) === normalize(g.word)) {
      return finish(s, "impostors", `${nameOf(s, id)} adivinó la palabra y se salvó.`);
    }
    caught(s, `${nameOf(s, id)} dijo “${guess}” y falló.`);
  },

  skipGuess(s) { caught(s, `${nameOf(s, s.game.accused)} no supo la palabra.`); },

  lobby(s) {
    s.game = null;
    s.step++;
  },

  // Corta la partida sin dar puntos y empieza otra con los mismos jugadores y otra palabra.
  restart(s) {
    if (s.players.length < MIN_PLAYERS) fail(`Se necesitan al menos ${MIN_PLAYERS} jugadores.`);
    const word = s.game.word;
    s.game = null;
    handlers.start(s);
    s.game.previousWord = word;
  },
};

// Saca preguntas como de una baraja: ninguna se repite en la sala hasta que salen todas.
function newPrompt(s) {
  const g = s.game;
  s.usedPrompts ??= [];      // salas guardadas antes de que existiera el campo
  let fresh = PROMPTS.filter((p) => !s.usedPrompts.includes(p));
  if (!fresh.length) {
    s.usedPrompts = [];
    fresh = PROMPTS.filter((p) => p !== g.prompt);
  }
  g.prompt = pick(fresh);
  s.usedPrompts.push(g.prompt);
}

function startRound(s) {
  const g = s.game;
  g.round++;
  g.idx = 0;
  g.order = shuffle(g.alive);
  // El impostor no abre la primera ronda: no tendría ninguna pista que imitar.
  if (g.round === 1 && g.impostors.includes(g.order[0])) {
    const swap = g.order.findIndex((id) => !g.impostors.includes(id));
    [g.order[0], g.order[swap]] = [g.order[swap], g.order[0]];
  }
  newPrompt(s);
  enter(s, "clues");
}

function startDebate(s) {
  s.game.timer = { endsAt: null, left: DEBATE_MS };
  enter(s, "debate");
}

function startVote(s, candidates) {
  Object.assign(s.game, { candidates, votes: {}, tally: [], accused: null });
  enter(s, "vote");
}

const leaders = (g) => g.tally.filter(([, n]) => n === g.tally[0][1]).map(([id]) => id);

function closeVote(s) {
  const g = s.game;
  const count = (id) => Object.values(g.votes).filter((v) => v === id).length;
  g.tally = g.candidates.map((id) => [id, count(id)]).sort((a, b) => b[1] - a[1]);
  const top = leaders(g);
  g.accused = top.length === 1 ? top[0] : null;
  enter(s, "tally");
}

function caught(s, message) {
  const g = s.game;
  if (!aliveImpostors(g).length) return finish(s, "civilians", message);
  g.message = `${message} Todavía queda alguien fingiendo.`;
  enter(s, "between");
}

function finish(s, winner, detail) {
  const g = s.game;
  for (const p of s.players) {
    if (!g.members.includes(p.id)) continue;
    const isImpostor = g.impostors.includes(p.id);
    if (winner === "impostors" && isImpostor) p.score += 2;
    if (winner === "civilians" && !isImpostor) p.score += 1;
  }
  g.result = { winner, detail, word: g.word, impostors: g.impostors.map((id) => nameOf(s, id)),
    mascots: g.impostors.map((id) => s.players.find((p) => p.id === id)?.mascot) };
  enter(s, "end");
}

// ---------- lo que puede ver cada jugador ----------
export function viewFor(s, id, onlineIds, now) {
  const g = s.game;
  const view = {
    t: "state",
    now,
    code: s.code,
    step: s.step,
    you: id,
    host: s.hostId,
    claimAt: s.hostAwaySince === null ? null : s.hostAwaySince + CLAIM_MS,
    players: s.players.map((p) => ({ id: p.id, name: p.name, mascot: p.mascot, score: p.score, online: onlineIds.includes(p.id) })),
    options: s.options,
    maxImpostors: maxImpostors(s.players.length),
    phase: g?.phase ?? "lobby",
  };
  if (!g) return view;

  const member = g.members.includes(id);
  const impostor = g.impostors.includes(id);
  view.game = {
    no: g.no,
    member,
    alive: g.alive,
    note: !member ? null : impostor
      ? { impostor: true, category: g.showHint ? g.category : null }
      : { word: g.word, category: g.category },
  };
  const v = view.game;
  switch (g.phase) {
    case "reveal":
      v.ready = g.ready;
      v.members = g.members;
      v.previousWord = g.previousWord ?? null;
      break;
    case "clues":
      Object.assign(v, { round: g.round, maxRounds: g.maxRounds, order: g.order, idx: g.idx, prompt: g.prompt });
      break;
    case "debate":
      v.timer = g.timer;
      break;
    case "vote":
      Object.assign(v, { candidates: g.candidates, voted: Object.keys(g.votes), myVote: g.votes[id] ?? null });
      break;
    case "tally":
      Object.assign(v, { tally: g.tally, accused: g.accused });
      break;
    case "guess":
      v.accused = g.accused;
      break;
    case "between":
      v.message = g.message;
      break;
    case "end":
      v.result = g.result;
      break;
  }
  return view;
}
