import { randomInt } from './dice';
import { newId } from './id';

export interface TournamentRules {
  rounds: number;
  /** Puntos del 1.º al 4.º. Más abajo no se reciben. */
  points: number[];
  /** Empate en la mesa: todos reciben lo del mejor puesto, o se reparte lo de los puestos que ocupan. */
  ties: 'best' | 'split';
  /** Minutos por jugador según el tamaño de la mesa. */
  minutes: { 2: number; 3: number; 4: number };
  /** Sin tiempo: pierde al pasar el turno, al instante, o solo se avisa. */
  timeout: 'turn' | 'now' | 'warn';
  /** Igualdad en la tabla general. */
  tiebreak: 'shared' | 'wins' | 'opponents';
  /** Límite de la ronda en minutos; 0 = sin límite. */
  roundMinutes: number;
}

export interface TournamentPlayer {
  id: string;
  name: string;
  dropped: boolean;
}

export interface TournamentTable {
  id: string;
  playerIds: string[];
  /** Puesto de cada jugador; null mientras no haya resultado. Los empatados comparten puesto (1, 2, 2, 4). */
  places: Record<string, number> | null;
}

export interface Round {
  /** null: las mesas todavía se pueden cambiar. */
  startedAt: number | null;
  tables: TournamentTable[];
}

export interface Tournament {
  /** Código único del torneo, sin letras que se confundan. */
  id: string;
  name: string;
  createdAt: number;
  startedAt: number | null;
  endedAt: number | null;
  rules: TournamentRules;
  players: TournamentPlayer[];
  rounds: Round[];
}

export interface Standing {
  player: TournamentPlayer;
  place: number;
  points: number;
  wins: number;
  played: number;
  /** Promedio de puntos de los rivales que enfrentó. */
  opponents: number;
}

export const DEFAULT_RULES: TournamentRules = {
  rounds: 3,
  points: [5, 2, 1, 0],
  ties: 'best',
  minutes: { 2: 15, 3: 15, 4: 13 },
  timeout: 'turn',
  tiebreak: 'shared',
  roundMinutes: 0,
};

export const MIN_PLAYERS = 2;
export const MAX_TABLE = 6;
/** Sin letras ni números que se confundan. */
export const ID_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function tournamentId(): string {
  return Array.from({ length: 8 }, () => ID_CHARS[randomInt(ID_CHARS.length) - 1]).join('');
}

/** "K7MQ-2XRD" */
export const showId = (id: string) => `${id.slice(0, 4)}-${id.slice(4)}`;

export function createTournament(name: string, rules: TournamentRules, now: number): Tournament {
  return {
    id: tournamentId(), name, createdAt: now, startedAt: null, endedAt: null,
    rules: structuredClone(rules), players: [], rounds: [],
  };
}

/** Las menos mesas posibles, lo más parejas posible: 10 → 4, 3, 3; 9 → 3, 3, 3; 5 → 3, 2. */
export function tableSizes(n: number): number[] {
  const tables = Math.ceil(n / 4);
  return Array.from({ length: tables }, (_, i) => Math.floor(n / tables) + (i < n % tables ? 1 : 0));
}

export const nameKey = (name: string) => name.trim().toLocaleLowerCase('es');

export function nameTaken(t: Tournament, name: string, exceptId?: string): boolean {
  return t.players.some((p) => p.id !== exceptId && nameKey(p.name) === nameKey(name));
}

/** Agrega los nombres que no estén ya en la lista. Solo antes de empezar. */
export function addPlayers(t: Tournament, names: string[]): Tournament {
  if (t.startedAt) return t;
  let next = t;
  for (const raw of names) {
    const name = raw.trim().slice(0, 30);
    if (!name || nameTaken(next, name)) continue;
    next = { ...next, players: [...next.players, { id: newId(), name, dropped: false }] };
  }
  return next;
}

export function renamePlayer(t: Tournament, id: string, name: string): Tournament {
  const clean = name.trim();
  if (!clean || nameTaken(t, clean, id)) return t;
  return { ...t, players: t.players.map((p) => (p.id === id ? { ...p, name: clean } : p)) };
}

export const active = (t: Tournament) => t.players.filter((p) => !p.dropped);
export const currentRound = (t: Tournament): Round | undefined => t.rounds.at(-1);
export const isDraft = (r: Round | undefined) => !!r && r.startedAt == null;
export const roundDone = (r: Round | undefined) => !!r && r.startedAt != null && r.tables.every((x) => x.places);

function mapRound(t: Tournament, index: number, fn: (r: Round) => Round): Tournament {
  return { ...t, rounds: t.rounds.map((r, i) => (i === index ? fn(r) : r)) };
}
const mapDraft = (t: Tournament, fn: (tables: TournamentTable[]) => TournamentTable[]) =>
  isDraft(currentRound(t))
    ? mapRound(t, t.rounds.length - 1, (r) => ({ ...r, tables: fn(r.tables).filter((x) => x.playerIds.length) }))
    : t;

