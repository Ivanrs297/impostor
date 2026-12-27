import { DurableObject } from "cloudflare:workers";
import { GameError, act, join, leave, newRoom, viewFor } from "./game.js";

const ALPHABET = "BCDFGHJKLMNPQRSTVWXZ23456789"; // sin vocales ni 0/1, para no confundir ni formar palabras
const CODE = /^[BCDFGHJKLMNPQRSTVWXZ23456789]{5}$/;
const IDLE_MS = 6 * 60 * 60 * 1000;
const MAX_MESSAGE = 2048;

const newCode = () =>
  [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ALPHABET[b % ALPHABET.length]).join("");

const allowedOrigin = (origin) =>
  !origin || origin === "https://ivanrs297.github.io" || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (!allowedOrigin(origin)) return new Response("Origen no permitido", { status: 403 });
    const headers = { "Access-Control-Allow-Origin": origin ?? "*", Vary: "Origin" };
    const { pathname } = new URL(request.url);

    if (request.method === "POST" && pathname === "/salas") {
      for (let i = 0; i < 5; i++) {
        const code = newCode();
        const hostToken = await env.SALAS.getByName(code).create(code);
        if (hostToken) return Response.json({ code, hostToken }, { headers });
      }
      return new Response("Intenta de nuevo", { status: 503, headers });
    }

    const code = pathname.match(/^\/salas\/([^/]+)$/)?.[1];
    if (code && CODE.test(code)) {
      if (request.headers.get("Upgrade") !== "websocket") return new Response("Se esperaba WebSocket", { status: 426, headers });
      return env.SALAS.getByName(code).fetch(request);
    }
    return new Response("No encontrado", { status: 404, headers });
  },
};

export class Sala extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    ctx.blockConcurrencyWhile(async () => { this.room = (await ctx.storage.get("room")) ?? null; });
  }

  async create(code) {
    if (this.room) return null;
    this.room = newRoom(code, crypto.randomUUID());
    const { hostToken } = this.room;
    await this.ctx.storage.put("room", this.room);
    await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    return hostToken;
  }

  async fetch() {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    if (!this.room) {
      server.send(JSON.stringify({ t: "gone" }));
      server.close(4004, "La sala no existe");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  sockets(except) {
    return this.ctx.getWebSockets()
      .filter((ws) => ws !== except && ws.readyState === WebSocket.OPEN)
      .map((ws) => ({ ws, id: ws.deserializeAttachment()?.id }))
      .filter(({ id }) => id);
  }

  async webSocketMessage(ws, raw) {
    if (!this.room || typeof raw !== "string" || raw.length > MAX_MESSAGE) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== "object" || typeof msg.t !== "string") return;

    try {
      const id = ws.deserializeAttachment()?.id;
      if (!id) {
        if (!this.enter(ws, msg)) return;
      } else if (msg.t === "leave") {
        leave(this.room, id, this.sockets(ws).map((s) => s.id));
        ws.serializeAttachment(null);
        ws.close(4000, "Saliste de la sala");
      } else {
        act(this.room, id, msg, Date.now());
      }
    } catch (error) {
      if (!(error instanceof GameError)) throw error;
      ws.send(JSON.stringify({ t: "error", message: error.message }));
      return;
    }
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
      player = join(this.room, msg.name, msg.hostToken);
    } else return false;
    ws.serializeAttachment({ id: player.id });
    ws.send(JSON.stringify({ t: "welcome", token: player.token }));
    return true;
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
    if (!room.hostId || online.includes(room.hostId)) room.hostAwaySince = null;
    else room.hostAwaySince ??= Date.now();

    await this.ctx.storage.put("room", room);
    const now = Date.now();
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

  // Borra la sala cuando ya no queda nadie conectado.
  async alarm() {
    if (this.sockets().length) {
      await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
      return;
    }
    this.room = null;
    await this.ctx.storage.deleteAll();
  }
}
