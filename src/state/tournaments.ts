import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_RULES, createTournament, type Tournament } from '../logic/tournament';
import { appStorage } from './storage';

interface TournamentState {
  /** El más reciente primero. Por ahora viven solo en este dispositivo. */
  tournaments: Tournament[];
  /** Crea uno con las reglas del último y devuelve su ID. */
  create: (name: string) => string;
  update: (id: string, fn: (t: Tournament) => Tournament) => void;
  remove: (id: string) => void;
}

/** Aparte de la partida: cada toque en la mesa guarda su estado y no debe reescribir los torneos. */
export const useTournaments = create<TournamentState>()(
  persist(
    (set, get) => ({
      tournaments: [],
      create: (name) => {
        const list = get().tournaments;
        const t = createTournament(name, list[0]?.rules ?? DEFAULT_RULES, Date.now());
        set({ tournaments: [t, ...list] });
        return t.id;
      },
      update: (id, fn) => set({ tournaments: get().tournaments.map((t) => (t.id === id ? fn(t) : t)) }),
      remove: (id) => set({ tournaments: get().tournaments.filter((t) => t.id !== id) }),
    }),
    {
      name: 'pulso-torneos',
      version: 1,
      storage: createJSONStorage(() => appStorage),
      partialize: ({ tournaments }) => ({ tournaments }),
    },
  ),
);
