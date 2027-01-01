import test from "node:test";
import assert from "node:assert/strict";
import { CLAIM_MS, GameError, MAX_PLAYERS, act, join, leave, newRoom, viewFor } from "../src/game.js";

function room(n = 4) {
  const s = newRoom("TEST2", "secreto");
  const players = Array.from({ length: n }, (_, i) => join(s, `J${i}`, i === 0 ? "secreto" : undefined));
  const host = players[0].id;
  const go = (t, extra = {}, id = host) => act(s, id, { t, step: s.step, ...extra }, 1000);
  return { s, host, go, ids: players.map((p) => p.id) };
}
const toDebate = (r) => { r.go("start"); r.go("clues"); r.go("debate"); };
const voteFor = (r, target) => {
  r.go("vote");
  for (const id of [...r.s.game.alive]) r.go("cast", { id: id === target ? r.s.game.alive.find((x) => x !== id) : target }, id);
};

test("nadie recibe información que delate al impostor", () => {
  for (let i = 0; i < 50; i++) {
    const r = room(5);
    r.go("options", { showHint: false });
    r.go("start");
    const { word, category, impostors } = r.s.game;
    const check = () => {
      for (const id of r.ids) {
        const { note, ...rest } = viewFor(r.s, id, r.ids, 0).game;
        assert.ok(!("impostors" in rest));
        assert.ok(!JSON.stringify(rest).includes(`"${word}"`));
        if (impostors.includes(id)) assert.deepEqual(note, { impostor: true, category: null });
        else assert.deepEqual(note, { word, category });
      }
    };
    check(); r.go("clues"); check(); r.go("debate"); check(); r.go("vote"); check();
    r.go("cast", { id: r.ids[2] }, r.ids[1]);
    const other = viewFor(r.s, r.ids[3], r.ids, 0);
    assert.deepEqual(other.game.voted, [r.ids[1]]);
    assert.equal(other.game.myVote, null);
    assert.ok(!JSON.stringify(viewFor(r.s, r.ids[1], r.ids, 0)).includes(r.s.players[0].token));
  }
});

test("solo el organizador avanza y un doble toque no se salta turnos", () => {
  const r = room();
  assert.throws(() => r.go("start", {}, r.ids[1]), GameError);
  r.go("start"); r.go("clues");
  assert.ok(!r.s.game.impostors.includes(r.s.game.order[0]));
  const step = r.s.step;
  r.go("next", { step }); r.go("next", { step });
  assert.equal(r.s.game.idx, 1);
});

test("rondas, debate, votación y victoria de los jugadores", () => {
  const r = room();
  r.go("start"); r.go("clues");
  for (let i = 0; i < 8; i++) r.go("next");
  assert.equal(r.s.game.phase, "debate");
  const imp = r.s.game.impostors[0];
  voteFor(r, imp);
  assert.equal(r.s.game.accused, imp);
  r.go("moreRound");
  assert.equal(r.s.game.phase, "tally");
  r.go("reveal");
  assert.equal(r.s.game.phase, "guess");
  r.go("guess", { text: r.s.game.word }, r.ids.find((id) => id !== imp));
  assert.equal(r.s.game.phase, "guess");
  r.go("guess", { text: "nada que ver" }, imp);
  assert.equal(r.s.game.result.winner, "civilians");
  assert.deepEqual(r.s.players.map((p) => p.score), r.ids.map((id) => (id === imp ? 0 : 1)));
  r.go("start");
  assert.equal(r.s.game.phase, "reveal");
});

test("el impostor gana si adivina, sin importar acentos", () => {
  const r = room(); toDebate(r);
  const imp = r.s.game.impostors[0];
  r.s.game.word = "Básquetbol";
  voteFor(r, imp); r.go("reveal"); r.go("guess", { text: "  basquetbol " }, imp);
  assert.equal(r.s.game.result.winner, "impostors");
  assert.equal(r.s.players.find((p) => p.id === imp).score, 2);
});

test("eliminar a un inocente sigue la partida o la termina", () => {
  const r = room(4); toDebate(r);
  const inocente = () => r.s.game.alive.find((id) => !r.s.game.impostors.includes(id));
  const out = inocente();
  voteFor(r, out); r.go("reveal");
  assert.equal(r.s.game.phase, "between");
  r.go("moreRound");
  assert.ok(!r.s.game.order.includes(out));
  r.go("debate"); voteFor(r, inocente()); r.go("reveal");
  assert.equal(r.s.game.result.winner, "impostors");
});

test("empate y desempate; no se vota dos veces ni por uno mismo", () => {
  const r = room(4); toDebate(r); r.go("vote");
  const [a, b, c, d] = r.ids;
  r.go("cast", { id: a }, a);
  assert.equal(Object.keys(r.s.game.votes).length, 0);
  r.go("cast", { id: b }, a); r.go("cast", { id: c }, a); r.go("cast", { id: a }, b);
  r.go("cast", { id: a }, c); r.go("cast", { id: b }, d);
  assert.equal(r.s.game.phase, "tally");
  assert.equal(r.s.game.accused, null);
  r.go("revote");
  assert.deepEqual([...r.s.game.candidates].sort(), [a, b].sort());
});

