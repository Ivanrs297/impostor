// ===== Salas: cada jugador en su celular, sincronizados por el servidor (server/) =====

const SALAS_URL = ["localhost", "127.0.0.1"].includes(location.hostname)
  ? "http://127.0.0.1:8787"
  : "https://impostor-salas.ivanrs297.workers.dev";

const MAX_RETRIES = 12;

const room = {
  code: null,
  ws: null,
  view: null,
  pending: null,       // mensaje de entrada que espera a que abra la conexión
  joined: false,
  retry: 0,
  retryId: null,
  clockOffset: 0,
  noteOpen: false,
  shownStep: null,
  wakeLock: null,
};

// ---------- utilidades ----------
const memory = {};
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return memory[key] ?? null; } },
  set(key, value) { memory[key] = value; try { localStorage.setItem(key, value); } catch { /* sin almacenamiento */ } },
  remove(key) { delete memory[key]; try { localStorage.removeItem(key); } catch { /* sin almacenamiento */ } },
};
const tokenKey = () => `impostor:sala:${room.code}`;
const roomLink = () => `${location.origin}${location.pathname}?sala=${room.code}`;

const h = (tag, props, ...kids) => el(tag, props ?? {}, kids.flat().filter((k) => k !== null && k !== undefined && k !== false));
const button = (id, text, className, onclick, more = {}) => h("button", { id, type: "button", className: `btn ${className}`, onclick, ...more }, text);
const actions = (...kids) => h("div", { className: "actions" }, ...kids);

let toastId = null;
function toast(message) {
  $("toast").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toastId);
  toastId = setTimeout(() => { $("toast").hidden = true; }, 4000);
}

function send(t, extra = {}) {
  if (room.ws?.readyState !== WebSocket.OPEN) return toast("Sin conexión. Reconectando…");
  room.ws.send(JSON.stringify({ t, step: room.view?.step, ...extra }));
}

// ---------- conexión ----------
function connect() {
  clearTimeout(room.retryId);
  closeSocket();
  const ws = new WebSocket(`${SALAS_URL.replace(/^http/, "ws")}/salas/${room.code}`);
  room.ws = ws;
  let lastSeen = Date.now();

  // Un celular bloqueado puede dejar la conexión muerta sin avisar.
  ws.beat = setInterval(() => {
    if (Date.now() - lastSeen > 70000) return lost();
    if (ws.readyState === WebSocket.OPEN) ws.send("ping");
  }, 30000);

  ws.onopen = () => {
    const token = store.get(tokenKey());
    const first = token ? { t: "rejoin", token } : room.pending;
    if (first) ws.send(JSON.stringify(first));
  };
  ws.onmessage = ({ data }) => {
    lastSeen = Date.now();
    if (data !== "pong") receive(JSON.parse(data));
  };
  ws.onclose = ({ code }) => {
    if (room.ws !== ws) return;
    if (code === 4001) return exit("Abriste la sala en otra pestaña.");
    if (code === 4003) { store.remove(tokenKey()); return exit("El organizador te quitó de la sala."); }
    if (code === 4000 || code === 4004) return;
    if (code === 4005) return closeSocket(); // tardó en poner su nombre: se conecta al enviarlo
    lost();
  };

  function lost() {
    if (room.ws !== ws) return;
    closeSocket();
    // En segundo plano no insiste: se reconecta al volver a la página.
    if (document.visibilityState === "visible" && room.retry < MAX_RETRIES) {
      room.retryId = setTimeout(connect, Math.min(30000, 700 * 2 ** room.retry++));
    }
    if (room.view) renderRoom();
  }
}

function closeSocket() {
  const ws = room.ws;
  room.ws = null;
  if (!ws) return;
  clearInterval(ws.beat);
  ws.close();
}

function receive(msg) {
  switch (msg.t) {
    case "welcome":
      store.set(tokenKey(), msg.token);
      room.pending = null;
      room.joined = true;
      keepAwake();
      break;
    case "state":
      room.retry = 0;
      room.clockOffset = msg.now - Date.now();
      room.view = msg;
      renderRoom();
      break;
    case "error":
      if (room.joined) return toast(msg.message);
      room.pending = null;
      joinError(msg.message);
      break;
    case "unknown":
      store.remove(tokenKey());
      room.joined = false;
      room.view = null;
      openJoin();
      break;
    case "closed":
      store.remove(tokenKey());
      exit(msg.message);
      break;
    case "gone":
      store.remove(tokenKey());
      exit(`La sala ${room.code} no existe o ya terminó.`);
      break;
  }
}