/** Antes de empezar se borra de la lista; después queda como retirado y conserva sus puntos. */
export function dropPlayer(t: Tournament, id: string): Tournament {
  if (!t.startedAt) return { ...t, players: t.players.filter((p) => p.id !== id) };
  const next = { ...t, players: t.players.map((p) => (p.id === id ? { ...p, dropped: true } : p)) };
  return mapDraft(next, (tables) => tables.map((x) => ({ ...x, playerIds: x.playerIds.filter((p) => p !== id) })));
}

/** Deshace un retiro por error. Si las mesas están en preparación, entra en la más chica. */
export function restorePlayer(t: Tournament, id: string): Tournament {
  const next = { ...t, players: t.players.map((p) => (p.id === id ? { ...p, dropped: false } : p)) };
  return mapDraft(next, (tables) => {
    if (!tables.length) return [{ id: newId(), playerIds: [id], places: null }];
    const small = tables.reduce((a, b) => (b.playerIds.length < a.playerIds.length ? b : a));
    return tables.map((x) => (x === small ? { ...x, playerIds: [...x.playerIds, id] } : x));
  });
}

function shuffle<T>(list: T[], rnd: (n: number) => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1) - 1;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Primera ronda al azar; después por puntaje, y al azar entre los que tienen los mismos puntos. */
export function pairTables(t: Tournament, rnd: (n: number) => number = randomInt): TournamentTable[] {
  const score = new Map(standings(t).map((s) => [s.player.id, s.points]));
  const order = shuffle(active(t), rnd).sort((a, b) => score.get(b.id)! - score.get(a.id)!);
  let from = 0;
  return tableSizes(order.length).map((size) => ({
    id: newId(), places: null, playerIds: order.slice(from, (from += size)).map((p) => p.id),
  }));
}

/** Empieza el torneo o prepara la ronda siguiente, con las mesas por confirmar. */
export function prepareRound(t: Tournament, now: number, rnd?: (n: number) => number): Tournament {
  if (t.endedAt || active(t).length < MIN_PLAYERS || (t.rounds.length && !roundDone(currentRound(t)))) return t;
  return {
    ...t,
    startedAt: t.startedAt ?? now,
    rules: { ...t.rules, rounds: Math.max(t.rules.rounds, t.rounds.length + 1) },
    rounds: [...t.rounds, { startedAt: null, tables: pairTables(t, rnd) }],
  };
}

/** Vuelve a repartir las mesas de la ronda en preparación. */
export function reshuffle(t: Tournament, rnd?: (n: number) => number): Tournament {
  if (!isDraft(currentRound(t))) return t;
  const before = { ...t, rounds: t.rounds.slice(0, -1) };
  return mapDraft(t, () => pairTables(before, rnd));
}

/** `tableId` null: a una mesa nueva. */
export function movePlayer(t: Tournament, playerId: string, tableId: string | null): Tournament {
  return mapDraft(t, (tables) => {
    const next = tables.map((x) => {
      const rest = x.playerIds.filter((p) => p !== playerId);
      return { ...x, playerIds: x.id === tableId ? [...rest, playerId] : rest };
    });
    return tableId ? next : [...next, { id: newId(), playerIds: [playerId], places: null }];
  });
}

export function swapPlayers(t: Tournament, a: string, b: string): Tournament {
  const swap = (p: string) => (p === a ? b : p === b ? a : p);
  return mapDraft(t, (tables) => tables.map((x) => ({ ...x, playerIds: x.playerIds.map(swap) })));
}

export const tablesOk = (r: Round) => r.tables.length > 0 && r.tables.every((x) => x.playerIds.length >= 2 && x.playerIds.length <= MAX_TABLE);

export function startRound(t: Tournament, now: number): Tournament {
  const r = currentRound(t);
  return r && isDraft(r) && tablesOk(r) ? mapRound(t, t.rounds.length - 1, (x) => ({ ...x, startedAt: now })) : t;
}

/** Vuelve a la preparación de mesas; solo si nadie ha anotado un resultado. */
export function editTables(t: Tournament): Tournament {
  const r = currentRound(t);
  if (!r || t.endedAt || r.tables.some((x) => x.places)) return t;
  const gone = new Set(t.players.filter((p) => p.dropped).map((p) => p.id));
  const draft = mapRound(t, t.rounds.length - 1, (x) => ({ ...x, startedAt: null }));
  return mapDraft(draft, (tables) => tables.map((x) => ({ ...x, playerIds: x.playerIds.filter((p) => !gone.has(p)) })));
}

/** 1, 3, 3, 4 → 1, 2, 2, 4: el puesto es uno más que los que quedaron por encima. */
export function normalizePlaces(places: Record<string, number>): Record<string, number> {
  const all = Object.values(places);
  return Object.fromEntries(Object.entries(places).map(([id, v]) => [id, 1 + all.filter((o) => o < v).length]));
}

