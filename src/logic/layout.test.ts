import { describe, expect, it } from 'vitest';
import { hasLayoutChoice, isTabletViewport, tableLayout, type TableLayout } from './layout';

/** Asiento en cada área, para leer la distribución como un dibujo. */
const seatAt = (l: TableLayout) => Object.fromEntries(l.cells.map((c) => [c.area, c.seat]));

describe('distribución', () => {
  it('todos los asientos aparecen una vez y cada área existe en la cuadrícula', () => {
    for (let n = 2; n <= 6; n++) {
      for (const style of ['sides', 'rows'] as const) {
        const l = tableLayout(n, false, style);
        expect(l.cells.map((c) => c.seat)).toEqual([...Array(n).keys()]);
        const areas = new Set(l.areas.join(' ').split(' '));
        expect(areas.has('h')).toBe(true);
        for (const c of l.cells) expect(areas.has(c.area)).toBe(true);
        expect(l.rows).toHaveLength(l.areas.length);
        for (const row of l.areas) expect(row.split(' ')).toHaveLength(l.columns);
      }
    }
  });

  it('a los lados (por defecto): cuadros girados hacia los lados largos', () => {
    const l4 = tableLayout(4, false);
    expect(seatAt(l4)).toEqual({ c: 0, a: 1, b: 2, d: 3 });
    expect(l4.cells.map((c) => c.rotation)).toEqual([90, 90, 270, 270]);
    expect(l4.cells.every((c) => c.variant === 'wide')).toBe(true);
    // 6: uno arriba, dos a cada lado y uno abajo, en sentido horario desde abajo a la izquierda.
    const l6 = tableLayout(6, false);
    expect(l6.cells.map((c) => [c.area, c.rotation])).toEqual([
      ['d', 90], ['b', 90], ['a', 180], ['c', 270], ['e', 270], ['f', 0],
    ]);
  });

  it('en filas: la distribución clásica arriba y abajo', () => {
    const l = tableLayout(5, false, 'rows');
    expect(l.areas).toEqual(['a a a b b b', 'h h h h h h', 'c c d d e e']);
    expect(seatAt(l)).toEqual({ c: 0, a: 1, b: 2, e: 3, d: 4 });
    expect(l.cells.filter((c) => c.rotation === 180).map((c) => c.seat)).toEqual([1, 2]);
    expect(tableLayout(2, false, 'rows').cells[0]).toMatchObject({ variant: 'large', lifeSize: 140 });
  });

  it('con 2 jugadores y en tablet no hay que elegir', () => {
    expect(tableLayout(2, false, 'sides')).toEqual(tableLayout(2, false, 'rows'));
    expect(hasLayoutChoice(2, false)).toBe(false);
    expect(hasLayoutChoice(4, false)).toBe(true);
    expect(hasLayoutChoice(4, true)).toBe(false);
  });

  it('tablet', () => {
    expect(tableLayout(4, true, 'sides').cells.every((c) => c.variant === 'tablet' && c.rotation % 180 === 0)).toBe(true);
    expect(tableLayout(5, true).cells.every((c) => c.variant === 'tablet')).toBe(true);
    expect(isTabletViewport(1180, 820)).toBe(true);
    expect(isTabletViewport(820, 1180)).toBe(false);
    expect(isTabletViewport(844, 390)).toBe(false);
  });

  it('tablet: la columna lateral mira al centro y las filas quedan en reflejo', () => {
    const mirrored = (n: number) => Object.fromEntries(tableLayout(n, true).cells.map((c) => [c.area, !!c.mirror]));
    expect(mirrored(2)).toEqual({ a: false, b: false });
    expect(mirrored(3)).toEqual({ a: false, b: false, c: true });
    // Arriba (girados): a izquierda → reflejada; b derecha → normal. Abajo: c normal, d reflejada.
    expect(mirrored(4)).toEqual({ a: true, b: false, c: false, d: true });
    expect(mirrored(5)).toEqual({ a: true, b: false, c: false, d: false, e: true });
    // Columna del medio: las dos a la derecha en pantalla (b girado → reflejado).
    expect(mirrored(6)).toEqual({ a: true, b: true, c: false, d: false, e: false, f: true });
  });
});
