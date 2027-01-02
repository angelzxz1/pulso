import { ID_LENGTH, int, isId, isObj, keysOk, list, num, oneOf, parseCode, text, time } from './live';
import { ID_CHARS, MAX_TABLE, csvSeparator, nameKey, showId, standings, toCsv, type Tournament } from './tournament';

/** Ligas: varios torneos que suman en una misma tabla. Lo comparten la app y el servidor. */

export interface LeagueRules {
  /** Lo que aporta cada torneo: los puntos ganados en él, o unos fijos según el puesto final. */
  scoring: 'points' | 'place';
  /** Puntos del 1.º, 2.º… Más abajo no se reciben. */
  placePoints: number[];
  /** Puntos extra por cada torneo jugado. */
  attendance: number;
  /** Cuántos torneos de cada jugador cuentan (los mejores); 0 = todos. */
  best: number;
  tiebreak: 'shared' | 'wins' | 'attended';
  /** Gana el primero de la tabla, o los mejores juegan una mesa final. */
  final: 'points' | 'table';
  finalists: number;
}

export interface LeagueRow {
  name: string;
  place: number;
  points: number;
}

/** Un torneo terminado dentro de la liga. */
export interface LeagueEntry {
  /** ID del torneo. */
  id: string;
  name: string;
  at: number;
  rows: LeagueRow[];
}

export interface FinalPlace {
  name: string;
  place: number;
}

export interface League {
  id: string;
  name: string;
  createdAt: number;
  endedAt: number | null;
  rules: LeagueRules;
  entries: LeagueEntry[];
  /** Nombre escrito en un torneo (en minúsculas) → nombre en la liga. Une a quien se anotó de dos formas. */
  aliases: Record<string, string>;
  /** Resultado de la mesa final. */
  final: FinalPlace[] | null;
}

export const DEFAULT_LEAGUE_RULES: LeagueRules = {
  scoring: 'points', placePoints: [10, 7, 5, 3, 2, 1, 0, 0], attendance: 0, best: 0, tiebreak: 'shared', final: 'points', finalists: 4,
};

/* ---------- Códigos ---------- */

/** Código para sumar torneos, y código privado de quien creó la liga. */
export const HELPER_LENGTH = 10;
export const OWNER_LENGTH = 20;

export type LeagueRole = 'owner' | 'helper';

/** "K7MQ-2XRD-ABCDE-23456" */
export const showLeagueCode = (id: string, key: string) => [showId(id), ...(key.match(/.{5}/g) ?? [])].join('-');

export type Target =
  | { kind: 'join' | 'organize'; id: string; key: string }
  | { kind: 'results'; id: string }
  | { kind: 'league'; id: string; key: string | null; role: LeagueRole | null };

