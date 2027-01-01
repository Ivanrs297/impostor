// ===== El Impostor — juego de pasar el celular =====

const STORAGE_KEY = "impostor:v1";

const state = {
  players: [],          // { name, score }
  impostors: 1,
  rounds: 2,
  showHint: true,
  categories: new Set(Object.keys(CATEGORIES)),
};

let game = null;

// ---------- utilidades ----------
const $ = (id) => document.getElementById(id);
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const normalize = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
const el = (tag, props = {}, children = []) => {
  const node = Object.assign(document.createElement(tag), props);
  children.forEach((c) => node.append(c));
  return node;
};

function show(screen) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  const active = $(`screen-${screen}`);
  active.classList.add("active");
  window.scrollTo(0, 0);
  placeRestart(screen, active);
  const heading = active.querySelector("h1, h2");
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({
    players: state.players,
    impostors: state.impostors,
    rounds: state.rounds,
    showHint: state.showHint,
    categories: [...state.categories],
  })); } catch { /* sin almacenamiento disponible */ }
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!data) return;
    state.players = data.players || [];
    state.players.forEach((p) => { p.mascot ??= freeMascot(state.players); });
    state.impostors = data.impostors || 1;
    state.rounds = data.rounds || 2;
    state.showHint = data.showHint ?? true;
    const cats = (data.categories || []).filter((c) => c in CATEGORIES);
    if (cats.length) state.categories = new Set(cats);
  } catch { /* ignorar */ }
}

const maxImpostors = () => Math.max(1, Math.floor((state.players.length - 1) / 2));

// ---------- mascotas ----------
const freeMascot = (players) => pick(MASCOTS.filter((m) => !players.some((p) => p.mascot === m.id)))?.id;

// players: todos; mine: la mascota actual. onpick recibe el id elegido.
let picker = null;
function openPicker(title, players, mine, onpick) {
  picker = { onpick };
  $("mascot-title").textContent = title;
  renderPicker(players, mine);
  if (!$("mascot-dialog").open) $("mascot-dialog").showModal();
}
function renderPicker(players, mine) {
  // Redibujar solo si algo cambió: así no se corta el desplazamiento con el dedo.
  const key = JSON.stringify([mine, players.map((p) => [p.name, p.mascot])]);
  if (key === picker.key) return;
  picker.key = key;
  const focused = document.activeElement?.id;
  $("mascot-grid").replaceChildren(...MASCOTS.map((m) => {
    const owner = m.id === mine ? null : players.find((p) => p.mascot === m.id);
    return el("button", {
      id: `mascot-${m.id}`, type: "button", disabled: !!owner, ariaPressed: String(m.id === mine),
      ariaLabel: owner ? `${m.name}, la tiene ${owner.name}` : m.name, title: owner ? `La tiene ${owner.name}` : m.name,
      onclick: () => picker.onpick(m.id),
    }, [mascot(m.id, m.id === mine ? "live" : "")]);
  }));
  if (focused?.startsWith("mascot-")) $(focused)?.focus({ preventScroll: true });
}
$("btn-close-mascot").onclick = () => $("mascot-dialog").close();