function exit(message) {
  clearTimeout(room.retryId);
  closeSocket();
  if ($("note-dialog").open) $("note-dialog").close();
  if ($("mascot-dialog").open) $("mascot-dialog").close();
  Object.assign(room, { code: null, view: null, pending: null, joined: false, retry: 0, noteOpen: false, shownStep: null });
  room.wakeLock?.release().catch(() => {});
  room.wakeLock = null;
  history.replaceState(null, "", location.pathname);
  $("code-error").textContent = "";
  show("home");
  if (message) toast(message);
}

async function keepAwake() {
  try { room.wakeLock = await navigator.wakeLock?.request("screen"); } catch { /* opcional */ }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !room.code) return;
  if (room.joined) keepAwake();
  if (!room.ws) { room.retry = 0; connect(); }
});
window.addEventListener("online", () => { if (room.code && !room.ws) { room.retry = 0; connect(); } });

// ---------- entrar ----------
function openJoin() {
  $("join-room").textContent = room.code ? `Sala ${room.code}` : "Partida nueva";
  $("btn-join").textContent = room.code ? "Entrar a la sala" : "Crear sala";
  $("btn-join").disabled = false;
  $("join-name").value = store.get("impostor:nombre") ?? "";
  $("join-error").textContent = "";
  show("join");
}

function joinError(message) {
  $("join-error").textContent = message;
  $("btn-join").disabled = false;
  $("join-name").select();
}

function openRoom(code) {
  room.code = code;
  history.replaceState(null, "", `?sala=${code}`);
  if (store.get(tokenKey())) {
    $("screen-room").replaceChildren(h("h2", { className: "poster" }, "Entrando a la sala…"));
    show("room");
  } else openJoin();
  connect();
}

$("btn-create").onclick = openJoin;
$("btn-join-back").onclick = () => exit();
$("code-form").onsubmit = (e) => {
  e.preventDefault();
  const code = $("code-input").value.trim().toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code)) {
    $("code-error").textContent = "El código tiene 5 letras o números.";
    return;
  }
  $("code-input").value = "";
  openRoom(code);
};

$("join-form").onsubmit = async (e) => {
  e.preventDefault();
  const name = $("join-name").value.trim();
  if (!name) return joinError("Escribe tu nombre.");
  store.set("impostor:nombre", name);
  $("join-error").textContent = "";
  $("btn-join").disabled = true;

  if (room.code) {
    room.pending = { t: "join", name, mascot: store.get("impostor:mascota") };
    if (room.ws?.readyState === WebSocket.OPEN) room.ws.send(JSON.stringify(room.pending));
    else if (!room.ws) connect();
    return;
  }
  try {
    const response = await fetch(`${SALAS_URL}/salas`, { method: "POST" });
    const { code, hostToken, message } = await response.json();
    if (!response.ok) return joinError(message);
    if (!$("screen-join").classList.contains("active")) return;
    room.code = code;
    room.pending = { t: "join", name, hostToken, mascot: store.get("impostor:mascota") };
    history.replaceState(null, "", `?sala=${code}`);
    connect();
  } catch {
    joinError("No se pudo crear la sala. Revisa tu conexión e intenta de nuevo.");
  }
};

// ---------- pantalla de la sala ----------
const me = () => room.view.you;
const isHost = () => room.view.host === room.view.you;
const player = (id) => room.view.players.find((p) => p.id === id);
const nameOf = (id) => player(id)?.name ?? "Jugador";
const pet = (id, className) => mascot(player(id)?.mascot, className);
const hostName = () => nameOf(room.view.host);
const waiting = (what) => h("p", { className: "hint" }, `Espera a que ${hostName()} ${what}.`);

