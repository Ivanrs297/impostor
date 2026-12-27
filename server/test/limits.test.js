import test from "node:test";
import assert from "node:assert/strict";
import { LIMITS, TTL, allow, deadline, newDoor, reserve } from "../src/limits.js";

const DAY = 86_400_000;
const noon = Date.UTC(2026, 0, 1, 12);

test("un día lleno cabe en las 100,000 escrituras gratis", () => {
  const alarms = 2 + TTL.life / TTL.empty;
  assert.ok(LIMITS.roomsPerDay * (LIMITS.writesPerRoom + alarms + 4) < 100_000);
});

test("tope de salas abiertas, y se libera al caducar", () => {
  const d = newDoor();
  for (let i = 0; i < LIMITS.activeRooms; i++) assert.equal(reserve(d, `S${i}`, noon), null);
  assert.match(reserve(d, "X", noon), /demasiadas/);
  delete d.active.S0;
  assert.equal(reserve(d, "X", noon), null);
  assert.equal(reserve(d, "Y", noon + TTL.life + 61_000), null);
  assert.deepEqual(Object.keys(d.active), ["Y"]);
});

test("tope diario, y se reinicia al día siguiente", () => {
  const d = newDoor();
  for (let i = 0; i < LIMITS.roomsPerDay; i++) {
    assert.equal(reserve(d, `S${i}`, noon), null);
    delete d.active[`S${i}`];
  }
  assert.match(reserve(d, "X", noon), /hoy/);
  assert.equal(reserve(d, "X", noon + DAY), null);
});

test("caducidad: vacía, inactiva y duración máxima", () => {
  const r = { createdAt: 0, lastActivity: 0, emptySince: null };
  assert.equal(deadline(r).at, TTL.idle);
  assert.equal(deadline({ ...r, emptySince: 0 }).at, TTL.empty);
  assert.equal(deadline({ ...r, lastActivity: TTL.life }).at, TTL.life);
});

test("cubeta de mensajes", () => {
  const b = { tokens: LIMITS.burst, at: 0 };
  for (let i = 0; i < LIMITS.burst; i++) assert.ok(allow(b, 0));
  assert.ok(!allow(b, 0));
  assert.ok(allow(b, 1000));
});