// ---------- configuración ----------
function renderSetup() {
  const list = $("player-list");
  list.innerHTML = "";
  state.players.forEach((p, i) => {
    const del = el("button", { type: "button", textContent: "×", ariaLabel: `Quitar a ${p.name}` });
    del.onclick = () => { state.players.splice(i, 1); clampImpostors(); save(); renderSetup(); };
    const pet = el("button", { type: "button", className: "pet", ariaLabel: `Cambiar la mascota de ${p.name}` }, [mascot(p.mascot)]);
    pet.onclick = () => openPicker(`Mascota de ${p.name}`, state.players, p.mascot, (id) => {
      p.mascot = id;
      save(); renderSetup(); renderPicker(state.players, id);
    });
    list.append(el("li", {}, [pet, el("span", { textContent: p.name }), del]));
  });

  const n = state.players.length;
  $("player-hint").textContent = n < 3 ? "Se necesitan al menos 3." : `${n} jugadores`;
  $("impostor-count").textContent = state.impostors;
  $("round-count").textContent = state.rounds;
  $("opt-hint").checked = state.showHint;

  const chips = $("category-list");
  chips.innerHTML = "";
  Object.keys(CATEGORIES).forEach((cat) => {
    const chip = el("button", { type: "button", className: "chip", ariaPressed: String(state.categories.has(cat)), textContent: cat });
    chip.onclick = () => {
      if (state.categories.has(cat)) {
        if (state.categories.size > 1) state.categories.delete(cat);
      } else state.categories.add(cat);
      save(); renderSetup();
      [...chips.children].find((c) => c.textContent === cat)?.focus();
    };
    chips.append(chip);
  });

  $("btn-start").disabled = n < 3;
  $("btn-start").textContent = n < 3
    ? `Falta${n === 2 ? "" : "n"} ${3 - n} jugador${n === 2 ? "" : "es"}`
    : "Empezar partida";

  const limits = { impostors: [state.impostors, maxImpostors()], rounds: [state.rounds, 5] };
  document.querySelectorAll("[data-step]").forEach((b) => {
    const [value, max] = limits[b.dataset.step];
    b.disabled = Number(b.dataset.delta) < 0 ? value <= 1 : value >= max;
  });
}

function clampImpostors() {
  state.impostors = Math.min(Math.max(1, state.impostors), maxImpostors());
}

$("add-player-form").onsubmit = (e) => {
  e.preventDefault();
  const input = $("player-name");
  const name = input.value.trim();
  if (!name) return;
  if (state.players.some((p) => normalize(p.name) === normalize(name))) {
    $("player-hint").textContent = `Ya hay alguien que se llama ${name}.`;
    input.select();
    return;
  }
  if (state.players.length >= MASCOTS.length) {
    $("player-hint").textContent = `Máximo ${MASCOTS.length} jugadores.`;
    return;
  }
  state.players.push({ name, score: 0, mascot: freeMascot(state.players) });
  input.value = "";
  input.focus();
  save(); renderSetup();
};

document.querySelectorAll("[data-step]").forEach((btn) => {
  btn.onclick = () => {
    const delta = Number(btn.dataset.delta);
    if (btn.dataset.step === "impostors") {
      state.impostors += delta;
      clampImpostors();
    } else {
      state.rounds = Math.min(5, Math.max(1, state.rounds + delta));
    }
    save(); renderSetup();
  };
});

$("opt-hint").onchange = (e) => { state.showHint = e.target.checked; save(); };
$("btn-rules").onclick = () => $("rules-dialog").showModal();
$("btn-close-rules").onclick = () => $("rules-dialog").close();
$("btn-start").onclick = () => startGame();
$("btn-single").onclick = () => { renderSetup(); show("setup"); };
$("btn-home").onclick = () => show("home");

// ---------- preguntas guía ----------
// Salen como de una baraja: ninguna se repite hasta que salen todas, también entre partidas.
const PROMPTS_KEY = "impostor:preguntas";
let usedPrompts = [];
try { usedPrompts = JSON.parse(localStorage.getItem(PROMPTS_KEY)) || []; } catch { /* sin almacenamiento */ }
let lastPrompt = null;

function nextPrompt() {
  let fresh = PROMPTS.filter((p) => !usedPrompts.includes(p));
  if (!fresh.length) {
    usedPrompts = [];
    fresh = PROMPTS.filter((p) => p !== lastPrompt);
  }
  lastPrompt = pick(fresh);
  usedPrompts.push(lastPrompt);
  try { localStorage.setItem(PROMPTS_KEY, JSON.stringify(usedPrompts)); } catch { /* sin almacenamiento */ }
  return lastPrompt;
}

// ---------- partida ----------
function startGame(previousWord = null) {
  const category = pick([...state.categories]);
  const words = CATEGORIES[category].filter((w) => w !== previousWord);
  const word = pick(words.length ? words : CATEGORIES[category]);
  const indices = state.players.map((_, i) => i);
  const impostors = new Set(shuffle(indices).slice(0, state.impostors));

  game = {
    category,
    word,
    impostors,
    alive: new Set(indices),
    revealOrder: indices,          // el reparto sigue el orden de la lista
    revealIdx: 0,
    clueOrder: [],
    round: 0,
    clueIdx: 0,
    votes: {},
    voters: [],
    voterIdx: 0,
    log: [],
    maxRounds: state.rounds,
    previousWord,
  };
  $("reveal-notice").hidden = !previousWord;
  $("reveal-notice").textContent = previousWord ? `Partida reiniciada. La palabra anterior era “${previousWord}”.` : "";
  showReveal();
}

