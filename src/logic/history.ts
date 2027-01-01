import { elapsedNow, settle } from './clock';
import { isOut } from './counters';
import { MANA_COLORS, type FinishedGame, type Game, type LifeChange, type Marker, type Player } from './types';

/** Los toques seguidos sobre lo mismo cuentan como un solo cambio. */
export const BURST_MS = 2000;
const UNDO_MAX = 50;
const LOG_MAX = 300;

export const MARKER_NAMES: Record<Marker, string> = { monarch: 'monarca', initiative: 'iniciativa' };

export type UndoEntry = { key: string; label: string; at: number } & (
  | { type: 'player'; before: Player }
  | { type: 'marker'; marker: Marker; before: string | null }
  | { type: 'round'; delta: number }
);

export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);
export const alive = (g: Game) => g.players.filter((p) => !isOut(p));

/** Rival cuyo daño de comandante cambió entre los dos estados. */
const changedCommander = (a: Player, b: Player) =>
  Object.keys(b.commanderDamage).find((id) => (a.commanderDamage[id] ?? 0) !== b.commanderDamage[id]);

/** Qué cambió, para agrupar toques seguidos (`key`) y para decir qué se deshizo (`text`). */
function describeChange(a: Player, b: Player, players: Player[]): { key: string; text: string } {
  const cmd = changedCommander(a, b);
  if (cmd) {
    const d = b.commanderDamage[cmd] - (a.commanderDamage[cmd] ?? 0);
    return { key: `cmd:${cmd}`, text: `${signed(d)} de comandante de ${players.find((p) => p.id === cmd)?.name ?? ''}` };
  }
  if (a.life !== b.life) return { key: 'life', text: `${signed(b.life - a.life)} de vida` };
  const counters = { poison: 'veneno', energy: 'energía', experience: 'experiencia', commanderTax: 'impuesto' } as const;
  for (const k of Object.keys(counters) as (keyof typeof counters)[]) {
    if (a[k] !== b[k]) return { key: k, text: `${signed(b[k] - a[k])} de ${counters[k]}` };
  }
  const mana = MANA_COLORS.filter((m) => a.mana[m] !== b.mana[m]);
  if (mana.length === 1) return { key: `mana:${mana[0]}`, text: `${signed(b.mana[mana[0]] - a.mana[mana[0]])} de maná ${mana[0]}` };
  if (mana.length) return { key: 'mana', text: 'vaciar maná' };
  if (a.outOverride !== b.outOverride) return { key: 'out', text: isOut(b) ? 'eliminado' : 'sigue en juego' };
  if (a.tokens !== b.tokens) return { key: 'tokens', text: 'tokens' };
  return { key: 'other', text: 'ajuste' };
}

function logLife(before: Player, after: Player, game: Game, now: number): Player {
  if (before.life === after.life) return after;
  const by = changedCommander(before, after);
  const last = after.log[after.log.length - 1];
  const merge = last && last.by === by && now - last.at < BURST_MS;
  const entry: LifeChange = {
    from: merge ? last.from : before.life, to: after.life, by, at: now, elapsedMs: elapsedNow(game, now), round: game.round,
  };
  const rest = merge ? after.log.slice(0, -1) : after.log;
  return { ...after, log: entry.from === entry.to ? rest : [...rest, entry].slice(-LOG_MAX) };
}

/** Cambia a un jugador: anota la vida, permite deshacer y para el reloj si queda eliminado. */
export function changePlayer(game: Game, undo: UndoEntry[], playerId: string, fn: (p: Player) => Player, now: number) {
  const before = game.players.find((p) => p.id === playerId);
  if (!before) return { game, undo };
  const changed = fn(before);
  if (changed === before) return { game, undo };
  // Un contador que ya estaba en su límite no es un cambio.
  if (JSON.stringify(changed) === JSON.stringify(before)) return { game, undo };
  const after = logLife(before, changed, game, now);

  let next: Game = { ...game, players: game.players.map((p) => (p.id === playerId ? after : p)) };
  const standing = alive(next).length;
  if (next.runningPlayerId && ((isOut(after) && next.runningPlayerId === playerId) || (standing <= 1 && alive(game).length > 1))) {
    next = { ...settle(next, now), runningPlayerId: null, runningSince: null };
  }
  if (standing > 1) next.endDismissed = false;

  const { key } = describeChange(before, after, game.players);
  const fullKey = `${playerId}:${key}`;
  const top = undo[undo.length - 1];
  const merge = top?.type === 'player' && top.key === fullKey && now - top.at < BURST_MS && key !== 'tokens' && key !== 'other';
  const base = merge ? top.before : before;
  const rest = merge ? undo.slice(0, -1) : undo;
  const { text } = describeChange(base, after, game.players);
  // Una racha que vuelve al punto de partida (+1 −1) no deja nada que deshacer.
  if (merge && text === 'ajuste') return { game: next, undo: rest };
  const entry: UndoEntry = { type: 'player', key: fullKey, label: `${after.name}, ${text}`, at: now, before: base };
  return { game: next, undo: [...rest, entry].slice(-UNDO_MAX) };
}

/** Da la corona o la iniciativa a un jugador (null: ya no está en juego). */
export function changeMarker(game: Game, undo: UndoEntry[], marker: Marker, playerId: string | null, now: number) {
  if (game[marker] === playerId) return { game, undo };
  const name = game.players.find((p) => p.id === playerId)?.name;
  const label = name ? `${MARKER_NAMES[marker]} para ${name}` : `quitar ${MARKER_NAMES[marker]}`;
  const entry: UndoEntry = { type: 'marker', key: marker, label, at: now, marker, before: game[marker] };
  return { game: { ...game, [marker]: playerId }, undo: [...undo, entry].slice(-UNDO_MAX) };
}

export function changeRound(game: Game, undo: UndoEntry[], delta: number, now: number) {
  const applied = Math.max(1, game.round + delta) - game.round;
  if (!applied) return { game, undo };
  const entry: UndoEntry = { type: 'round', key: 'round', label: `ronda ${signed(applied)}`, at: now, delta: applied };
  return { game: { ...game, round: game.round + applied }, undo: [...undo, entry].slice(-UNDO_MAX) };
}

/** Revierte el último cambio. El tiempo de los relojes no se toca. */
export function undoLast(game: Game, undo: UndoEntry[]) {
  const e = undo[undo.length - 1];
  if (!e) return null;
  let next: Game;
  if (e.type === 'player') {
    next = {
      ...game,
      players: game.players.map((p) => (p.id === e.before.id ? { ...e.before, clockMs: p.clockMs, usedMs: p.usedMs } : p)),
    };
    if (alive(next).length > 1) next.endDismissed = false;
  } else if (e.type === 'marker') next = { ...game, [e.marker]: e.before };
  else next = { ...game, round: Math.max(1, game.round - e.delta) };
  return { game: next, undo: undo.slice(0, -1), label: e.label };
}

export function finishGame(game: Game, winnerId: string | null, now: number): FinishedGame {
  const g = settle(game, now);
  return {
    id: g.id,
    endedAt: now,
    durationMs: elapsedNow(g, now),
    clockMode: g.settings.clockMode,
    startingLife: g.settings.startingLife,
    rounds: g.round,
    winnerId,
    players: [...g.players].sort((a, b) => a.seat - b.seat)
      .map(({ id, name, color, life, usedMs }) => ({ id, name, color, life, usedMs })),
  };
}
