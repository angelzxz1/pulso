import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { JOIN_LENGTH, ORG_LENGTH, randomKey, type LiveView, type Saves } from '../logic/live';
import { DEFAULT_RULES, createTournament, type Tournament } from '../logic/tournament';
import { appStorage } from './storage';

/** Claves de un torneo conectado que organiza este teléfono. */
export interface Link {
  orgKey: string;
  joinKey: string;
  /** Lo último que se sabe del servidor; null: todavía no se creó allí. */
  base: Tournament | null;
}

/** Torneo al que este teléfono entró como jugador. */
export interface Joined {
  key: string;
  /** Identifica a este teléfono; no se muestra ni se comparte. */
  token: string;
  view: (LiveView & { saves: Saves }) | null;
  /** Jugador de este teléfono. */
  you: string | null;
  /** Resultado por enviar: espera a que haya conexión. */
  pending: { tableId: string; places: Record<string, number> } | null;
  /** El último resultado no se pudo entregar. */
  lost: boolean;
}

interface Persisted {
  /** El más reciente primero. */
  tournaments: Tournament[];
  links: Record<string, Link>;
  joined: Record<string, Joined>;
}

interface TournamentState extends Persisted {
  /** Crea uno con las reglas del último y devuelve su ID. */
  create: (name: string) => string;
  update: (id: string, fn: (t: Tournament) => Tournament) => void;
  remove: (id: string) => void;
  /** Conecta las mesas de un torneo de este teléfono. */
  connect: (id: string) => void;
  /** Recupera un torneo con el código privado del organizador. */
  recover: (id: string, orgKey: string, doc: Tournament, joinKey: string) => void;
  /** Deja de estar conectado: sigue solo en este teléfono. */
  unlink: (id: string) => void;
  setBase: (id: string, base: Tournament) => void;
  join: (id: string, key: string) => void;
  patchJoined: (id: string, patch: Partial<Joined>) => void;
  leave: (id: string) => void;
}

const omit = <T,>(o: Record<string, T>, id: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id));

/** Aparte de la partida: cada toque en la mesa guarda su estado y no debe reescribir los torneos. */
export const useTournaments = create<TournamentState>()(
  persist(
    (set, get) => ({
      tournaments: [],
      links: {},
      joined: {},
      create: (name) => {
        const list = get().tournaments;
        const t = createTournament(name, list[0]?.rules ?? DEFAULT_RULES, Date.now());
        set({ tournaments: [t, ...list] });
        return t.id;
      },
      update: (id, fn) => set({ tournaments: get().tournaments.map((t) => (t.id === id ? fn(t) : t)) }),
      remove: (id) => set({ tournaments: get().tournaments.filter((t) => t.id !== id), links: omit(get().links, id) }),
      connect: (id) => {
        if (get().links[id]) return;
        set({ links: { ...get().links, [id]: { orgKey: randomKey(ORG_LENGTH), joinKey: randomKey(JOIN_LENGTH), base: null } } });
      },
      recover: (id, orgKey, doc, joinKey) => set({
        tournaments: [doc, ...get().tournaments.filter((t) => t.id !== id)],
        links: { ...get().links, [id]: { orgKey, joinKey, base: doc } },
      }),
      unlink: (id) => set({ links: omit(get().links, id) }),
      setBase: (id, base) => {
        const link = get().links[id];
        if (link) set({ links: { ...get().links, [id]: { ...link, base } } });
      },
      join: (id, key) => {
        const before = get().joined[id];
        if (before?.key === key) return;
        const fresh: Joined = { key, token: randomKey(32), view: null, you: null, pending: null, lost: false };
        set({ joined: { ...get().joined, [id]: before ? { ...before, key } : fresh } });
      },
      patchJoined: (id, patch) => {
        const j = get().joined[id];
        if (j) set({ joined: { ...get().joined, [id]: { ...j, ...patch } } });
      },
      leave: (id) => set({ joined: omit(get().joined, id) }),
    }),
    {
      name: 'pulso-torneos',
      version: 1,
      storage: createJSONStorage(() => appStorage),
      partialize: ({ tournaments, links, joined }): Persisted => ({ tournaments, links, joined }),
    },
  ),
);
