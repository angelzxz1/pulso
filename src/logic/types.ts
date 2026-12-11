export type ClockMode = 'bank' | 'perTurn' | 'none';

export interface GameSettings {
  playerCount: 2 | 3 | 4 | 5 | 6;
  startingLife: 20 | 30 | 40;
  clockMode: ClockMode;
  bankMinutes: number;
  bonusSeconds: number;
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
}

export type DieKind = 'Moneda' | 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';

export interface DiceState {
  lastDie: DieKind;
  lastResult: string;
  history: string[];
}

export const PLAYER_COLORS = ['#5B8CFF', '#F0A23B', '#3CC4A0', '#E36D9A', '#A98BFA', '#D9CB5B'] as const;
export const MANA_COLORS: ManaColor[] = ['W', 'U', 'B', 'R', 'G', 'C'];

export const DEFAULT_SETTINGS: GameSettings = {
  playerCount: 4,
  startingLife: 40,
  clockMode: 'bank',
  bankMinutes: 20,
  bonusSeconds: 30,
  perTurnMinutes: 3,
};
