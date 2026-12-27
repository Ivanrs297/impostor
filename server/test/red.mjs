// Prueba con conexiones reales. Uso: con "npm run dev" abierto, node test/red.mjs [url]
import assert from "node:assert/strict";
const URL_ = process.argv[2] ?? "http://127.0.0.1:8787";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const headers = { Origin: URL_.includes("127.0.0.1") ? "http://127.0.0.1" : "https://ivanrs297.github.io" };
const { code, hostToken } = await (await fetch(`${URL_}/salas`, { method: "POST", headers })).json();

function phone(first) {
  const p = { msgs: [], view: null, token: null, closed: null };
  p.ws = new WebSocket(`${URL_.replace(/^http/, "ws")}/salas/${code}`, { headers });
  p.ws.onopen = () => p.ws.send(JSON.stringify(first));
  p.ws.onclose = (e) => { p.closed = e.code; };
  p.ws.onmessage = ({ data }) => {
    if (data === "pong") { p.pong = true; return; }
    const m = JSON.parse(data);
    p.msgs.push(m);
    if (m.t === "welcome") p.token = m.token;
    if (m.t === "state") p.view = m;
  };
  p.send = (t, extra = {}) => p.ws.send(JSON.stringify({ t, step: p.view?.step, ...extra }));
  return p;
}
async function until(check, what) {
  for (let i = 0; i < 100; i++) { if (check()) return; await wait(50); }
  throw new Error(`No ocurrió: ${what}`);
}
const phase = (name, list = all) => until(() => list.every((p) => p.view?.phase === name), name);

const host = phone({ t: "join", name: "Ana", hostToken });
await until(() => host.view, "entra el organizador");
const guests = ["Beto", "Caro", "Dani"].map((name) => phone({ t: "join", name }));
let all = [host, ...guests];
await until(() => all.every((p) => p.view?.players.length === 4), "entran todos");
assert.equal(host.view.host, host.view.you);

const dup = phone({ t: "join", name: "ana" });
await until(() => dup.msgs[0]?.t === "error", "nombre repetido");
dup.ws.close();
host.ws.send("ping"); host.ws.send("esto no es json"); host.ws.send("null"); host.ws.send("x".repeat(5000));
await until(() => host.pong, "pong");

host.send("start"); await phase("reveal");
assert.equal(all.filter((p) => p.view.game.note.impostor).length, 1);
assert.equal(new Set(all.map((p) => p.view.game.note.word).filter(Boolean)).size, 1);
all.forEach((p) => p.send("ready"));
await until(() => host.view.game.ready.length === 4, "todos listos");
host.send("clues"); await phase("clues");
await until(() => new Set(all.map((p) => p.view.game.prompt)).size === 1, "misma pregunta");
const step = host.view.step;
host.send("next"); host.send("next");
await until(() => all.every((p) => p.view.step === step + 1), "avanza un solo turno");
assert.equal(host.view.game.idx, 1);

// Se bloquea un celular y vuelve a su lugar con la misma nota.
const old = all[1], note = JSON.stringify(old.view.game.note);
old.ws.close();
await until(() => host.view.players.find((p) => p.name === "Beto").online === false, "se ve desconectado");
const back = phone({ t: "rejoin", token: old.token });
await until(() => back.view, "vuelve");
assert.equal(JSON.stringify(back.view.game.note), note);
assert.equal(back.view.you, old.view.you);
all[1] = back;
const second = phone({ t: "rejoin", token: back.token });
await until(() => second.view && back.closed === 4001, "la pestaña vieja se cierra");
all[1] = second;

host.send("debate"); await phase("debate");
host.send("timer"); await until(() => all.every((p) => p.view.game.timer.endsAt), "tiempo en todos");
host.send("vote"); await phase("vote");
const imp = all.find((p) => p.view.game.note.impostor);
for (const p of all) p.send("cast", { id: p === imp ? all.find((x) => x !== imp).view.you : imp.view.you });
await phase("tally");
host.send("reveal"); await phase("guess");
imp.send("guess", { text: "ni idea" }); await phase("end");
assert.equal(host.view.game.result.winner, "civilians");
host.send("lobby"); await phase("lobby");
host.send("kick", { id: all[3].view.you });
await until(() => all[3].closed === 4003, "retirado");
host.send("leave");
await until(() => all[1].view.host === all[1].view.you || all[2].view.host === all[2].view.you, "nuevo organizador");
[all[1], all[2]].forEach((p) => p.ws.close());

const ghost = new WebSocket(`${URL_.replace(/^http/, "ws")}/salas/ZZZZZ`, { headers });
const gone = await new Promise((r) => { ghost.onmessage = (e) => r(JSON.parse(e.data).t); });
assert.equal(gone, "gone");
console.log("Partida completa por red: todo bien");
process.exit(0);