test("nombres, sala llena, salida y cambio de organizador", () => {
  const r = room(3);
  assert.throws(() => join(r.s, "  j1 "), GameError);
  assert.throws(() => join(r.s, "\u200b"), GameError);
  assert.throws(() => act(r.s, r.ids[1], { t: "claimHost" }, 0), GameError);
  r.s.hostAwaySince = 0;
  assert.throws(() => act(r.s, r.ids[1], { t: "claimHost" }, CLAIM_MS - 1), GameError);
  act(r.s, r.ids[1], { t: "claimHost" }, CLAIM_MS);
  assert.equal(r.s.hostId, r.ids[1]);
  leave(r.s, r.ids[1], [r.ids[2]]);
  assert.equal(r.s.hostId, r.ids[2]);
  assert.equal(r.s.players.length, 2);
  for (let i = 0; i < 18; i++) join(r.s, `X${i}`);
  assert.throws(() => join(r.s, "Uno más"), GameError);
});

test("quien entra a media partida espera la siguiente", () => {
  const r = room(3); r.go("start");
  const late = join(r.s, "Tarde");
  const v = viewFor(r.s, late.id, r.ids, 0);
  assert.equal(v.game.member, false);
  assert.equal(v.game.note, null);
});

test("acciones raras no rompen la sala", () => {
  const r = room();
  for (const t of ["constructor", "__proto__", "toString", "nada"]) assert.throws(() => r.go(t), GameError);
  r.go("options", { impostors: 99, rounds: -4, categories: ["x"] });
  assert.equal(r.s.options.impostors, 1);
  assert.equal(r.s.options.rounds, 1);
  assert.equal(r.s.options.categories.length, 8);
});

test("mascotas: una distinta para cada quien", () => {
  const r = room(3);
  const zorro = join(r.s, "Zoe", undefined, "zorro");
  const taken = r.s.players.some((p) => p !== zorro && p.mascot === "zorro");
  assert.equal(zorro.mascot === "zorro", !taken);
  while (r.s.players.length < MAX_PLAYERS) join(r.s, `M${r.s.players.length}`, undefined, "zorro");
  assert.equal(new Set(r.s.players.map((p) => p.mascot)).size, MAX_PLAYERS);
  const [a, b] = r.s.players;
  assert.throws(() => r.go("mascot", { id: b.mascot }, a.id), GameError);
  r.s.players.splice(1, 1);
  r.go("mascot", { id: b.mascot }, a.id);
  assert.equal(a.mascot, b.mascot);
  r.go("mascot", { id: "dragon" }, a.id);
  assert.equal(a.mascot, b.mascot);
  assert.equal(viewFor(r.s, a.id, [], 0).players[0].mascot, a.mascot);
});

test("las preguntas no se repiten en la sala hasta que salen todas", () => {
  const r = room(4);
  const total = globalThis.PROMPTS.length;
  const seen = [];
  while (seen.length < total * 2) {
    r.go("start"); r.go("clues");
    seen.push(r.s.game.prompt);
    for (let i = 0; i < 20 && r.s.game.phase === "clues"; i++) {
      r.go("next");
      if (r.s.game.phase === "clues") seen.push(r.s.game.prompt);
    }
    r.s.game = null;         // partida nueva en la misma sala
  }
  assert.equal(new Set(seen.slice(0, total)).size, total);
  assert.equal(new Set(seen.slice(total, total * 2)).size, total);
  for (let i = 1; i < seen.length; i++) assert.notEqual(seen[i], seen[i - 1]);
});

test("el organizador reinicia la partida con otra palabra y sin puntos", () => {
  const r = room(4);
  assert.throws(() => r.go("restart", {}, r.ids[1]), GameError);
  r.go("restart");
  assert.equal(r.s.game, null);              // en la sala de espera no hace nada
  for (const phase of ["reveal", "clues", "debate", "vote"]) {
    r.go("start");
    if (phase !== "reveal") r.go("clues");
    if (phase === "debate" || phase === "vote") r.go("debate");
    if (phase === "vote") r.go("vote");
    assert.equal(r.s.game.phase, phase);
    const { word, no } = r.s.game;
    r.go("restart", { step: -1 });           // vale aunque el celular venga de un paso anterior
    const g = r.s.game;
    assert.equal(g.phase, "reveal");
    assert.equal(g.no, no + 1);
    assert.notEqual(g.word, word);
    assert.equal(g.previousWord, word);
    assert.deepEqual(g.members, r.ids);
    assert.equal(viewFor(r.s, r.ids[1], r.ids, 0).game.previousWord, word);
    assert.ok(r.s.players.every((p) => p.score === 0));
    r.s.game = null;
  }
});
