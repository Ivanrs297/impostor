import { DurableObject } from "cloudflare:workers";
import { GameError, act, join, leave, newRoom, viewFor } from "./game.js";
import { LIMITS, allow, deadline, newDoor, reserve } from "./limits.js";

const ALPHABET = "BCDFGHJKLMNPQRSTVWXZ23456789"; // sin vocales ni 0/1, para no confundir ni formar palabras
const CODE = /^[BCDFGHJKLMNPQRSTVWXZ23456789]{5}$/;
const MAX_MESSAGE = 2048;
const LOCAL = /^(localhost|127\.0\.0\.1)$/;

const newCode = () =>
  [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ALPHABET[b % ALPHABET.length]).join("");

const SITES = ["https://finge.pages.dev", "https://ivanrs297.github.io"];

function allowedOrigin(origin, url) {
  if (SITES.includes(origin)) return true;
  // Las páginas locales solo pueden usar el servidor local.
  return LOCAL.test(url.hostname) && !!origin && URL.canParse(origin) && LOCAL.test(new URL(origin).hostname);
}

// Solo se usa en pruebas locales, para no esperar horas a que caduque una sala.
const speedOf = (env) => Number(env.ACELERAR) || 1;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (!allowedOrigin(origin, url)) return new Response("Origen no permitido", { status: 403 });
    const headers = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
    const refuse = (message, status) => Response.json({ message }, { status, headers });
    const ip = request.headers.get("CF-Connecting-IP") ?? "local";

    if (request.method === "POST" && url.pathname === "/salas") {
      if (!(await env.LIMITE_CREAR.limit({ key: ip })).success) {
        return refuse("Creaste varias salas seguidas. Espera un minuto.", 429);
      }
      const code = newCode();
      const door = env.PORTERO.getByName("portero");
      const full = await door.open(code);
      if (full) return refuse(full, 503);
      const hostToken = await env.SALAS.getByName(code).create(code);
      if (hostToken) return Response.json({ code, hostToken }, { headers });
      return refuse("Intenta de nuevo.", 503); // el código ya estaba en uso
    }

    const code = url.pathname.match(/^\/salas\/([^/]+)$/)?.[1];
    if (code && CODE.test(code)) {
      if (request.headers.get("Upgrade") !== "websocket") return refuse("Se esperaba WebSocket.", 426);
      if (!(await env.LIMITE_ENTRAR.limit({ key: ip })).success) return refuse("Demasiadas conexiones.", 429);
      return env.SALAS.getByName(code).fetch(request);
    }
    return refuse("No encontrado.", 404);
  },
};

// Lleva la cuenta de todas las salas. Hay uno solo y únicamente trabaja al crear o cerrar una.
export class Portero extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => { this.door = (await ctx.storage.get("door")) ?? newDoor(); });
  }

  async open(code) {
    const full = reserve(this.door, code, Date.now(), speedOf(this.env));
    if (!full) await this.ctx.storage.put("door", this.door);
    return full;
  }

  async close(code) {
    if (!(code in this.door.active)) return;
    delete this.door.active[code];
    await this.ctx.storage.put("door", this.door);
  }
}

