export type TileVariant = 'large' | 'normal' | 'compact' | 'tablet';

export interface TableLayout {
  /** Asientos de la fila de arriba, izq → der en pantalla (sin rotar). */
  top: number[];
  /** Asientos de la fila de abajo, izq → der. */
  bottom: number[];
  topVariant: TileVariant;
  bottomVariant: TileVariant;
}

const PHONE: Record<number, TableLayout> = {
  2: { top: [1], bottom: [0], topVariant: 'large', bottomVariant: 'large' },
  3: { top: [1], bottom: [0, 2], topVariant: 'large', bottomVariant: 'normal' },
  4: { top: [1, 2], bottom: [0, 3], topVariant: 'normal', bottomVariant: 'normal' },
  5: { top: [1, 2], bottom: [0, 4, 3], topVariant: 'normal', bottomVariant: 'compact' },
  6: { top: [1, 2, 3], bottom: [0, 5, 4], topVariant: 'compact', bottomVariant: 'compact' },
};

export function tableLayout(playerCount: number, tablet: boolean): TableLayout {
  const base = PHONE[playerCount];
  if (!base) throw new Error(`Cantidad de jugadores no válida: ${playerCount}`);
  if (!tablet) return base;
  if (playerCount >= 5) return { ...base, topVariant: 'compact', bottomVariant: 'compact' };
  return { ...base, topVariant: 'tablet', bottomVariant: 'tablet' };
}

/** Tablet: lado corto ≥ 700 px y horizontal. */
export function isTabletViewport(width: number, height: number): boolean {
  return Math.min(width, height) >= 700 && width > height;
}