// --- reiniciar ---
// Durante la partida se puede cortar y empezar otra con los mismos jugadores y otra palabra, sin puntos.
const PLAYING_SCREENS = ["reveal", "clues", "debate", "vote", "tally", "guess"];
const restartRow = el("div", { className: "actions" }, [
  el("button", { id: "btn-restart", type: "button", className: "btn link", textContent: "Reiniciar con otra palabra",
    onclick: restartGame }),
]);

function placeRestart(screen, section) {
  if (PLAYING_SCREENS.includes(screen)) section.append(restartRow);
  else restartRow.remove();
}

function restartGame() {
  if (!game || !confirm("¿Reiniciar la partida? Se elige otra palabra y otro impostor, y nadie gana puntos.")) return;
  stopTimer();
  startGame(game.word);
}

const aliveList = () => [...game.alive];
const aliveImpostors = () => aliveList().filter((i) => game.impostors.has(i));
const aliveCivilians = () => aliveList().filter((i) => !game.impostors.has(i));

// --- reparto ---
function showReveal() {
  const player = state.players[game.revealOrder[game.revealIdx]];
  const next = state.players[game.revealOrder[game.revealIdx + 1]];

  // La nota se queda vacía hasta que la tocan: no puede asomarse la palabra anterior.
  ["reveal-role", "reveal-word", "reveal-extra"].forEach((id) => { $(id).textContent = ""; });
  $("reveal-card").classList.remove("lifted");
  $("reveal-name").textContent = player.name;
  $("reveal-title").textContent = `Pásale el celular a ${player.name}`;
  $("btn-reveal-next").textContent = next ? `Ocultar y pasar a ${next.name}` : "Ocultar y empezar";
  $("btn-reveal-next").disabled = true;
  show("reveal");
}

$("reveal-card").onclick = () => {
  const card = $("reveal-card");
  if (card.classList.contains("lifted")) return;
  const isImpostor = game.impostors.has(game.revealOrder[game.revealIdx]);
  $("reveal-role").textContent = isImpostor ? "No tienes palabra" : "Tu palabra es";
  $("reveal-word").textContent = isImpostor ? "Eres el impostor" : game.word;
  $("reveal-extra").textContent = isImpostor && !state.showHint
    ? "Escucha y finge" : `Categoría: ${game.category}`;
  card.classList.add("lifted");
  $("reveal-title").textContent = "Que nadie más la vea";
  $("btn-reveal-next").disabled = false;
};

$("btn-reveal-next").onclick = () => {
  game.revealIdx++;
  if (game.revealIdx < game.revealOrder.length) showReveal();
  else startClueRound();
};

// --- pistas ---
function startClueRound() {
  game.round++;
  game.clueIdx = 0;
  // Orden aleatorio, pero evitando que el impostor abra la primera ronda.
  let order = shuffle(aliveList());
  if (game.round === 1 && game.impostors.has(order[0]) && aliveCivilians().length) {
    const swap = order.findIndex((i) => !game.impostors.has(i));
    [order[0], order[swap]] = [order[swap], order[0]];
  }
  game.clueOrder = order;
  showClue();
}

function showClue() {
  const idx = game.clueOrder[game.clueIdx];
  $("clue-round-label").textContent = `Ronda ${game.round} de ${game.maxRounds}`;
  $("clue-player").textContent = state.players[idx].name;
  $("clue-mascot").replaceChildren(mascot(state.players[idx].mascot, "live"));
  $("clue-prompt").textContent = nextPrompt();

  const isLastTurn = game.clueIdx === game.clueOrder.length - 1;
  $("btn-clue-next").textContent = isLastTurn
    ? (game.round >= game.maxRounds ? "Ir al debate" : "Siguiente ronda")
    : "Siguiente jugador";

  const ol = $("turn-order");
  ol.innerHTML = "";
  game.clueOrder.forEach((p, i) => {
    const cls = i < game.clueIdx ? "done" : i === game.clueIdx ? "current" : "";
    ol.append(el("li", { className: cls, textContent: state.players[p].name }));
  });
  show("clues");
  playSound("question");
}
$("clue-bar").append(soundButton("clue-sound"));