function renderRoom() {
  const v = room.view;
  const section = $("screen-room");
  const focused = document.activeElement;
  const keep = section.contains(focused) && focused.id
    ? { id: focused.id, value: focused.value, start: focused.selectionStart }
    : null;
  const advanced = room.shownStep !== v.step || !section.classList.contains("active");
  if (advanced) {
    room.shownStep = v.step;
    if (v.phase === "reveal") room.noteOpen = false;
    if (["lobby", "guess", "end"].includes(v.phase) && $("note-dialog").open) $("note-dialog").close();
  }
  if ($("mascot-dialog").open) {
    if (v.phase === "lobby") renderPicker(v.players, player(me())?.mascot);
    else $("mascot-dialog").close();
  }
  const draft = $("room-guess")?.value;

  section.replaceChildren(
    h("div", { className: "bar" },
      h("span", { className: "status" }, `Sala ${v.code}`),
      h("div", { className: "bar-end" }, soundButton("room-sound"), button("room-leave", "Salir", "link", leaveRoom))),
    ...notices(),
    ...phases[v.phase](v, v.game).flat().filter(Boolean),
    restartButton(v));

  if ($("room-guess") && draft) $("room-guess").value = draft;
  if (advanced) {
    show("room");
    if (v.phase === "clues") playSound(v.game.order[v.game.idx] === me() ? "yourTurn" : "question");
    return;
  }
  if (!keep) return;
  const again = $(keep.id);
  again?.focus({ preventScroll: true });
  if (keep.start !== null && keep.start !== undefined && again?.setSelectionRange) again.setSelectionRange(keep.start, keep.start);
}

function notices() {
  const v = room.view;
  if (!room.ws) {
    return [room.retry < MAX_RETRIES
      ? h("p", { className: "notice", role: "status" }, "Sin conexión. Reconectando…")
      : h("div", { className: "notice" }, h("span", {}, "No se pudo reconectar."),
        button("room-retry", "Intentar de nuevo", "quiet", () => { room.retry = 0; connect(); renderRoom(); }))];
  }
  if (v.claimAt === null || isHost()) return [];
  const wait = v.claimAt - (Date.now() + room.clockOffset);
  if (wait > 0) {
    clearTimeout(room.claimId);
    room.claimId = setTimeout(() => { if (room.view) renderRoom(); }, wait + 200);
  }
  return [h("div", { className: "notice" },
    h("span", {}, `${hostName()} se desconectó.`),
    wait <= 0 && button("room-claim", "Organizar yo", "quiet", () => send("claimHost")))];
}

// El organizador puede cortar la partida y empezar otra con los mismos jugadores y otra palabra.
function restartButton(v) {
  if (!isHost() || ["lobby", "end"].includes(v.phase)) return null;
  return h("div", { className: "actions" }, button("room-restart", "Reiniciar con otra palabra", "link", () => {
    if (confirm("¿Reiniciar la partida? Se elige otra palabra y otro impostor, y nadie gana puntos.")) send("restart");
  }));
}

const restartNotice = (g) => g.previousWord && h("p", { className: "notice" },
  `${hostName()} reinició la partida. La palabra anterior era “${g.previousWord}”.`);

function leaveRoom() {
  const playingNow = !["lobby", "end"].includes(room.view.phase);
  if (playingNow && !confirm("¿Salir de la partida? Puedes volver con el mismo código.")) return;
  if (!playingNow) store.remove(tokenKey());
  if (room.ws?.readyState === WebSocket.OPEN) room.ws.send(JSON.stringify({ t: "leave" }));
  // Da tiempo a que salga el mensaje antes de cerrar.
  const ws = room.ws;
  room.ws = null;
  if (ws) { clearInterval(ws.beat); setTimeout(() => ws.close(), 500); }
  exit();
}

function qrCard() {
  const qr = qrcode(0, "M");
  qr.addData(roomLink());
  qr.make();
  const box = h("div", { role: "img", ariaLabel: `Código QR para entrar a la sala ${room.code}` });
  box.style.width = "min(100%, 260px)";
  box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
  return h("div", { className: "qr" }, box, h("span", { className: "code" }, room.code));
}

async function shareLink() {
  const url = roomLink();
  if (navigator.share) {
    try { await navigator.share({ title: "El impostor", text: "Entra a mi partida", url }); } catch { /* cancelado */ }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    toast("Link copiado.");
  } catch { toast(url); }
}

function noteParts(note) {
  return note.impostor
    ? [h("span", {}, "No tienes palabra"), h("strong", {}, "Eres el impostor"),
      h("span", {}, note.category ? `Categoría: ${note.category}` : "Escucha y finge")]
    : [h("span", {}, "Tu palabra es"), h("strong", {}, note.word), h("span", {}, `Categoría: ${note.category}`)];
}