/** A dónde lleva un QR, un enlace de Pulso o un código escrito a mano. */
export function parseTarget(raw: string): Target | null {
  const clean = (v: string) => v.toUpperCase().replace(/[^0-9A-Z]/g, '');
  const link = /\/(entrar|resultados|liga)\/([^/?#\s]+)(?:#([^\s]*))?/.exec(raw);
  if (!link && raw.includes('/')) return null;
  const code = link ? clean(link[2]) + clean(link[3] ?? '') : clean(raw);
  if ([...code].some((ch) => !ID_CHARS.includes(ch))) return null;
  const id = code.slice(0, ID_LENGTH);
  const key = code.slice(ID_LENGTH);
  if (!isId(id)) return null;
  const page = link?.[1];
  if (key.length === HELPER_LENGTH && (!page || page === 'liga')) return { kind: 'league', id, key, role: 'helper' };
  if (key.length === OWNER_LENGTH && (!page || page === 'liga')) return { kind: 'league', id, key, role: 'owner' };
  if (page === 'liga') return key ? null : { kind: 'league', id, key: null, role: null };
  if (!key && page !== 'entrar') return { kind: 'results', id };
  const tournament = page === 'resultados' ? null : parseCode(code);
  return tournament && { kind: tournament.role === 'org' ? 'organize' : 'join', id, key };
}

/** Dirección dentro de la app. Nunca sale de Pulso, diga lo que diga el QR. */
export function targetPath(t: Target): string {
  if (t.kind === 'join') return `/entrar/${t.id}#${t.key}`;
  if (t.kind === 'league') return `/liga/${t.id}${t.key ? `#${t.key}` : ''}`;
  return t.kind === 'organize' ? '/torneos' : `/resultados/${t.id}`;
}

/* ---------- Tabla ---------- */

const round = (v: number) => Math.round(v * 100) / 100;
const resolve = (l: Pick<League, 'aliases'>, name: string) => (Object.hasOwn(l.aliases, nameKey(name)) ? l.aliases[nameKey(name)] : name);

/** Resultado de un torneo para la liga. Quien se retiró sin jugar no aparece. */
export function toEntry(t: Tournament): LeagueEntry {
  return {
    id: t.id, name: t.name, at: t.startedAt ?? t.createdAt,
    rows: standings(t).filter((r) => r.played > 0).map((r) => ({
      // "Jugador 5" es una persona distinta en cada torneo.
      name: /^jugador \d+$/i.test(r.player.name) ? `${r.player.name} (${t.id.slice(0, 4)})` : r.player.name,
      place: r.place, points: r.points,
    })),
  };
}

/** Puestos de la mesa final, jugada como un torneo. */
export const toFinal = (t: Tournament): FinalPlace[] => standings(t).filter((r) => r.played > 0).map((r) => ({ name: r.player.name, place: r.place }));

export interface LeagueScore {
  entry: LeagueEntry;
  place: number;
  points: number;
  /** false: no está entre sus mejores resultados. */
  counts: boolean;
}

export interface LeagueStanding {
  key: string;
  name: string;
  place: number;
  points: number;
  wins: number;
  attended: number;
  /** En el orden de los torneos. */
  scores: LeagueScore[];
  /** Nombres con los que se anotó en los torneos, si no son el de la liga. */
  others: string[];
}

export const byDate = (l: League) => [...l.entries].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

export function leagueStandings(l: League): LeagueStanding[] {
  const { rules } = l;
  const rows = new Map<string, LeagueStanding>();
  for (const entry of byDate(l)) {
    const seen = new Set<string>();
    for (const r of entry.rows) {
      let name = resolve(l, r.name);
      // Si en un mismo torneo aparecen los dos nombres unidos, son dos personas.
      if (seen.has(nameKey(name))) name = r.name;
      const key = nameKey(name);
      if (seen.has(key)) continue;
      seen.add(key);
      const row: LeagueStanding = rows.get(key) ?? { key, name, place: 0, points: 0, wins: 0, attended: 0, scores: [], others: [] };
      rows.set(key, row);
      const points = (rules.scoring === 'points' ? r.points : rules.placePoints[r.place - 1] ?? 0) + rules.attendance;
      row.scores.push({ entry, place: r.place, points: round(points), counts: true });
      row.attended += 1;
      if (r.place === 1) row.wins += 1;
      if (nameKey(r.name) !== key && !row.others.some((o) => nameKey(o) === nameKey(r.name))) row.others.push(r.name);
    }
  }
  const all = [...rows.values()];
  for (const row of all) {
    if (rules.best) for (const x of [...row.scores].sort((a, b) => b.points - a.points).slice(rules.best)) x.counts = false;
    row.points = round(row.scores.reduce((sum, x) => sum + (x.counts ? x.points : 0), 0));
  }
  const extra = (r: LeagueStanding) => (rules.tiebreak === 'shared' ? 0 : r[rules.tiebreak]);
  const cmp = (a: LeagueStanding, b: LeagueStanding) => b.points - a.points || extra(b) - extra(a);
  all.sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name, 'es'));
  all.forEach((r, i) => {
    r.place = i > 0 && cmp(all[i - 1], r) === 0 ? all[i - 1].place : i + 1;
  });
  return all;
}

/** Quien ganó la liga terminada (más de uno si empataron). */
export function champions(l: League): string[] {
  if (!l.endedAt) return [];
  if (l.final) return l.final.filter((x) => x.place === 1).map((x) => resolve(l, x.name));
  return leagueStandings(l).filter((x) => x.place === 1).map((x) => x.name);
}

/** Lo que ve cualquiera: con los nombres de la liga y sin los que se corrigieron. */
export function publicLeague(l: League): League {
  const entries = l.entries.map((e) => {
    const seen = new Set<string>();
    return {
      ...e,
      rows: e.rows.map((r) => {
        const name = resolve(l, r.name);
        const used = seen.has(nameKey(name)) ? r.name : name;
        seen.add(nameKey(used));
        return { ...r, name: used };
      }),
    };
  });
  return { ...l, aliases: {}, entries, final: l.final?.map((x) => ({ ...x, name: resolve(l, x.name) })) ?? null };
}

export function leagueCsv(l: League, sep = csvSeparator()): string {
  return toCsv([
    ['Liga', 'Puesto', 'Jugador', 'Puntos', 'Torneos ganados', 'Torneos jugados', ...byDate(l).map((e) => `${e.name} (${showId(e.id)})`)],
    ...leagueStandings(l).map((r) => [
      showId(l.id), r.place, r.name, r.points, r.wins, r.attended,
      ...byDate(l).map((e) => r.scores.find((x) => x.entry === e)?.points ?? ''),
    ]),
  ], sep);
}

