import { randomInt } from './dice';
import { ID_CHARS, MAX_TABLE, currentRound, setResult, showId, type Round, type Tournament, type TournamentRules, type TournamentTable } from './tournament';

/** Torneos conectados: lo que comparten la app y el servidor (`server/`). */

export interface LiveView {
  /** Sube con cada cambio del torneo. */
  version: number;
  doc: Tournament;
  /** Jugadores con un teléfono y si está conectado ahora. */
  seats: Record<string, boolean>;
  /** Mesa → jugador cuyo teléfono lleva la partida. */
  phones: Record<string, string>;
}

export type ClientMsg =
  | { type: 'org'; key: string }
  | { type: 'join'; key: string; token: string }
  | { type: 'refresh' }
  | { type: 'put'; base: number; doc: Tournament }
  | { type: 'freePlayer'; playerId: string }
  | { type: 'freeTable'; tableId: string }
  | { type: 'claim'; playerId: string }
  | { type: 'release' }
  | { type: 'phone'; tableId: string; on: boolean }
  | { type: 'result'; tableId: string; places: Record<string, number> };

export type LiveError = 'notfound' | 'key' | 'invalid' | 'taken';

export type ServerMsg =
  | (LiveView & { type: 'state'; you: string | null; joinKey?: string; /** Respuesta a un `put` aceptado. */ ack?: boolean })
  | { type: 'error'; code: LiveError };

/* ---------- Códigos ---------- */

export const JOIN_LENGTH = 6;
export const ORG_LENGTH = 16;
const ID_LENGTH = 8;

export const randomKey = (length: number) => Array.from({ length }, () => ID_CHARS[randomInt(ID_CHARS.length) - 1]).join('');

/** "K7MQ-2XRD-ABC-234" */
export const showCode = (id: string, key: string) => [showId(id), ...(key.match(new RegExp(`.{1,${key.length === JOIN_LENGTH ? 3 : 4}}`, 'g')) ?? [])].join('-');

/** Lee un código escrito a mano o el enlace completo del QR. */
export function parseCode(text: string): { id: string; key: string; role: 'org' | 'player' } | null {
  const part = text.includes('/entrar/') ? text.slice(text.indexOf('/entrar/') + 8) : text;
  const code = part.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if ([...code].some((ch) => !ID_CHARS.includes(ch))) return null;
  const id = code.slice(0, ID_LENGTH);
  const key = code.slice(ID_LENGTH);
  if (key.length === JOIN_LENGTH) return { id, key, role: 'player' };
  if (key.length === ORG_LENGTH) return { id, key, role: 'org' };
  return null;
}

/* ---------- Validar lo que llega de la red ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const int = (v: unknown, min: number, max: number): v is number => num(v, min, max) && Number.isInteger(v);
const time = (v: unknown): v is number | null => v === null || int(v, 0, 1e14);
const list = (v: unknown, max: number): v is unknown[] => Array.isArray(v) && v.length <= max;
const keysOk = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
const oneOf = (v: unknown, options: string[]) => typeof v === 'string' && options.includes(v);

/** Puestos de exactamente esos jugadores, con al menos un primero. */
export function placesOk(v: unknown, ids: string[]): v is Record<string, number> {
  return isObj(v) && keysOk(v, ids) && ids.every((id) => int(v[id], 1, MAX_TABLE)) && ids.some((id) => v[id] === 1);
}

function rulesOk(r: unknown): r is TournamentRules {
  return isObj(r) && keysOk(r, ['rounds', 'points', 'ties', 'minutes', 'timeout', 'tiebreak', 'roundMinutes'])
    && int(r.rounds, 1, 50) && list(r.points, 6) && r.points.every((p) => num(p, 0, 99))
    && oneOf(r.ties, ['best', 'split']) && oneOf(r.timeout, ['turn', 'now', 'warn']) && oneOf(r.tiebreak, ['shared', 'wins', 'opponents'])
    && isObj(r.minutes) && keysOk(r.minutes, ['2', '3', '4']) && Object.values(r.minutes).every((m) => num(m, 1, 180))
    && num(r.roundMinutes, 0, 600);
}

/** Acepta el torneo tal cual o lo rechaza; nunca lo modifica. */
export function isTournament(v: unknown): v is Tournament {
  if (!isObj(v) || !keysOk(v, ['id', 'name', 'createdAt', 'startedAt', 'endedAt', 'rules', 'players', 'rounds'])) return false;
  if (typeof v.id !== 'string' || v.id.length !== ID_LENGTH || [...v.id].some((ch) => !ID_CHARS.includes(ch))) return false;
  if (!text(v.name, 60) || !int(v.createdAt, 0, 1e14) || !time(v.startedAt) || !time(v.endedAt) || !rulesOk(v.rules)) return false;
  if (!list(v.players, 500) || !list(v.rounds, 50)) return false;
  const ids = new Set<string>();
  for (const p of v.players) {
    if (!isObj(p) || !keysOk(p, ['id', 'name', 'dropped']) || !text(p.id, 40) || !text(p.name, 60) || typeof p.dropped !== 'boolean' || ids.has(p.id)) return false;
    ids.add(p.id);
  }
  return v.rounds.every((r) => {
    if (!isObj(r) || !keysOk(r, ['startedAt', 'tables']) || !time(r.startedAt) || !list(r.tables, 300)) return false;
    const seen = new Set<string>();
    return r.tables.every((x) => {
      if (!isObj(x) || !keysOk(x, ['id', 'playerIds', 'places']) || !text(x.id, 40) || seen.has(x.id) || !list(x.playerIds, 500)) return false;
      seen.add(x.id);
      for (const p of x.playerIds) {
        if (typeof p !== 'string' || !ids.has(p) || seen.has(p)) return false;
        seen.add(p);
      }
      return x.places === null || placesOk(x.places, x.playerIds as string[]);
    });
  });
}