$("btn-clue-next").onclick = () => {
  game.clueIdx++;
  if (game.clueIdx < game.clueOrder.length) return showClue();
  if (game.round < game.maxRounds) return startClueRound();
  showDebate();
};
$("btn-skip-vote").onclick = showDebate;

// --- debate ---
let timerId = null;
let timeLeft = 120;

function renderTimer() {
  const m = Math.floor(timeLeft / 60);
  const s = String(timeLeft % 60).padStart(2, "0");
  $("timer").textContent = `${m}:${s}`;
  $("timer").classList.toggle("low", timeLeft <= 15);
}

function stopTimer() {
  clearInterval(timerId);
  timerId = null;
  $("btn-timer").textContent = "Iniciar tiempo";
}

function showDebate() {
  stopTimer();
  timeLeft = 120;
  renderTimer();
  show("debate");
}

$("btn-timer").onclick = () => {
  if (timerId) return stopTimer();
  if (timeLeft <= 0) timeLeft = 120;
  $("btn-timer").textContent = "Pausar";
  timerId = setInterval(() => {
    timeLeft--;
    renderTimer();
    if (timeLeft <= 0) {
      stopTimer();
      navigator.vibrate?.(400);
    }
  }, 1000);
};
$("btn-more-round").onclick = () => { stopTimer(); game.maxRounds = Math.max(game.maxRounds, game.round + 1); startClueRound(); };
$("btn-go-vote").onclick = () => { stopTimer(); startVote(aliveList()); };

// --- votación ---
function startVote(candidates) {
  game.votes = {};
  game.candidates = candidates;
  game.voters = shuffle(aliveList());
  game.voterIdx = 0;
  showVoter();
}

function showVoter() {
  const voter = game.voters[game.voterIdx];
  $("vote-title").textContent = `${state.players[voter].name}, vota`;
  $("vote-help").textContent = "¿Quién crees que es el impostor?";
  const box = $("vote-options");
  box.innerHTML = "";
  game.candidates
    .filter((c) => c !== voter)
    .forEach((c) => {
      const b = el("button", { className: "btn candidate" }, [mascot(state.players[c].mascot), state.players[c].name]);
      b.onclick = () => castVote(c);
      box.append(b);
    });
  show("vote");
}

function castVote(target) {
  game.votes[target] = (game.votes[target] || 0) + 1;
  game.voterIdx++;
  if (game.voterIdx < game.voters.length) {
    // Pantalla intermedia breve para pasar el celular sin que se vea el voto.
    $("vote-title").textContent = "Voto guardado";
    $("vote-help").textContent = "Pasa el celular a la siguiente persona.";
    $("vote-options").innerHTML = "";
    const next = el("button", {
      className: "btn primary",
      textContent: `Soy ${state.players[game.voters[game.voterIdx]].name}`,
    });
    next.onclick = showVoter;
    $("vote-options").append(next);
  } else {
    showTally();
  }
}

function showTally() {
  const entries = game.candidates
    .map((c) => [c, game.votes[c] || 0])
    .sort((a, b) => b[1] - a[1]);
  const top = entries[0][1];
  const leaders = entries.filter(([, v]) => v === top).map(([c]) => c);

  const list = $("tally-list");
  list.innerHTML = "";
  entries.forEach(([c, v]) => {
    list.append(el("li", { className: v === top ? "top" : "" }, [
      el("span", { textContent: state.players[c].name }),
      el("strong", { textContent: `${v} voto${v === 1 ? "" : "s"}` }),
    ]));
  });

  const actions = $("tally-actions");
  actions.innerHTML = "";

  if (leaders.length > 1) {
    $("tally-title").textContent = "Hay empate";
    const revote = el("button", { className: "btn primary", textContent: "Votar el desempate" });
    revote.onclick = () => startVote(leaders);
    const more = el("button", { className: "btn link", textContent: "Otra ronda de pistas" });
    more.onclick = () => { game.maxRounds = Math.max(game.maxRounds, game.round + 1); startClueRound(); };
    actions.append(revote, more);
  } else {
    const accused = leaders[0];
    $("tally-title").textContent = `Acusan a ${state.players[accused].name}`;
    const reveal = el("button", { className: "btn primary", textContent: "Revelar su rol" });
    reveal.onclick = () => revealAccused(accused);
    actions.append(reveal);
  }
  show("tally");
}