export class Sala extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.speed = speedOf(env);
    this.buckets = new WeakMap();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get("room")) ?? null;
      this.saved = JSON.stringify(this.room);
    });
  }

  async create(code) {
    if (this.room) return null;
    const now = Date.now();
    this.room = { ...newRoom(code, crypto.randomUUID()), createdAt: now, lastActivity: now, emptySince: now, writes: 0 };
    const { hostToken } = this.room;
    await this.save();
    await this.ctx.storage.setAlarm(deadline(this.room, this.speed).at);
    return hostToken;
  }

  async fetch() {
    const now = Date.now();
    const waiting = this.ctx.getWebSockets()
      .filter((ws) => ws.readyState === WebSocket.OPEN && !ws.deserializeAttachment()?.id);
    const recent = waiting.filter((ws) => now - (ws.deserializeAttachment()?.since ?? 0) < LIMITS.waitingMs);
    for (const ws of waiting) if (!recent.includes(ws)) ws.close(4005, "Tardaste en entrar");
    if (recent.length >= LIMITS.waitingSockets) return new Response("Demasiadas conexiones", { status: 429 });

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    if (!this.room) {
      server.send(JSON.stringify({ t: "gone" }));
      server.close(4004, "La sala no existe");
    } else server.serializeAttachment({ since: now });
    return new Response(null, { status: 101, webSocket: client });
  }

  sockets(except) {
    return this.ctx.getWebSockets()
      .filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN)
      .map((ws) => ({ ws, id: ws.deserializeAttachment()?.id }))
      .filter(({ id }) => id);
  }

  async webSocketMessage(ws, raw) {
    if (ws.readyState !== WebSocket.OPEN) return; // ya se está cerrando
    const now = Date.now();
    const bucket = this.buckets.get(ws) ?? { tokens: LIMITS.burst, at: now };
    this.buckets.set(ws, bucket);
    if (!allow(bucket, now)) return ws.close(4008, "Demasiados mensajes");
    if (!this.room || typeof raw !== "string" || raw.length > MAX_MESSAGE) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== "object" || typeof msg.t !== "string") return;

    let entered = false;
    try {
      const id = ws.deserializeAttachment()?.id;
      if (!id) {
        if (!this.enter(ws, msg)) return;
        entered = true;
      } else if (msg.t === "leave") {
        leave(this.room, id, this.sockets(ws).map((s) => s.id));
        ws.serializeAttachment(null);
        ws.close(4000, "Saliste de la sala");
        if (!this.room.players.length) return this.shutdown("La sala se cerró porque no quedaba nadie.");
      } else {
        act(this.room, id, msg, now);
        if (JSON.stringify(this.room) === this.saved) return; // no cambió nada: ni guardar ni avisar
      }
    } catch (error) {
      if (!(error instanceof GameError)) throw error;
      ws.send(JSON.stringify({ t: "error", message: error.message }));
      return;
    }
    if (entered || JSON.stringify(this.room) !== this.saved) this.room.lastActivity = now;
    await this.publish();
  }

  // Primer mensaje de una conexión: entrar con nombre o volver con el token guardado.
  enter(ws, msg) {
    let player;
    if (msg.t === "rejoin") {
      player = this.room.players.find((p) => p.token === msg.token);
      if (!player) {
        ws.send(JSON.stringify({ t: "unknown" }));
        return false;
      }
      for (const s of this.sockets(ws)) {
        if (s.id !== player.id) continue;
        s.ws.serializeAttachment(null);
        s.ws.close(4001, "Se abrió en otra pestaña");
      }
    } else if (msg.t === "join") {
      player = join(this.room, msg.name, msg.hostToken, msg.mascot);
    } else return false;
    ws.serializeAttachment({ id: player.id });
    ws.send(JSON.stringify({ t: "welcome", token: player.token }));
    return true;
  }

  // Guarda solo si algo cambió. Cada guardado cuenta para el tope de la sala.
  async save() {
    if (JSON.stringify(this.room) === this.saved) return;
    this.room.writes++;
    this.saved = JSON.stringify(this.room);
    await this.ctx.storage.put("room", this.room);
  }

  async publish(closing) {
    const room = this.room;
    let sockets = this.sockets(closing);
    // Quien fue retirado de la sala se desconecta.
    for (const { ws, id } of sockets) {
      if (room.players.some((p) => p.id === id)) continue;
      ws.serializeAttachment(null);
      ws.close(4003, "Te quitaron de la sala");
    }
    sockets = sockets.filter(({ id }) => room.players.some((p) => p.id === id));
    const online = [...new Set(sockets.map((s) => s.id))];
    const now = Date.now();
    if (!room.hostId || online.includes(room.hostId)) room.hostAwaySince = null;
    else room.hostAwaySince ??= now;
    const wasEmpty = room.emptySince !== null;
    room.emptySince = online.length ? null : room.emptySince ?? now;

    if (room.writes >= LIMITS.writesPerRoom) {
      return this.shutdown("Esta sala llegó a su límite de uso. Creen otra para seguir jugando.");
    }
    await this.save();
    if (!online.length && !wasEmpty) await this.ctx.storage.setAlarm(deadline(room, this.speed).at);

    for (const { ws, id } of sockets) {
      try { ws.send(JSON.stringify(viewFor(room, id, online, now))); } catch { /* se está cerrando */ }
    }
  }

  async webSocketClose(ws) {
    if (this.room && ws.deserializeAttachment()?.id) await this.publish(ws);
  }

  async webSocketError(ws) {
    if (this.room && ws.deserializeAttachment()?.id) await this.publish(ws);
  }

  async shutdown(message) {
    const { code } = this.room;
    this.room = null;
    this.saved = "null";
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.serializeAttachment(null);
        ws.send(JSON.stringify({ t: "closed", message }));
        ws.close(4004, "Sala cerrada");
      } catch { /* ya estaba cerrada */ }
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    await this.env.PORTERO.getByName("portero").close(code);
  }

  // Cierra la sala si ya caducó; si hubo actividad, vuelve a revisar más tarde.
  async alarm() {
    if (!this.room) return this.ctx.storage.deleteAll();
    const room = this.room;
    room.createdAt ??= Date.now();
    room.lastActivity ??= Date.now();
    room.writes ??= 0;
    room.emptySince = this.sockets().length ? null : room.emptySince ?? Date.now();
    const { at, reason } = deadline(room, this.speed);
    if (Date.now() >= at) return this.shutdown(reason);
    await this.save();
    await this.ctx.storage.setAlarm(at);
  }
}
