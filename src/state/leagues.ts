import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { randomKey, same } from '../logic/live';
import {
  DEFAULT_LEAGUE_RULES, HELPER_LENGTH, OWNER_LENGTH, isLeague, toEntry, toFinal,
  type FinalPlace, type LeagueEntry, type LeagueError, type LeagueOp, type LeagueRole, type LeagueRules, type LeagueView,
} from '../logic/league';
import { showId, tournamentId } from '../logic/tournament';
import { isNative } from './platform';
import { appStorage } from './storage';
import { useTournaments } from './tournaments';

const API: string = import.meta.env.VITE_API_URL ?? '';

/** Liga guardada en este teléfono. */
export interface SavedLeague {
  /** null: solo se mira. */
  role: LeagueRole | null;
  key: string;
  /** Lo último que llegó del servidor. */
  view: LeagueView;
}

/** Torneo de este teléfono que suma en una liga. */
export interface LeagueLink {
  league: string;
  /** Es la mesa final de la liga. */
  final: boolean;
  /** Lo último que el servidor aceptó. */
  sent: LeagueEntry | FinalPlace[] | null;
  /** Lo último que rechazó: no se repite hasta que cambie algo. */
  refused: { error: LeagueError; data: LeagueEntry | FinalPlace[] } | null;
}

interface Persisted {
  /** Identifica a este teléfono ante las ligas; no se muestra ni se comparte. */
  token: string;
  leagues: Record<string, SavedLeague>;
  links: Record<string, LeagueLink>;
}

interface LeagueState extends Persisted {
  save: (id: string, league: SavedLeague) => void;
  forget: (id: string) => void;
  link: (tournament: string, league: string, final?: boolean) => void;
  patchLink: (tournament: string, patch: Partial<LeagueLink>) => void;
  unlink: (tournament: string) => void;
}

const omit = <T,>(o: Record<string, T>, drop: (k: string, v: T) => boolean) => Object.fromEntries(Object.entries(o).filter(([k, v]) => !drop(k, v)));

export const useLeagues = create<LeagueState>()(
  persist(
    (set, get) => ({
      token: randomKey(32),
      leagues: {},
      links: {},
      save: (id, league) => set({ leagues: { ...get().leagues, [id]: league } }),
      forget: (id) => set({ leagues: omit(get().leagues, (k) => k === id), links: omit(get().links, (_, l) => l.league === id) }),
      link: (tournament, league, final = false) => set({ links: { ...get().links, [tournament]: { league, final, sent: null, refused: null } } }),
      patchLink: (tournament, patch) => {
        const l = get().links[tournament];
        if (l) set({ links: { ...get().links, [tournament]: { ...l, ...patch } } });
      },
      unlink: (tournament) => set({ links: omit(get().links, (k) => k === tournament) }),
    }),
    {
      name: 'pulso-ligas',
      version: 1,
      storage: createJSONStorage(() => appStorage),
      partialize: ({ token, leagues, links }): Persisted => ({ token, leagues, links }),
    },
  ),
);

const origin = () => (isNative ? 'https://pulsotracker.com' : location.origin);
/** Para mirar la tabla; con la clave, para sumar torneos. */
export const leagueUrl = (id: string, key?: string | null) => `${origin()}/liga/${key ? `${id}#${key}` : showId(id)}`;

const ERRORS: LeagueError[] = ['notfound', 'hidden', 'key', 'invalid', 'taken', 'ended', 'clash', 'full', 'busy'];