function revealAccused(accused) {
  game.alive.delete(accused);
  const name = state.players[accused].name;

  if (game.impostors.has(accused)) {
    game.log.push(`${name} era impostor`);
    game.lastCaught = accused;
    $("guess-name").textContent = name;
    $("guess-input").value = "";
    show("guess");
    return;
  }

  game.log.push(`${name} era inocente`);
  if (aliveImpostors().length >= aliveCivilians().length) {
    return endGame("impostors", `${name} era inocente. Los impostores ya son mayoría.`);
  }

  $("tally-title").textContent = `${name} era inocente`;
  $("tally-list").innerHTML = "";
  const actions = $("tally-actions");
  actions.innerHTML = "";
  const left = aliveImpostors().length;
  actions.append(el("p", {
    className: "lead",
    textContent: `${left === 1 ? "El impostor sigue" : `Siguen ${left} impostores`} entre ustedes.`,
  }));
  const cont = el("button", { className: "btn primary", textContent: "Otra ronda de pistas" });
  cont.onclick = () => { game.maxRounds = game.round + 1; startClueRound(); };
  actions.append(cont);
}

// --- adivinar palabra ---
$("btn-guess").onclick = () => {
  const guess = $("guess-input").value;
  if (!guess.trim()) return $("guess-input").focus();
  const name = state.players[game.lastCaught].name;
  if (normalize(guess) === normalize(game.word)) {
    return endGame("impostors", `¡${name} adivinó la palabra y se salvó!`);
  }
  afterCaught(`${name} dijo "${guess.trim()}"… y falló.`);
};
$("guess-input").onkeydown = (e) => { if (e.key === "Enter") $("btn-guess").click(); };
$("btn-guess-skip").onclick = () => afterCaught(`${state.players[game.lastCaught].name} no supo la palabra.`);

function afterCaught(msg) {
  if (aliveImpostors().length === 0) return endGame("civilians", msg);
  $("tally-title").textContent = "Atraparon a uno";
  $("tally-list").innerHTML = "";
  const actions = $("tally-actions");
  actions.innerHTML = "";
  actions.append(el("p", { className: "lead", textContent: `${msg} Pero aún queda impostor entre ustedes.` }));
  const cont = el("button", { className: "btn primary", textContent: "Otra ronda de pistas" });
  cont.onclick = () => { game.maxRounds = game.round + 1; startClueRound(); };
  actions.append(cont);
  show("tally");
}

// --- fin ---
function endGame(winner, detail) {
  state.players.forEach((p, i) => {
    if (winner === "impostors" && game.impostors.has(i)) p.score += 2;
    if (winner === "civilians" && !game.impostors.has(i)) p.score += 1;
  });
  save();

  const impostorWin = winner === "impostors";
  $("end-title").textContent = impostorWin
    ? (game.impostors.size > 1 ? "Ganan los impostores" : "Gana el impostor")
    : "Ganan los jugadores";
  $("end-detail").textContent = detail;
  $("end-role").textContent = game.impostors.size > 1 ? "Los impostores eran" : "El impostor era";
  $("end-word").textContent = game.word;
  $("end-impostors").textContent = [...game.impostors].map((i) => state.players[i].name).join(", ");

  const board = $("scoreboard");
  board.innerHTML = "";
  [...state.players]
    .sort((a, b) => b.score - a.score)
    .forEach((p) => board.append(el("li", {}, [
      el("span", { textContent: p.name }),
      el("strong", { textContent: `${p.score} punto${p.score === 1 ? "" : "s"}` }),
    ])));

  show("end");
}

$("btn-again").onclick = () => startGame();
$("btn-to-setup").onclick = () => { renderSetup(); show("setup"); };

// ---------- inicio ----------
load();
clampImpostors();
renderSetup();
