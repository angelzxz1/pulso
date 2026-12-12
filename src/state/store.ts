import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { tapClock } from '../logic/clock';
import { createGame, type SeatConfig } from '../logic/game';
import { applyRoll, INITIAL_DICE } from '../logic/dice';
import type { LayoutStyle } from '../logic/layout';
import type { DiceState, DieKind, Game, GameSettings, Player } from '../logic/types';
import { DEFAULT_SETTINGS, PLAYER_COLORS } from '../logic/types';
import { appStorage } from './storage';

export const DEFAULT_SEATS: SeatConfig[] = PLAYER_COLORS.map((color, i) => ({ name: `Jugador ${i + 1}`, color }));

interface AppState {
  game: Game | null;
  /** Últimos ajustes usados en Nueva partida. */
  settings: GameSettings;
  /** Los 6 asientos posibles en orden de juego (los primeros `playerCount` juegan). */
  seats: SeatConfig[];
  dice: DiceState;
  /** Distribución de la mesa en el teléfono; se puede cambiar en plena partida. */
  layout: LayoutStyle;

  setSettings: (patch: Partial<GameSettings>) => void;
  setSeats: (seats: SeatConfig[]) => void;
  setLayout: (layout: LayoutStyle) => void;
  startGame: () => void;
  endGame: () => void;
  tap: (playerId: string) => void;
  updatePlayer: (playerId: string, fn: (p: Player) => Player) => void;
  roll: (kind: DieKind, result: string) => void;
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => ({
      game: null,
      settings: DEFAULT_SETTINGS,
      seats: DEFAULT_SEATS,
      dice: INITIAL_DICE,
      layout: 'sides',

      setSettings: (patch) => set({ settings: { ...get().settings, ...patch } }),
      setSeats: (seats) => set({ seats }),
      setLayout: (layout) => set({ layout }),
      startGame: () => set({ game: createGame(get().settings, get().seats, Date.now()) }),
      endGame: () => set({ game: null }),
      tap: (playerId) => {
        const g = get().game;
        if (g) set({ game: tapClock(g, playerId, Date.now()) });
      },
      updatePlayer: (playerId, fn) => {
        const g = get().game;
        if (!g) return;
        set({ game: { ...g, players: g.players.map((p) => (p.id === playerId ? fn(p) : p)) } });
      },
      roll: (kind, result) => set({ dice: applyRoll(get().dice, kind, result) }),
    }),
    {
      name: 'pulso',
      version: 1,
      storage: createJSONStorage(() => appStorage),
      partialize: ({ game, settings, seats, dice, layout }) => ({ game, settings, seats, dice, layout }),
    },
  ),
);

export const usePlayer = (id: string | undefined) =>
  useApp((s) => s.game?.players.find((p) => p.id === id) ?? null);
