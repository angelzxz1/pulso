import type { DiceState, DieKind } from './types';

export const DICE: DieKind[] = ['Moneda', 'd4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100'];

export const DIE_SIDES: Record<DieKind, number> = {
  Moneda: 2, d4: 4, d6: 6, d8: 8, d10: 10, d12: 12, d20: 20, d100: 100,
};

/** Tiempos (ms) entre cambios de número durante la animación (§9). */
export const ROLL_STEPS_MS = [40, 45, 45, 50, 55, 60, 70, 80, 95, 115, 140, 170, 200];

export type RandomUint32 = () => number;

export const cryptoUint32: RandomUint32 = () => {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0];
};

/** Entero uniforme en [1, n] sin sesgo de módulo. */
export function randomInt(n: number, rnd: RandomUint32 = cryptoUint32): number {
  const limit = Math.floor(0x1_0000_0000 / n) * n;
  let x: number;
  do x = rnd(); while (x >= limit);
  return (x % n) + 1;
}

export function rollFace(kind: DieKind, rnd: RandomUint32 = cryptoUint32): string {
  const v = randomInt(DIE_SIDES[kind], rnd);
  if (kind === 'Moneda') return v === 1 ? 'Cara' : 'Cruz';
  return String(v);
}

export const MAX_DICE = 6;

export function rollFaces(kind: DieKind, count: number, rnd: RandomUint32 = cryptoUint32): string[] {
  return Array.from({ length: count }, () => rollFace(kind, rnd));
}

/** "d6", "3d6", "Moneda", "3 monedas". */
export function rollLabel(kind: DieKind, count: number): string {
  if (count <= 1) return kind;
  return kind === 'Moneda' ? `${count} monedas` : `${count}${kind}`;
}

/** La cara, la suma de los dados o cuántas caras y cruces. */
export function rollResult(kind: DieKind, faces: string[]): string {
  if (faces.length <= 1) return faces[0] ?? '';
  if (kind !== 'Moneda') return String(faces.reduce((t, f) => t + Number(f), 0));
  const heads = faces.filter((f) => f === 'Cara').length;
  const tails = faces.length - heads;
  return [heads && `${heads} ${heads > 1 ? 'caras' : 'cara'}`, tails && `${tails} ${tails > 1 ? 'cruces' : 'cruz'}`].filter(Boolean).join(', ');
}

/** Con varios dados, también los sumandos: "3 + 5 + 1 = 9". */
export function rollDetail(kind: DieKind, faces: string[]): string {
  const result = rollResult(kind, faces);
  return faces.length > 1 && kind !== 'Moneda' ? `${faces.join(' + ')} = ${result}` : result;
}

/** Aplica un tiro: el anterior pasa al principio de "Antes:" (máx. 4). */
export function applyRoll(state: DiceState, kind: DieKind, faces: string[]): DiceState {
  const history = state.lastResult
    ? [`${rollLabel(state.lastDie, state.lastFaces.length)}: ${state.lastResult}`, ...state.history].slice(0, 4)
    : state.history.slice(0, 4);
  return { ...state, lastDie: kind, lastFaces: faces, lastResult: rollResult(kind, faces), history };
}

export const INITIAL_DICE: DiceState = { lastDie: 'd20', lastFaces: [], lastResult: '', history: [], count: 1 };

/** Polígono regular con punta arriba, centrado en 50,50. */
export function regularPolygon(sides: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < sides; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / sides;
    pts.push(`${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}
