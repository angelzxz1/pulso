export type TileVariant = 'large' | 'normal' | 'compact' | 'tablet' | 'wide';

/**
 * 'sides': los jugadores se sientan en los lados largos del teléfono (cuadros anchos, girados 90°).
 * 'rows': dos filas enfrentadas, arriba y abajo (cuadros altos).
 */
export type LayoutStyle = 'sides' | 'rows';

/** Giro del cuadro, en grados horarios, para que quede derecho para quien está sentado en ese lado. */
export type Rotation = 0 | 90 | 180 | 270;

export interface Cell {
  seat: number;
  /** Nombre del área en `areas` (una letra). */
  area: string;
  rotation: Rotation;
  variant: TileVariant;
  /** Tamaño de vida en px para cuadros 'large'. */
  lifeSize?: number;
  /** Tablet: la columna lateral (reloj, daño, contadores) va a la izquierda del cuadro, no a la derecha. */
  mirror?: boolean;
}

export interface TableLayout {
  /** grid-template-areas, una cadena por fila. "h" es el centro (Menú y duración). */
  areas: string[];
  /** grid-template-rows, una medida por fila. */
  rows: string[];
  columns: number;
  /** En orden de asiento (0, 1, 2…). */
  cells: Cell[];
}

type Spec = [area: string, rotation: Rotation, variant: TileVariant, lifeSize?: number];

function make(areas: string[], rows: string[], seats: Spec[]): TableLayout {
  return {
    areas,
    rows,
    columns: areas[0].split(' ').length,
    cells: seats.map(([area, rotation, variant, lifeSize], seat) => ({ seat, area, rotation, variant, lifeSize })),
  };
}

const HALVES = ['1fr', 'auto', '1fr'];

/**
 * Los asientos van en el orden de juego, en sentido horario, empezando abajo a la izquierda.
 * Arriba se gira 180°, a la izquierda 90° y a la derecha 270°.
 */
const ROWS: Record<number, TableLayout> = {
  2: make(['a', 'h', 'b'], HALVES, [['b', 0, 'large', 140], ['a', 180, 'large', 140]]),
  3: make(['a a', 'h h', 'b c'], HALVES, [['b', 0, 'normal'], ['a', 180, 'large', 120], ['c', 0, 'normal']]),
  4: make(['a b', 'h h', 'c d'], HALVES, [['c', 0, 'normal'], ['a', 180, 'normal'], ['b', 180, 'normal'], ['d', 0, 'normal']]),
  5: make(['a a a b b b', 'h h h h h h', 'c c d d e e'], HALVES, [
    ['c', 0, 'compact'], ['a', 180, 'normal'], ['b', 180, 'normal'], ['e', 0, 'compact'], ['d', 0, 'compact'],
  ]),
  6: make(['a b c', 'h h h', 'd e f'], HALVES, [
    ['d', 0, 'compact'], ['a', 180, 'compact'], ['b', 180, 'compact'], ['c', 180, 'compact'], ['f', 0, 'compact'], ['e', 0, 'compact'],
  ]),
};

const SIDES: Record<number, TableLayout> = {
  2: ROWS[2],
  3: make(['a a', 'h h', 'b c'], HALVES, [['b', 90, 'wide'], ['a', 180, 'large', 120], ['c', 270, 'wide']]),
  4: make(['a b', 'h h', 'c d'], HALVES, [['c', 90, 'wide'], ['a', 90, 'wide'], ['b', 270, 'wide'], ['d', 270, 'wide']]),
  5: make(['a a', 'b c', 'h h', 'd e'], ['1fr', '1fr', 'auto', '2fr'], [
    ['d', 90, 'wide'], ['b', 90, 'wide'], ['a', 180, 'wide'], ['c', 270, 'wide'], ['e', 270, 'wide'],
  ]),
  6: make(['a a', 'b c', 'h h', 'd e', 'f f'], ['1fr', '1fr', 'auto', '1fr', '1fr'], [
    ['d', 90, 'wide'], ['b', 90, 'wide'], ['a', 180, 'wide'], ['c', 270, 'wide'], ['e', 270, 'wide'], ['f', 0, 'wide'],
  ]),
};

/** ¿Hay más de una distribución para elegir? (Con 2 jugadores, y en tablet, no.) */
export function hasLayoutChoice(playerCount: number, tablet: boolean): boolean {
  return !tablet && playerCount >= 3;
}

export function tableLayout(playerCount: number, tablet: boolean, style: LayoutStyle = 'sides'): TableLayout {
  const rows = ROWS[playerCount];
  if (!rows) throw new Error(`Cantidad de jugadores no válida: ${playerCount}`);
  // En tablet horizontal los lados largos ya son arriba y abajo.
  if (tablet) {
    return { ...rows, cells: rows.cells.map((c) => ({ ...c, variant: 'tablet', lifeSize: undefined, mirror: sideFacesCenter(rows, c) })) };
  }
  return style === 'sides' ? SIDES[playerCount] : rows;
}

/**
 * Tablet: la columna lateral de cada cuadro mira al centro de la pantalla, así las dos filas
 * quedan como un reflejo. Los de la mitad izquierda la tienen a su derecha en pantalla y los de
 * la derecha a su izquierda; los del medio, a la derecha en pantalla. Un cuadro que ocupa todo el
 * ancho (2 jugadores, el de arriba con 3) la deja a su derecha, como siempre.
 * Devuelve true si hay que ponerla a la izquierda del cuadro (visto por su dueño).
 */
function sideFacesCenter(l: TableLayout, c: Cell): boolean {
  const row = l.areas.find((r) => r.split(' ').includes(c.area))!.split(' ');
  const first = row.indexOf(c.area);
  const last = row.lastIndexOf(c.area);
  if (first === 0 && last === l.columns - 1) return false;
  const center = (first + last + 1) / 2;
  const screenRight = center <= l.columns / 2; // izquierda o medio → columna a la derecha en pantalla
  // Girado 180°, la derecha del dueño es la izquierda de la pantalla.
  const ownerRight = c.rotation === 180 ? !screenRight : screenRight;
  return !ownerRight;
}

/** Tablet: lado corto ≥ 700 px y horizontal. */
export function isTabletViewport(width: number, height: number): boolean {
  return Math.min(width, height) >= 700 && width > height;
}