const noteButton = (g) => g.note && button("room-note", "Ver mi nota", "link", () => {
  $("note-content").replaceChildren(...noteParts(g.note));
  $("note-dialog").showModal();
});
$("btn-close-note").onclick = () => $("note-dialog").close();
$("note-dialog").onclose = () => $("note-content").replaceChildren();

const outsider = (g) => !g.member && h("p", { className: "notice" }, "Llegaste a media partida. Juegas en la siguiente.");

const scoreboard = () => h("ul", { className: "scores" },
  [...room.view.players].sort((a, b) => b.score - a.score).map((p) => h("li", {},
    h("span", {}, mascot(p.mascot), p.name), h("strong", {}, `${p.score} punto${p.score === 1 ? "" : "s"}`))));

function stepper(id, label, value, max, onchange) {
  const step = (delta, sign, word) => h("button", {
    id: `${id}${delta}`, type: "button", ariaLabel: `${word} ${label.toLowerCase()}`,
    disabled: value + delta < 1 || value + delta > max, onclick: () => onchange(value + delta),
  }, sign);
  return h("div", { className: "field" }, h("span", {}, label),
    h("div", { className: "stepper" }, step(-1, "−", "Menos"), h("strong", {}, String(value)), step(1, "+", "Más")));
}

function lobbyOptions(v) {
  const o = v.options;
  return h("div", { className: "setup" },
    h("div", { className: "group" }, h("h3", {}, "Partida"),
      stepper("opt-imp", "Impostores", Math.min(o.impostors, v.maxImpostors), v.maxImpostors, (impostors) => send("options", { impostors })),
      stepper("opt-rounds", "Rondas de pistas", o.rounds, 5, (rounds) => send("options", { rounds })),
      h("label", { className: "field" }, h("span", {}, "El impostor ve la categoría"),
        h("input", { id: "room-hint", type: "checkbox", checked: o.showHint, onchange: (e) => send("options", { showHint: e.target.checked }) }))),
    h("div", { className: "group" }, h("h3", {}, "Categorías"),
      h("div", { className: "chips" }, Object.keys(CATEGORIES).map((c, i) => {
        const on = o.categories.includes(c);
        return h("button", {
          id: `room-cat-${i}`, type: "button", className: "chip", ariaPressed: String(on),
          onclick: () => send("options", { categories: on ? o.categories.filter((x) => x !== c) : [...o.categories, c] }),
        }, c);
      }))));
}

function choosePet() {
  openPicker("Elige tu mascota", room.view.players, player(me())?.mascot, (id) => {
    store.set("impostor:mascota", id);
    send("mascot", { id });
  });
}