/* ---------- Validar lo que llega de la red ---------- */

const MAX_ENTRIES = 200;

export function leagueRulesOk(r: unknown): r is LeagueRules {
  return isObj(r) && keysOk(r, ['scoring', 'placePoints', 'attendance', 'best', 'tiebreak', 'final', 'finalists'])
    && oneOf(r.scoring, ['points', 'place']) && list(r.placePoints, 20) && r.placePoints.every((p) => num(p, 0, 999))
    && num(r.attendance, 0, 999) && int(r.best, 0, MAX_ENTRIES) && oneOf(r.tiebreak, ['shared', 'wins', 'attended'])
    && oneOf(r.final, ['points', 'table']) && int(r.finalists, 2, MAX_TABLE);
}

const namesOnce = (rows: { name: string }[]) => new Set(rows.map((r) => nameKey(r.name))).size === rows.length;

export function entryOk(e: unknown): e is LeagueEntry {
  return isObj(e) && keysOk(e, ['id', 'name', 'at', 'rows']) && typeof e.id === 'string' && isId(e.id) && text(e.name, 60) && int(e.at, 0, 1e14)
    && list(e.rows, 500) && e.rows.length > 0
    && e.rows.every((r) => isObj(r) && keysOk(r, ['name', 'place', 'points']) && text(r.name, 80) && int(r.place, 1, 500) && num(r.points, 0, 1e5))
    && namesOnce(e.rows as unknown as LeagueRow[]);
}

export function finalOk(f: unknown): f is FinalPlace[] {
  return list(f, MAX_TABLE) && f.length >= 2
    && f.every((r) => isObj(r) && keysOk(r, ['name', 'place']) && text(r.name, 80) && int(r.place, 1, MAX_TABLE))
    && (f as FinalPlace[]).some((r) => r.place === 1) && namesOnce(f as FinalPlace[]);
}

export function isLeague(v: unknown): v is League {
  return isObj(v) && keysOk(v, ['id', 'name', 'createdAt', 'endedAt', 'rules', 'entries', 'aliases', 'final'])
    && typeof v.id === 'string' && isId(v.id) && text(v.name, 60) && int(v.createdAt, 0, 1e14) && time(v.endedAt) && leagueRulesOk(v.rules)
    && list(v.entries, MAX_ENTRIES) && v.entries.every(entryOk) && new Set((v.entries as LeagueEntry[]).map((e) => e.id)).size === v.entries.length
    && isObj(v.aliases) && Object.entries(v.aliases).every(([k, name]) => text(k, 80) && text(name, 80))
    && (v.final === null || finalOk(v.final));
}

/* ---------- Cambios ---------- */

export type LeagueOp =
  | { type: 'entry'; entry: LeagueEntry }
  | { type: 'removeEntry'; id: string }
  | { type: 'rename'; from: string; to: string }
  /** Vuelve a separar un nombre que se había unido a otro. */
  | { type: 'split'; name: string }
  | { type: 'settings'; name: string; rules: LeagueRules }
  | { type: 'final'; places: FinalPlace[] }
  | { type: 'end'; on: boolean }
  | { type: 'hide'; on: boolean }
  /** Cambia el código para sumar torneos: el anterior deja de servir. */
  | { type: 'helperKey'; key: string };

export type LeagueError = 'notfound' | 'hidden' | 'key' | 'invalid' | 'taken' | 'ended' | 'clash' | 'full' | 'busy' | 'offline';

export interface LeagueRoom {
  doc: League;
  ownerHash: string;
  helperKey: string;
  hidden: boolean;
  /** Torneo → SHA-256 de la clave del teléfono que lo sumó: solo ese, o el dueño, lo cambia. */
  by: Record<string, string>;
}

export type LeagueSender = { role: LeagueRole; token: string };

