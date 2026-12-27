// Topes y caducidad con conexiones reales, con el tiempo acelerado:
//   npx wrangler dev --port 8788 --var ACELERAR:200   →   node test/caduca.mjs
import assert from "node:assert/strict";
const U = "http://127.0.0.1:8788", headers = { Origin: "http://localhost" };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const create = () => fetch(`${U}/salas`, { method: "POST", headers });
const open = (code, first) => new Promise((resolve) => {
  const ws = new WebSocket(`${U.replace("http", "ws")}/salas/${code}`, { headers });
  const p = { ws, msgs: [], code: null };
  ws.onmessage = (e) => p.msgs.push(JSON.parse(e.data));
  ws.onclose = (e) => { p.code = e.code; };
  ws.onerror = () => resolve(p);
  ws.onopen = () => { if (first) ws.send(JSON.stringify(first)); resolve(p); };
});

assert.equal((await fetch(`${U}/salas`, { method: "POST" })).status, 403);
const [a, b, c] = await Promise.all([1, 2, 3].map(async () => (await create()).json()));

const idle = await open(a.code, { t: "join", name: "Ana", hostToken: a.hostToken });      // 30 min → 9 s
const gone = await open(b.code, { t: "join", name: "Beto", hostToken: b.hostToken });     // 10 min → 3 s
const flood = await open(c.code, { t: "join", name: "Caro", hostToken: c.hostToken });
const quiet = [];
for (let i = 0; i < 12; i++) quiet.push(await open(c.code));
for (let i = 0; i < 60; i++) flood.ws.send(JSON.stringify({ t: "options", rounds: (i % 5) + 1 }));
await wait(300);
assert.ok(flood.msgs.filter((m) => m.t === "state").length <= 21);

gone.ws.close();
await wait(5000); // el aviso de cierre puede tardar unos 3 s
assert.equal(flood.code, 4008);
assert.equal(quiet.filter((q) => q.code === 1006).length, 2);
const back = await open(b.code);
await wait(300);
assert.equal(back.msgs[0]?.t, "gone");
assert.equal(idle.code, null);
await wait(8000);
assert.equal(idle.msgs.at(-1).t, "closed");
assert.equal(idle.code, 4004);

const statuses = await Promise.all(Array.from({ length: 6 }, async () => (await create()).status));
assert.ok(statuses.includes(429));
console.log("Topes y caducidad: todo bien");
process.exit(0);
