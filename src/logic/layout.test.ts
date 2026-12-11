import { describe, expect, it } from 'vitest';
import { isTabletViewport, tableLayout } from './layout';

describe('distribución (§8)', () => {
  it('teléfono', () => {
    expect(tableLayout(2, false)).toMatchObject({ top: [1], bottom: [0], topVariant: 'large', bottomVariant: 'large' });
    expect(tableLayout(3, false)).toMatchObject({ top: [1], bottom: [0, 2], topVariant: 'large', bottomVariant: 'normal' });
    expect(tableLayout(4, false)).toMatchObject({ top: [1, 2], bottom: [0, 3] });
    expect(tableLayout(5, false)).toMatchObject({ top: [1, 2], bottom: [0, 4, 3], topVariant: 'normal', bottomVariant: 'compact' });
    expect(tableLayout(6, false)).toMatchObject({ top: [1, 2, 3], bottom: [0, 5, 4], topVariant: 'compact' });
  });
  it('todos los asientos aparecen una vez', () => {
    for (let n = 2; n <= 6; n++) {
      const l = tableLayout(n, false);
      expect([...l.top, ...l.bottom].sort()).toEqual([...Array(n).keys()]);
    }
  });
  it('tablet', () => {
    expect(tableLayout(4, true).topVariant).toBe('tablet');
    expect(tableLayout(5, true).bottomVariant).toBe('compact');
    expect(tableLayout(6, true).topVariant).toBe('compact');
    expect(isTabletViewport(1180, 820)).toBe(true);
    expect(isTabletViewport(820, 1180)).toBe(false);
    expect(isTabletViewport(844, 390)).toBe(false);
  });
});
