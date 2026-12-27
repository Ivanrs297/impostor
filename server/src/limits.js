// Topes para no salir nunca del plan gratis de Cloudflare.
// El límite diario más estrecho es de 100,000 filas escritas:
//   60 salas × 1,500 escrituras = 90,000, y queda margen para alarmas y el portero.
const MIN = 60_000;

export const LIMITS = {
  roomsPerDay: 60,          // en total, entre todos los que usen el juego
  activeRooms: 20,          // abiertas al mismo tiempo
  writesPerRoom: 1500,      // unas 25 partidas seguidas con 10 jugadores
  waitingSockets: 10,       // conexiones por sala que todavía no ponen su nombre
  waitingMs: 5 * MIN,
  burst: 20,                // mensajes seguidos por celular…
  perSecond: 3,             // …y ritmo sostenido
};

export const TTL = {
  empty: 10 * MIN,          // nadie conectado
  idle: 30 * MIN,           // conectados, pero sin que pase nada
  life: 6 * 60 * MIN,       // duración máxima
};

export function deadline(room, speed = 1) {
  const ends = [
    [room.createdAt + TTL.life / speed, "La sala llegó a su duración máxima de 6 horas. Creen otra para seguir."],
    [room.lastActivity + TTL.idle / speed, "La sala se cerró por 30 minutos sin actividad."],
  ];
  if (room.emptySince !== null) ends.push([room.emptySince + TTL.empty / speed, "La sala se cerró porque no quedaba nadie."]);
  const [at, reason] = ends.sort((a, b) => a[0] - b[0])[0];
  return { at, reason };
}

export const newDoor = () => ({ day: "", created: 0, active: {} });

// Reserva un lugar para una sala nueva. Devuelve un mensaje si no hay cupo.
export function reserve(door, code, now, speed = 1) {
  const day = new Date(now).toISOString().slice(0, 10);
  if (door.day !== day) Object.assign(door, { day, created: 0 });
  for (const [c, expires] of Object.entries(door.active)) if (expires <= now) delete door.active[c];
  if (door.created >= LIMITS.roomsPerDay) return "Se acabaron las salas de hoy. Mañana hay más; mientras, jueguen con un solo celular.";
  if (Object.keys(door.active).length >= LIMITS.activeRooms) return "Hay demasiadas salas abiertas. Intenta en unos minutos o jueguen con un solo celular.";
  door.created++;
  door.active[code] = now + TTL.life / speed + MIN;
  return null;
}

// Cubeta de mensajes por conexión. Devuelve false si va demasiado rápido.
export function allow(bucket, now) {
  bucket.tokens = Math.min(LIMITS.burst, bucket.tokens + ((now - bucket.at) / 1000) * LIMITS.perSecond);
  bucket.at = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens--;
  return true;
}