/** Une o cambia un nombre. Con `forget`, el anterior desaparece también de los torneos guardados. */
export function renameInLeague(l: League, from: string, to: string, forget = false): League | { error: LeagueError } {
  const old = nameKey(from);
  // Si el nombre nuevo ya está unido a otro, se une a ese; si era uno de los suyos, se recupera.
  const known = resolve(l, to.trim());
  const target = nameKey(known) === old ? to.trim() : known;
  if (!text(target, 80)) return { error: 'invalid' };
  const is = (name: string) => nameKey(resolve(l, name)) === old;
  const other = nameKey(target);
  if (other !== old && l.entries.some((e) => e.rows.some((r) => is(r.name)) && e.rows.some((r) => nameKey(resolve(l, r.name)) === other))) return { error: 'clash' };
  if (forget) {
    const swap = <T extends { name: string }>(r: T): T => (is(r.name) ? { ...r, name: target } : r);
    return {
      ...l,
      entries: l.entries.map((e) => ({ ...e, rows: e.rows.map(swap) })),
      final: l.final?.map(swap) ?? null,
      aliases: Object.fromEntries(Object.entries(l.aliases).filter(([, name]) => nameKey(name) !== old)),
    };
  }
  const names = [...l.entries.flatMap((e) => e.rows), ...(l.final ?? [])].map((r) => r.name);
  const keys = [old, ...Object.keys(l.aliases), ...names.map(nameKey)].filter((k) => nameKey(resolve(l, k)) === old);
  return { ...l, aliases: { ...l.aliases, ...Object.fromEntries(keys.map((k) => [k, target])) } };
}

/** Aplica un cambio. Con el código de ayudante solo se suman, corrigen o quitan los torneos propios. */
export function applyLeague(room: LeagueRoom, from: LeagueSender, op: LeagueOp, now: number): LeagueRoom | { error: LeagueError } {
  const { doc } = room;
  const owner = from.role === 'owner';
  const put = (next: League | { error: LeagueError }): LeagueRoom | { error: LeagueError } => ('error' in next ? next : { ...room, doc: next });
  switch (op.type) {
    case 'entry': {
      if (!entryOk(op.entry)) return { error: 'invalid' };
      const { id, name, at, rows } = op.entry;
      const exists = doc.entries.some((e) => e.id === id);
      if (exists && !owner && room.by[id] !== from.token) return { error: 'taken' };
      if (doc.endedAt) return { error: 'ended' };
      if (!exists && doc.entries.length >= MAX_ENTRIES) return { error: 'full' };
      return {
        ...room,
        doc: { ...doc, entries: [...doc.entries.filter((e) => e.id !== id), { id, name, at, rows }] },
        by: exists ? room.by : { ...room.by, [id]: from.token },
      };
    }
    case 'removeEntry': {
      if (!doc.entries.some((e) => e.id === op.id)) return room;
      if (!owner && room.by[op.id] !== from.token) return { error: 'taken' };
      if (doc.endedAt) return { error: 'ended' };
      return {
        ...room, doc: { ...doc, entries: doc.entries.filter((e) => e.id !== op.id) },
        by: Object.fromEntries(Object.entries(room.by).filter(([id]) => id !== op.id)),
      };
    }
  }
  if (!owner) return { error: 'key' };
  switch (op.type) {
    case 'rename':
      return typeof op.from === 'string' && typeof op.to === 'string' ? put(renameInLeague(doc, op.from, op.to)) : { error: 'invalid' };
    case 'split':
      return typeof op.name === 'string' ? put({ ...doc, aliases: Object.fromEntries(Object.entries(doc.aliases).filter(([k]) => k !== nameKey(op.name))) }) : { error: 'invalid' };
    case 'settings':
      return text(op.name, 60) && leagueRulesOk(op.rules) ? put({ ...doc, name: op.name, rules: op.rules }) : { error: 'invalid' };
    case 'final':
      return finalOk(op.places) ? put({ ...doc, final: op.places, endedAt: doc.endedAt ?? now }) : { error: 'invalid' };
    case 'end':
      // Al reabrirla, la final se vuelve a jugar con la tabla que quede.
      return put(op.on === true ? { ...doc, endedAt: doc.endedAt ?? now } : { ...doc, endedAt: null, final: null });
    case 'hide':
      return { ...room, hidden: op.on === true };
    case 'helperKey':
      return typeof op.key === 'string' && op.key.length === HELPER_LENGTH && [...op.key].every((ch) => ID_CHARS.includes(ch))
        ? { ...room, helperKey: op.key } : { error: 'invalid' };
    default:
      return { error: 'invalid' };
  }
}

/** Lo que recibe la app de una liga. `role` null: solo mirar. */
export interface LeagueView {
  league: League;
  role: LeagueRole | null;
  hidden: boolean;
  /** Solo para quien la creó. */
  helperKey: string | null;
  /** Torneos que sumó este teléfono. */
  mine: string[];
}

/** ¿La creación es una liga nueva y vacía? */
export const isNewLeague = (v: unknown): v is League => isLeague(v) && !v.entries.length && !v.endedAt && !v.final && !Object.keys(v.aliases).length;