/* ---------- Juntar cambios ---------- */

/** Igualdad por contenido, sin importar el orden de las claves. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}

const pick = <T,>(base: T, local: T, server: T): T => (same(local, base) ? server : local);

/**
 * Cambios del organizador (`local`) y del servidor (`server`) hechos a partir de `base`.
 * Si los dos cambiaron lo mismo, manda el organizador. Los resultados se juntan mesa por mesa.
 */
export function mergeTournament(base: Tournament, local: Tournament, server: Tournament): Tournament {
  const tables = (rounds: Round[]) => new Map(rounds.flatMap((r) => r.tables.map((x): [string, TournamentTable] => [x.id, x])));
  const [before, remote] = [tables(base.rounds), tables(server.rounds)];
  const rounds = same(local.rounds, base.rounds) ? server.rounds : local.rounds.map((r) => ({
    ...r,
    tables: r.startedAt == null ? r.tables : r.tables.map((x) => {
      const [b, s] = [before.get(x.id), remote.get(x.id)];
      if (!b || !s || !same(x.playerIds, s.playerIds)) return x;
      return { ...x, places: pick(b.places, x.places, s.places) };
    }),
  }));
  return {
    ...local,
    name: pick(base.name, local.name, server.name),
    startedAt: pick(base.startedAt, local.startedAt, server.startedAt),
    endedAt: pick(base.endedAt, local.endedAt, server.endedAt),
    rules: pick(base.rules, local.rules, server.rules),
    players: pick(base.players, local.players, server.players),
    rounds,
  };
}

/* ---------- Sala: lo que guarda el servidor ---------- */

export interface Room {
  version: number;
  doc: Tournament;
  /** SHA-256 del código privado del organizador. */
  orgHash: string;
  joinKey: string;
  /** Jugador → SHA-256 de la clave de su teléfono. */
  seats: Record<string, string>;
  phones: Record<string, string>;
}

/** Quién manda el mensaje: el organizador o el teléfono con esa clave. */
export type Sender = { org: true } | { org: false; token: string };

export const seatOf = (room: Room, token: string) => Object.keys(room.seats).find((id) => room.seats[id] === token) ?? null;

/** Mesa en juego de la ronda actual (sin resultado todavía). */
export function openTable(t: Tournament, tableId: string): TournamentTable | null {
  const r = currentRound(t);
  if (!r || r.startedAt == null || t.endedAt) return null;
  return r.tables.find((x) => x.id === tableId && !x.places) ?? null;
}

const without = <T,>(o: Record<string, T>, drop: (key: string, v: T) => boolean) => Object.fromEntries(Object.entries(o).filter(([k, v]) => !drop(k, v)));

/** Quita los teléfonos de mesas que ya no existen o jugadores que ya no están en ellas. */
function prune(room: Room): Room {
  const players = new Set(room.doc.players.map((p) => p.id));
  const seats = without(room.seats, (id) => !players.has(id));
  const phones = without(room.phones, (tableId, playerId) => !seats[playerId] || !openTable(room.doc, tableId)?.playerIds.includes(playerId));
  return { ...room, seats, phones };
}

/** Aplica un mensaje. Devuelve la misma sala si no cambia nada. */
export function applyMessage(room: Room, from: Sender, msg: ClientMsg): Room | { error: LiveError } {
  if (from.org) {
    switch (msg.type) {
      case 'put':
        // Alguien cambió el torneo antes: quien envía recibe el estado nuevo, junta los cambios y reintenta.
        if (msg.base !== room.version) return room;
        if (!isTournament(msg.doc) || msg.doc.id !== room.doc.id) return { error: 'invalid' };
        return prune({ ...room, doc: msg.doc, version: room.version + 1 });
      case 'freePlayer':
        return prune({ ...room, seats: without(room.seats, (id) => id === msg.playerId) });
      case 'freeTable':
        return { ...room, phones: without(room.phones, (id) => id === msg.tableId) };
      default:
        return room;
    }
  }
  const me = seatOf(room, from.token);
  switch (msg.type) {
    case 'claim': {
      if (!room.doc.players.some((p) => p.id === msg.playerId)) return room;
      if (Object.hasOwn(room.seats, msg.playerId)) return me === msg.playerId ? room : { error: 'taken' };
      const seats = without(room.seats, (id) => id === me);
      return prune({ ...room, seats: { ...seats, [msg.playerId]: from.token } });
    }
    case 'release':
      return me ? prune({ ...room, seats: without(room.seats, (id) => id === me) }) : room;
    case 'phone': {
      const mine = Object.hasOwn(room.phones, msg.tableId) ? room.phones[msg.tableId] : null;
      if (!me || !openTable(room.doc, msg.tableId)?.playerIds.includes(me)) return room;
      if (mine && mine !== me) return { error: 'taken' };
      if (!msg.on) return mine ? { ...room, phones: without(room.phones, (id) => id === msg.tableId) } : room;
      return mine ? room : { ...room, phones: { ...room.phones, [msg.tableId]: me } };
    }
    case 'result': {
      const table = openTable(room.doc, msg.tableId);
      // Con resultado ya anotado, solo el organizador lo cambia.
      if (!me || !table || room.phones[msg.tableId] !== me) return room;
      if (!placesOk(msg.places, table.playerIds)) return { error: 'invalid' };
      const doc = setResult(room.doc, room.doc.rounds.length - 1, table.id, msg.places);
      return prune({ ...room, doc, version: room.version + 1 });
    }
    default:
      return room;
  }
}
