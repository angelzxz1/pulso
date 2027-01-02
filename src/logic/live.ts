import { randomInt } from './dice';
import type { Game } from './types';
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

export type Saves = Record<string, 'mine' | 'other'>;

export type ClientMsg =
  | { type: 'org'; key: string }
  | { type: 'join'; key: string; token: string }
  | { type: 'refresh' }
  | { type: 'put'; base: number; doc: Tournament }
  /** Mostrar u ocultar los resultados a quien busque el ID. */
  | { type: 'hide'; on: boolean }
  /** Borra el torneo del servidor. */
  | { type: 'erase' }
  | { type: 'freePlayer'; playerId: string }
  | { type: 'freeTable'; tableId: string }
  | { type: 'claim'; playerId: string }
  | { type: 'release' }
  | { type: 'phone'; tableId: string; on: boolean }
  /** Respaldo de la partida de la mesa, en pausa. */
  | { type: 'save'; tableId: string; game: Game }
  | { type: 'load'; tableId: string }
  | { type: 'result'; tableId: string; places: Record<string, number> };

export type LiveError = 'notfound' | 'key' | 'invalid' | 'taken';

export type ServerMsg =
  | (LiveView & { type: 'state'; you: string | null; joinKey?: string; /** Solo al organizador. */ hidden?: boolean; /** Mesas con respaldo: hecho por este teléfono o por otro. */ saves: Saves; /** Respuesta a un `put` aceptado. */ ack?: boolean })
  | { type: 'game'; tableId: string; game: Game }
  | { type: 'erased' }
  | { type: 'error'; code: LiveError };

/* ---------- Códigos ---------- */

export const JOIN_LENGTH = 6;
export const ORG_LENGTH = 16;
export const ID_LENGTH = 8;

export const isId = (v: string) => v.length === ID_LENGTH && [...v].every((ch) => ID_CHARS.includes(ch));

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

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
export const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
export const num = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
export const int = (v: unknown, min: number, max: number): v is number => num(v, min, max) && Number.isInteger(v);
export const time = (v: unknown): v is number | null => v === null || int(v, 0, 1e14);
export const list = (v: unknown, max: number): v is unknown[] => Array.isArray(v) && v.length <= max;
export const keysOk = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
export const oneOf = (v: unknown, options: string[]) => typeof v === 'string' && options.includes(v);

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
  if (typeof v.id !== 'string' || !isId(v.id)) return false;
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

/** Una partida de la mesa con esos jugadores, con todo lo que la app necesita para abrirla. */
export function savedGameOk(v: unknown, tableId: string, ids: string[]): v is Game {
  const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  const who = (x: unknown) => x === null || (typeof x === 'string' && ids.includes(x));
  const numbers = (x: unknown, keys: string[]) => isObj(x) && keysOk(x, keys) && Object.values(x).every(finite);
  if (!isObj(v) || !text(v.id, 60) || !isObj(v.settings) || !isObj(v.tournament) || !list(v.players, MAX_TABLE) || v.players.length !== ids.length) return false;
  const { settings, tournament: t } = v;
  if (settings.clockMode !== 'bank' || settings.playerCount !== ids.length || ![settings.startingLife, settings.bankMinutes, settings.perTurnMinutes].every(finite)) return false;
  if (!text(t.id, 20) || t.tableId !== tableId || !finite(t.round) || !finite(t.table) || !oneOf(t.timeout, ['turn', 'now', 'warn'])) return false;
  if (!list(t.outs, ids.length) || !t.outs.every((x) => typeof x === 'string' && ids.includes(x))) return false;
  if (v.runningPlayerId !== null || v.runningSince !== null || ![v.elapsedMs, v.startedAt, v.turn, v.round].every(finite) || typeof v.endDismissed !== 'boolean') return false;
  if (![v.lastRunningPlayerId, v.monarch, v.initiative, v.starterId, v.firstPlayerId, v.turnPlayerId].every(who)) return false;
  const seen = new Set<unknown>();
  return v.players.every((p) => {
    if (!isObj(p) || typeof p.id !== 'string' || !ids.includes(p.id) || seen.has(p.id) || seen.has(p.seat)) return false;
    seen.add(p.id).add(p.seat);
    return int(p.seat, 0, ids.length - 1) && text(p.name, 60) && typeof p.color === 'string' && /^#[0-9A-F]{6}$/i.test(p.color)
      && [p.life, p.poison, p.energy, p.experience, p.commanderTax, p.clockMs, p.usedMs].every(finite)
      && numbers(p.mana, ['W', 'U', 'B', 'R', 'G', 'C']) && numbers(p.commanderDamage, ids.filter((id) => id !== p.id))
      && typeof p.linkCommanderDamageToLife === 'boolean' && (p.outOverride === undefined || oneOf(p.outOverride, ['in', 'out']))
      && list(p.tokens, 200) && p.tokens.every((x) => isObj(x) && text(x.id, 60) && typeof x.name === 'string' && typeof x.description === 'string' && finite(x.count))
      && list(p.log, 300) && p.log.every((x) => isObj(x) && [x.from, x.to, x.at, x.elapsedMs, x.round].every(finite) && (x.by === undefined || who(x.by)));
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
  /** El organizador ocultó los resultados. */
  hidden: boolean;
  /** Último cambio: de ahí se cuentan los 90 días. */
  touchedAt: number;
}

/** Lo que queda a los 90 días: los resultados, sin teléfonos. Sin ningún resultado no queda nada. */
export function expire(room: Room): Room | null {
  return room.doc.rounds.some((r) => r.tables.some((x) => x.places)) ? { ...room, seats: {}, phones: {} } : null;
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

/** ¿Lleva ese teléfono la partida de la mesa? Devuelve la mesa. */
export function heldTable(room: Room, from: Sender, tableId: string): TournamentTable | null {
  if (from.org) return null;
  const me = seatOf(room, from.token);
  return me && Object.hasOwn(room.phones, tableId) && room.phones[tableId] === me ? openTable(room.doc, tableId) : null;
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
      case 'hide':
        return { ...room, hidden: msg.on === true };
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