const phases = {
  lobby(v) {
    const n = v.players.length;
    const missing = 3 - n;
    return [
      h("h2", { className: "poster" }, isHost() ? "Escaneen para entrar" : "Ya estás dentro"),
      isHost() ? qrCard() : waiting("empiece la partida"),
      button("room-share", "Compartir el link", "quiet", shareLink),
      h("div", { className: "my-pet" }, pet(me(), "live"),
        button("room-pet", "Cambiar mi mascota", "quiet", choosePet)),
      h("div", { className: "group" },
        h("h3", {}, n === 1 ? "1 jugador" : `${n} jugadores`),
        h("ul", { className: "player-list" }, v.players.map((p) => h("li", { className: p.online ? "" : "away" },
          mascot(p.mascot), h("span", {}, p.name, " ", h("span", { className: "tag" },
            [p.id === v.host && "organiza", p.id === me() && "tú", !p.online && "sin conexión"].filter(Boolean).join(", "))),
          isHost() && p.id !== me() && h("button", {
            id: `kick-${p.id}`, type: "button", ariaLabel: `Quitar a ${p.name}`, onclick: () => send("kick", { id: p.id }),
          }, "×"))))),
      isHost() && lobbyOptions(v),
      isHost() && h("div", { className: "dock" }, button("room-start",
        missing > 0 ? `Falta${missing === 1 ? "" : "n"} ${missing} jugador${missing === 1 ? "" : "es"}` : "Empezar partida",
        "primary", () => send("start"), { disabled: missing > 0 })),
    ];
  },

  reveal(v, g) {
    const done = g.ready.includes(me());
    const all = g.ready.length === g.members.length;
    const count = h("p", { className: "hint" }, `${g.ready.length} de ${g.members.length} ya vieron su nota.`);
    const start = isHost()
      ? button("room-clues", "Empezar las pistas", all ? "primary" : "link", () => send("clues"))
      : waiting("empiece las pistas");
    if (!g.member || done) {
      return [
        h("h2", { className: "poster" }, g.member ? "Guarda el secreto" : "Repartiendo notas"),
        restartNotice(g), outsider(g), count, actions(start, noteButton(g)),
      ];
    }
    const next = button("room-ready", "Ya la vi, ocultar", "primary", () => { room.noteOpen = false; send("ready"); }, { disabled: !room.noteOpen });
    const back = h("div", { className: "note secret-word" }, room.noteOpen ? noteParts(g.note) : []);
    const cover = !room.noteOpen && h("button", {
      id: "room-cover", type: "button", className: "note secret-cover",
      onclick: () => {
        if (room.noteOpen) return;
        room.noteOpen = true;
        back.replaceChildren(...noteParts(g.note));
        cover.classList.add("lifted");
        next.disabled = false;
      },
    }, h("strong", {}, nameOf(me())), h("span", {}, "Toca para ver tu nota"));
    return [h("h2", {}, "Que nadie más la vea"), restartNotice(g), h("div", { className: "secret" }, back, cover), next];
  },

  clues(v, g) {
    const current = g.order[g.idx];
    const last = g.idx === g.order.length - 1;
    const nextText = !last ? "Siguiente jugador" : g.round < g.maxRounds ? "Siguiente ronda" : "Ir al debate";
    return [
      h("p", { className: "status" }, `Ronda ${g.round} de ${g.maxRounds}`),
      h("div", { className: "turn" }, pet(current, "live"),
        h("h2", { className: "poster" }, current === me() ? "Te toca a ti" : nameOf(current))),
      h("p", { className: "note prompt" }, g.prompt),
      h("p", { className: "hint" }, current === me() ? "Responde en voz alta, sin decir la palabra." : "Escucha bien su respuesta."),
      h("ol", { className: "turn-order", ariaLabel: "Orden de turnos" }, g.order.map((id, i) =>
        h("li", { className: i < g.idx ? "done" : i === g.idx ? "current" : "" }, nameOf(id)))),
      outsider(g),
      actions(
        isHost() && button("room-next", nextText, "primary", () => send("next")),
        noteButton(g),
        isHost() && !(last && g.round >= g.maxRounds) && button("room-debate", "Pasar al debate", "link", () => send("debate"))),
    ];
  },

  debate(v, g) {
    const running = g.timer.endsAt !== null;
    return [
      h("h2", { className: "poster" }, "¿Quién está fingiendo?"),
      h("p", { className: "lead" }, "Comparen las pistas."),
      h("div", { className: "timer-row" },
        h("div", { id: "room-timer", className: "timer", role: "timer" }, timerText()),
        isHost() && button("room-clock", running ? "Pausar" : "Iniciar tiempo", "quiet", () => send("timer"))),
      outsider(g),
      actions(
        isHost() ? button("room-vote", "Votar", "primary", () => send("vote")) : waiting("abra la votación"),
        noteButton(g),
        isHost() && button("room-more", "Otra ronda de pistas", "link", () => send("moreRound"))),
    ];
  },

  vote(v, g) {
    const canVote = g.alive.includes(me()) && !g.myVote;
    const missing = g.alive.filter((id) => !g.voted.includes(id));
    const progress = h("p", { className: "hint" }, `Faltan por votar: ${missing.map(nameOf).join(", ")}.`);
    const close = isHost() && !canVote && g.voted.length > 0 && button("room-close", "Cerrar la votación", "link", () => send("closeVote"));
    if (!canVote) {
      return [
        h("h2", { className: "poster" }, g.myVote ? "Voto guardado" : "Están votando"),
        g.myVote && h("p", { className: "lead" }, `Votaste por ${nameOf(g.myVote)}.`),
        progress, outsider(g), actions(close),
      ];
    }
    return [
      h("h2", { className: "poster" }, "¿Quién es el impostor?"),
      h("div", { className: "vote-options" }, g.candidates.filter((id) => id !== me()).map((id) =>
        h("button", { id: `cast-${id}`, type: "button", className: "btn candidate", onclick: () => send("cast", { id }) }, pet(id), nameOf(id)))),
      actions(noteButton(g)),
    ];
  },

  tally(v, g) {
    const top = g.tally[0][1];
    return [
      h("h2", { className: "poster" }, g.accused ? `Acusan a ${nameOf(g.accused)}` : "Hay empate"),
      h("ul", { className: "scores" }, g.tally.map(([id, n]) => h("li", { className: n === top ? "top" : "" },
        h("span", {}, pet(id), nameOf(id)), h("strong", {}, `${n} voto${n === 1 ? "" : "s"}`)))),
      actions(...(!isHost()
        ? [waiting(g.accused ? "revele su rol" : "decida cómo seguir")]
        : g.accused
          ? [button("room-reveal", "Revelar su rol", "primary", () => send("reveal"))]
          : [button("room-revote", "Votar el desempate", "primary", () => send("revote")),
            button("room-more", "Otra ronda de pistas", "link", () => send("moreRound"))])),
    ];
  },

  guess(v, g) {
    if (g.accused !== me()) {
      return [
        h("h2", { className: "poster" }, `${nameOf(g.accused)} era impostor`),
        h("p", { className: "lead" }, "Está escribiendo su última oportunidad: si adivina la palabra, gana."),
        actions(isHost() && button("room-skip", "No supo la palabra", "link", () => send("skipGuess"))),
      ];
    }
    const input = h("input", { id: "room-guess", type: "text", ariaLabel: "Palabra secreta", placeholder: "La palabra era…", maxLength: 40, autocomplete: "off", enterKeyHint: "done" });
    const form = h("form", { className: "group", onsubmit: (e) => {
      e.preventDefault();
      if (input.value.trim()) send("guess", { text: input.value }); else input.focus();
    } }, input, h("button", { id: "room-guess-send", type: "submit", className: "btn primary" }, "Adivinar"));
    return [
      h("h2", { className: "poster" }, "Te atraparon"),
      h("p", { className: "lead" }, "Si adivinas la palabra secreta, ganas de todos modos."),
      form,
      actions(button("room-giveup", "Me rindo", "link", () => send("guess", { text: "" }))),
    ];
  },

  between(v, g) {
    return [
      h("h2", { className: "poster" }, "Esto sigue"),
      h("p", { className: "lead" }, g.message),
      actions(isHost() ? button("room-more", "Otra ronda de pistas", "primary", () => send("moreRound")) : waiting("empiece otra ronda")),
    ];
  },

  end(v, g) {
    const r = g.result;
    const many = r.impostors.length > 1;
    return [
      h("h2", { className: "poster" }, r.winner === "civilians" ? "Ganan los jugadores" : many ? "Ganan los impostores" : "Gana el impostor"),
      h("p", { className: "lead" }, r.detail),
      h("div", { className: "note answer" },
        h("span", {}, "La palabra era"), h("strong", {}, r.word),
        h("span", {}, many ? "Los impostores eran " : "El impostor era ", h("b", {}, r.impostors.join(", ")))),
      h("h3", {}, "Marcador"),
      scoreboard(),
      actions(...(isHost()
        ? [button("room-again", "Jugar otra vez", "primary", () => send("start")),
          button("room-lobby", "Volver a la sala", "link", () => send("lobby"))]
        : [waiting("empiece otra partida")])),
    ];
  },
};

function secondsLeft() {
  const { endsAt, left } = room.view.game.timer;
  const ms = endsAt === null ? left : endsAt - (Date.now() + room.clockOffset);
  return Math.max(0, Math.ceil(ms / 1000));
}
function timerText() {
  const s = secondsLeft();
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
setInterval(() => {
  if (room.view?.phase !== "debate" || !$("room-timer")) return;
  $("room-timer").textContent = timerText();
  $("room-timer").classList.toggle("low", secondsLeft() <= 15);
}, 250);

// ---------- entrada por QR ----------
const scanned = new URLSearchParams(location.search).get("sala")?.trim().toUpperCase();
// Olvida los accesos guardados de otras salas: ya caducaron.
try {
  Object.keys(localStorage)
    .filter((k) => k.startsWith("impostor:sala:") && k !== `impostor:sala:${scanned}`)
    .forEach((k) => localStorage.removeItem(k));
} catch { /* sin almacenamiento */ }
if (scanned && /^[A-Z0-9]{5}$/.test(scanned)) openRoom(scanned);
