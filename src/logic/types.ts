export type ClockMode = 'bank' | 'perTurn' | 'none';

export interface GameSettings {
  playerCount: 2 | 3 | 4 | 5 | 6;
  startingLife: 20 | 30 | 40;
  clockMode: ClockMode;
  bankMinutes: number;
  perTurnMinutes: number;
}

export interface TokenType {
  id: string;
  name: string;
  description: string;
  count: number;
}

export type ManaColor = 'W' | 'U' | 'B' | 'R' | 'G' | 'C';
export type Mana = Record<ManaColor, number>;

/** Un cambio de vida (una racha de toques seguidos cuenta como uno). */
export interface LifeChange {
  from: number;
  to: number;
  /** Rival que lo causó: solo se sabe con el daño de comandante. */
  by?: string;
  /** Hora real del último toque de la racha. */
  at: number;
  /** Duración de la partida y ronda en ese momento. */
  elapsedMs: number;
  round: number;
}

export type Marker = 'monarch' | 'initiative';

export interface Player {
  id: string;
  seat: number;
  name: string;
  color: string;
  life: number;
  poison: number;
  energy: number;
  experience: number;
  commanderTax: number;
  mana: Mana;
  commanderDamage: Record<string, number>;
  linkCommanderDamageToLife: boolean;
  tokens: TokenType[];
  clockMs: number;
  /** Tiempo de reloj usado en toda la partida (en "Por turno" clockMs se reinicia; esto no). */
  usedMs: number;
  log: LifeChange[];
  /** Decisión de la mesa que manda sobre las reglas: se rindió ('out') o sigue aunque debería perder ('in'). */
  outOverride?: 'out' | 'in';
}

export interface Game {
  id: string;
  settings: GameSettings;
  players: Player[];
  runningPlayerId: string | null;
  runningSince: number | null;
  lastRunningPlayerId: string | null;
  elapsedMs: number;
  startedAt: number;
  monarch: string | null;
  initiative: string | null;
  /** Elegido por sorteo para empezar. */
  starterId: string | null;
  /** Quien jugó el primer turno: al volver a él empieza otra ronda. */
  firstPlayerId: string | null;
  turnPlayerId: string | null;
  turn: number;
  round: number;
  /** Queda uno solo en pie, pero la mesa eligió seguir jugando. */
  endDismissed: boolean;
  /** Mesa de un torneo conectado. */
  tournament?: {
    id: string;
    tableId: string;
    round: number;
    table: number;
    /** Qué pasa al quedarse sin tiempo. */
    timeout: 'turn' | 'now' | 'warn';
    /** Jugadores eliminados, del primero al último en caer. */
    outs: string[];
  };
}

export type DieKind = 'Moneda' | 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';

export interface DiceState {
  lastDie: DieKind;
  /** Una cara por dado lanzado. */
  lastFaces: string[];
  /** Resumen: la cara, la suma o "2 caras, 1 cruz". */
  lastResult: string;
  history: string[];
  /** Cuántos dados se lanzan a la vez. */
  count: number;
}

/** Partida terminada, guardada solo en este dispositivo. */
export interface FinishedGame {
  id: string;
  endedAt: number;
  durationMs: number;
  clockMode: ClockMode;
  startingLife: number;
  rounds: number;
  /** null: empate o sin ganador. */
  winnerId: string | null;
  players: { id: string; name: string; color: string; life: number; usedMs: number }[];
}

/** Los 6 primeros son los de los asientos por defecto. */
export const PLAYER_COLORS = [
  '#5B8CFF', '#F0A23B', '#3CC4A0', '#E36D9A', '#A98BFA', '#D9CB5B',
  '#E5484D', '#4FC3E8', '#8FD14F', '#C850E0', '#B5835A', '#ECEAE4',
] as const;
export const COLOR_NAMES: Record<string, string> = {
  '#5B8CFF': 'Azul', '#F0A23B': 'Ámbar', '#3CC4A0': 'Verde', '#E36D9A': 'Rosa', '#A98BFA': 'Violeta', '#D9CB5B': 'Amarillo',
  '#E5484D': 'Rojo', '#4FC3E8': 'Celeste', '#8FD14F': 'Lima', '#C850E0': 'Fucsia', '#B5835A': 'Marrón', '#ECEAE4': 'Blanco',
};
export const MANA_COLORS: ManaColor[] = ['W', 'U', 'B', 'R', 'G', 'C'];

export const DEFAULT_SETTINGS: GameSettings = {
  playerCount: 4,
  startingLife: 40,
  clockMode: 'bank',
  bankMinutes: 20,
  perTurnMinutes: 3,
};