export function setResult(t: Tournament, round: number, tableId: string, places: Record<string, number> | null): Tournament {
  if (t.rounds[round]?.startedAt == null) return t;
  return mapRound(t, round, (r) => ({
    ...r,
    tables: r.tables.map((x) => {
      if (x.id !== tableId) return x;
      if (!places) return { ...x, places: null };
      if (!x.playerIds.every((id) => places[id] >= 1)) return x;
      return { ...x, places: normalizePlaces(Object.fromEntries(x.playerIds.map((id) => [id, places[id]]))) };
    }),
  }));
}

/** Puntos de cada jugador de una mesa, con los empates según las reglas. */
export function tablePoints(rules: TournamentRules, places: Record<string, number>): Record<string, number> {
  const all = Object.values(places);
  const at = (place: number) => rules.points[place - 1] ?? 0;
  return Object.fromEntries(
    Object.entries(places).map(([id, place]) => {
      if (rules.ties === 'best') return [id, at(place)];
      const tied = all.filter((v) => v === place).length;
      let sum = 0;
      for (let i = 0; i < tied; i++) sum += at(place + i);
      return [id, sum / tied];
    }),
  );
}

export function standings(t: Tournament): Standing[] {
  const acc = new Map(t.players.map((p) => [p.id, { points: 0, wins: 0, played: 0, rivals: [] as string[] }]));
  for (const table of t.rounds.flatMap((r) => r.tables)) {
    if (!table.places) continue;
    const pts = tablePoints(t.rules, table.places);
    for (const id of table.playerIds) {
      const a = acc.get(id);
      if (!a) continue;
      a.points += pts[id];
      a.played += 1;
      if (table.places[id] === 1) a.wins += 1;
      a.rivals.push(...table.playerIds.filter((o) => o !== id));
    }
  }
  const round = (v: number) => Math.round(v * 100) / 100;
  const rows = t.players.map((player) => {
    const a = acc.get(player.id)!;
    const rivals = a.rivals.reduce((sum, id) => sum + (acc.get(id)?.points ?? 0), 0);
    return {
      player, place: 0, points: round(a.points), wins: a.wins, played: a.played,
      opponents: a.rivals.length ? round(rivals / a.rivals.length) : 0,
    };
  });
  const extra = (r: Standing) => (t.rules.tiebreak === 'wins' ? r.wins : t.rules.tiebreak === 'opponents' ? r.opponents : 0);
  const cmp = (a: Standing, b: Standing) => b.points - a.points || extra(b) - extra(a);
  rows.sort((a, b) => cmp(a, b) || a.player.name.localeCompare(b.player.name, 'es'));
  rows.forEach((r, i) => {
    r.place = i > 0 && cmp(rows[i - 1], r) === 0 ? rows[i - 1].place : i + 1;
  });
  return rows;
}

export function minutesFor(rules: TournamentRules, size: number): number {
  return rules.minutes[Math.min(4, Math.max(2, size)) as 2 | 3 | 4];
}

/** Excel separa con ";" donde los decimales llevan coma, y con "," en el resto. */
export const csvSeparator = (locale?: string) => ((1.5).toLocaleString(locale).includes(',') ? ';' : ',');

export function toCsv(rows: (string | number)[][], sep: string): string {
  const cell = (v: string | number) => {
    if (typeof v === 'number') return sep === ';' ? String(v).replace('.', ',') : String(v);
    // Un nombre que empieza con =, +, - o @ se abriría como fórmula.
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /["\r\n,;]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return '\uFEFF' + rows.map((r) => r.map(cell).join(sep)).join('\r\n') + '\r\n';
}

export function standingsCsv(t: Tournament, sep = csvSeparator()): string {
  return toCsv([
    ['Torneo', 'Puesto', 'Jugador', 'Puntos', 'Primeros lugares', 'Rondas jugadas', 'Promedio de puntos de rivales', 'Retirado'],
    ...standings(t).map((r) => [showId(t.id), r.place, r.player.name, r.points, r.wins, r.played, r.opponents, r.player.dropped ? 'Sí' : 'No']),
  ], sep);
}

export function resultsCsv(t: Tournament, sep = csvSeparator()): string {
  const name = new Map(t.players.map((p) => [p.id, p.name]));
  const rows = t.rounds.flatMap((r, i) => r.tables.flatMap((x, j) => {
    const { places } = x;
    if (!places) return [];
    const pts = tablePoints(t.rules, places);
    return [...x.playerIds].sort((a, b) => places[a] - places[b])
      .map((id) => [showId(t.id), i + 1, j + 1, name.get(id) ?? '', places[id], Math.round(pts[id] * 100) / 100]);
  }));
  return toCsv([['Torneo', 'Ronda', 'Mesa', 'Jugador', 'Puesto', 'Puntos'], ...rows], sep);
}
