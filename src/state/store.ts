import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { pauseGame } from '../logic/clock';
import { createGame, upgradeGame, type SeatConfig } from '../logic/game';
import { changeMarker, changePlayer, changeRound, finishGame, undoLast, type UndoEntry } from '../logic/history';
import { applyRoll, INITIAL_DICE } from '../logic/dice';
import type { LayoutStyle } from '../logic/layout';
import { loseOnTime, tapWithRules, trackOuts } from '../logic/tournamentGame';
import type { DiceState, DieKind, FinishedGame, Game, GameSettings, Marker, Player } from '../logic/types';
import { COLOR_NAMES, DEFAULT_SETTINGS, PLAYER_COLORS } from '../logic/types';
import { appStorage } from './storage';

export const DEFAULT_SEATS: SeatConfig[] = PLAYER_COLORS.slice(0, 6).map((color) => ({ name: COLOR_NAMES[color], color }));

const FINISHED_MAX = 200;

/** Avisos del reloj al quedar 1 minuto y al llegar a 0. */
export interface Alerts {
  vibrate: boolean;
  sound: boolean;
}

/** Tamaño del número de vida en la mesa. */
export type LifeSize = 'normal' | 'large' | 'max';

interface Persisted {
  game: Game | null;
  /** Últimos ajustes usados en Nueva partida. */
  settings: GameSettings;
  /** Los 6 asientos posibles en orden de juego (los primeros `playerCount` juegan). */
  seats: SeatConfig[];
  dice: DiceState;
  /** Distribución de la mesa en el teléfono; se puede cambiar en plena partida. */
  layout: LayoutStyle;
  lifeSize: LifeSize;
  alerts: Alerts;
  /** Sacudir el teléfono para lanzar los dados (en el Menú). */
  shake: boolean;
  /** Partidas terminadas, la más reciente primero. */
  finished: FinishedGame[];
}

interface AppState extends Persisted {
  /** Cambios que se pueden deshacer. Solo en memoria: se pierde al cerrar la app. */
  undo: UndoEntry[];

  setSettings: (patch: Partial<GameSettings>) => void;
  setSeats: (seats: SeatConfig[]) => void;
  setLayout: (layout: LayoutStyle) => void;
  setLifeSize: (size: LifeSize) => void;
  setAlerts: (patch: Partial<Alerts>) => void;
  setShake: (on: boolean) => void;
  startGame: () => void;
  /** Abre una partida ya armada (la de una mesa de torneo). */
  openGame: (game: Game) => void;
  pause: () => void;
  /** El jugador se quedó sin tiempo y las reglas dicen que pierde al instante. */
  timeOut: (playerId: string) => void;
  endGame: () => void;
  /** Guarda la partida en curso en "Partidas guardadas" y la termina. */
  saveGame: (winnerId: string | null) => void;
  deleteFinished: (id: string) => void;
  tap: (playerId: string) => void;
  updatePlayer: (playerId: string, fn: (p: Player) => Player) => void;
  setMarker: (marker: Marker, playerId: string | null) => void;
  stepRound: (delta: number) => void;
  setStarter: (playerId: string) => void;
  dismissEnd: () => void;
  /** Deshace el último cambio y devuelve qué se deshizo. */
  undoChange: () => string | null;
  roll: (kind: DieKind, faces: string[]) => void;
  setDiceCount: (count: number) => void;
}

const tracked = (r: { game: Game; undo: UndoEntry[] }) => ({ game: trackOuts(r.game), undo: r.undo });

/** Datos de la versión 1: nombres "Jugador N", partida sin turnos ni historial y un solo dado. */
function migrate(old: unknown, version: number): Persisted {
  const s = old as Persisted;
  if (version >= 2) return s;
  const rename = <T extends SeatConfig>(x: T): T =>
    /^Jugador \d$/.test(x.name) && COLOR_NAMES[x.color] ? { ...x, name: COLOR_NAMES[x.color] } : x;
  const game = s.game ? upgradeGame(s.game) : null;
  return {
    ...s,
    seats: s.seats?.map(rename) ?? DEFAULT_SEATS,
    game: game && { ...game, players: game.players.map(rename) },
    dice: { ...INITIAL_DICE, ...s.dice, lastFaces: s.dice?.lastResult ? [s.dice.lastResult] : [] },
  };
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      game: null,
      settings: DEFAULT_SETTINGS,
      seats: DEFAULT_SEATS,
      dice: INITIAL_DICE,
      layout: 'sides',
      lifeSize: 'normal',
      alerts: { vibrate: true, sound: false },
      shake: false,
      finished: [],
      undo: [],

      setSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),
      setSeats: (seats) => set({ seats }),
      setLayout: (layout) => set({ layout }),
      setLifeSize: (lifeSize) => set({ lifeSize }),
      setAlerts: (patch) => set({ alerts: { ...get().alerts, ...patch } }),
      setShake: (shake) => set({ shake }),
      startGame: () => set({ game: createGame(get().settings, get().seats, Date.now()), undo: [] }),
      openGame: (game) => set({ game, undo: [] }),
      pause: () => {
        const g = get().game;
        if (g?.runningPlayerId) set({ game: pauseGame(g, Date.now()) });
      },
      timeOut: (playerId) => {
        const { game, undo } = get();
        if (game) set(tracked(loseOnTime(game, undo, playerId, Date.now())));
      },
      endGame: () => set({ game: null, undo: [] }),
      saveGame: (winnerId) => {
        const { game, finished } = get();
        if (!game) return;
        set({ game: null, undo: [], finished: [finishGame(game, winnerId, Date.now()), ...finished].slice(0, FINISHED_MAX) });
      },
      deleteFinished: (id) => set({ finished: get().finished.filter((f) => f.id !== id) }),
      tap: (playerId) => {
        const { game, undo } = get();
        if (game) set(tracked(tapWithRules(game, undo, playerId, Date.now())));
      },
      updatePlayer: (playerId, fn) => {
        const { game, undo } = get();
        if (game) set(tracked(changePlayer(game, undo, playerId, fn, Date.now())));
      },
      setMarker: (marker, playerId) => {
        const { game, undo } = get();
        if (game) set(changeMarker(game, undo, marker, playerId, Date.now()));
      },
      stepRound: (delta) => {
        const { game, undo } = get();
        if (game) set(changeRound(game, undo, delta, Date.now()));
      },
      setStarter: (starterId) => {
        const g = get().game;
        if (g) set({ game: { ...g, starterId } });
      },
      dismissEnd: () => {
        const g = get().game;
        if (g) set({ game: { ...g, endDismissed: true } });
      },
      undoChange: () => {
        const { game, undo } = get();
        const r = game && undoLast(game, undo);
        if (!r) return null;
        set(tracked({ game: r.game, undo: r.undo }));
        return r.label;
      },
      roll: (kind, faces) => set({ dice: applyRoll(get().dice, kind, faces) }),
      setDiceCount: (count) => set({ dice: { ...get().dice, count } }),
    }),
    {
      name: 'pulso',
      version: 2,
      migrate,
      storage: createJSONStorage(() => appStorage),
      partialize: ({ game, settings, seats, dice, layout, lifeSize, alerts, shake, finished }): Persisted =>
        ({ game, settings, seats, dice, layout, lifeSize, alerts, shake, finished }),
    },
  ),
);

export const usePlayer = (id: string | undefined) =>
  useApp((s) => s.game?.players.find((p) => p.id === id) ?? null);