async function call(method: string, id: string, key: string, body?: object): Promise<unknown> {
  try {
    const res = await fetch(`${API}/l/${id}`, {
      method,
      signal: AbortSignal.timeout(15_000),
      headers: {
        ...(key && { Authorization: `Bearer ${key} ${useLeagues.getState().token}` }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    });
    const data = (await res.json()) as { error?: LeagueError };
    if (res.ok) return data;
    return data.error && ERRORS.includes(data.error) ? data.error : 'offline';
  } catch {
    return 'offline';
  }
}

const asView = (data: unknown): LeagueView | LeagueError => {
  if (typeof data === 'string') return data as LeagueError;
  return isLeague((data as LeagueView).league) ? (data as LeagueView) : 'offline';
};

/** Guarda lo que llegó si la liga ya está en este teléfono. */
function keep(id: string, view: LeagueView): LeagueView {
  const { leagues, save } = useLeagues.getState();
  if (leagues[id]) save(id, { ...leagues[id], role: view.role, view });
  return view;
}

/** Mira una liga, con la clave guardada o la que se pase. */
export async function fetchLeague(id: string, key = useLeagues.getState().leagues[id]?.key ?? ''): Promise<LeagueView | LeagueError> {
  const view = asView(await call('GET', id, key));
  return typeof view === 'string' ? view : keep(id, view);
}

/** Crea la liga en el servidor. Devuelve su ID o el motivo del fallo. */
export async function createLeague(name: string, rules: LeagueRules = DEFAULT_LEAGUE_RULES): Promise<{ id: string } | LeagueError> {
  const id = tournamentId();
  const key = randomKey(OWNER_LENGTH);
  const doc = { id, name, createdAt: Date.now(), endedAt: null, rules, entries: [], aliases: {}, final: null };
  const view = asView(await call('POST', id, key, { doc, helperKey: randomKey(HELPER_LENGTH) }));
  if (typeof view === 'string') return view;
  useLeagues.getState().save(id, { role: 'owner', key, view });
  return { id };
}

/** Entra con un código (de dueño o de ayudante) y la guarda en este teléfono. */
export async function joinLeague(id: string, key: string): Promise<LeagueError | null> {
  const view = asView(await call('GET', id, key));
  if (typeof view === 'string') return view;
  const before = useLeagues.getState().leagues[id];
  // Abrir una invitación no le quita el mando a quien la creó.
  if (before?.role === 'owner' && view.role === 'helper') return null;
  useLeagues.getState().save(id, { role: view.role, key, view });
  return null;
}

export async function changeLeague(id: string, op: LeagueOp): Promise<LeagueError | null> {
  const view = asView(await call('PATCH', id, useLeagues.getState().leagues[id]?.key ?? '', op));
  if (typeof view === 'string') return view;
  keep(id, view);
  return null;
}

export async function eraseLeague(id: string): Promise<LeagueError | null> {
  const r = await call('DELETE', id, useLeagues.getState().leagues[id]?.key ?? '');
  if (typeof r === 'string' && r !== 'notfound') return r as LeagueError;
  useLeagues.getState().forget(id);
  return null;
}

let syncing = false;
let again = false;

/** Envía a sus ligas los torneos terminados que cambiaron. Si no hay conexión, queda para después. */
export async function syncLeagues(): Promise<void> {
  if (syncing) {
    again = true;
    return;
  }
  syncing = true;
  try {
    for (const id of Object.keys(useLeagues.getState().links)) {
      const { links, leagues, patchLink, unlink } = useLeagues.getState();
      const link = links[id];
      if (!link || !leagues[link.league]) continue;
      const t = useTournaments.getState().tournaments.find((x) => x.id === id);
      if (!t) {
        unlink(id);
        continue;
      }
      if (!t.endedAt) continue;
      const data = link.final ? toFinal(t) : toEntry(t);
      if (same(link.sent, data) || same(link.refused?.data, data)) continue;
      const error = await changeLeague(link.league, link.final ? { type: 'final', places: data as FinalPlace[] } : { type: 'entry', entry: data as LeagueEntry });
      if (error === 'offline' || error === 'busy') return;
      patchLink(id, error ? { refused: { error, data } } : { sent: data, refused: null });
    }
  } finally {
    syncing = false;
    if (again) {
      again = false;
      void syncLeagues();
    }
  }
}

/** ¿Queda algún torneo terminado sin enviar? */
export function unsent(id: string): boolean {
  const link = useLeagues.getState().links[id];
  const t = useTournaments.getState().tournaments.find((x) => x.id === id);
  return !!link && !!t?.endedAt && !same(link.sent, link.final ? toFinal(t) : toEntry(t));
}

export const LEAGUE_ERRORS: Record<LeagueError, string> = {
  notfound: 'No encontramos esa liga.',
  hidden: 'Quien organiza la liga la ocultó.',
  key: 'El código de la liga ya no sirve. Pide uno nuevo a quien la creó.',
  invalid: 'El servidor no aceptó los datos. Actualiza Pulso y vuelve a intentarlo.',
  taken: 'Ese torneo lo sumó otro teléfono. Solo ese, o quien creó la liga, puede cambiarlo.',
  ended: 'La liga ya terminó. Quien la creó puede reabrirla.',
  clash: 'Los dos nombres jugaron un mismo torneo: no pueden ser la misma persona.',
  full: 'La liga está llena: no caben más torneos.',
  busy: 'Demasiados intentos seguidos. Espera un minuto.',
  offline: 'No hay conexión con el servidor. Vuelve a intentarlo.',
};
