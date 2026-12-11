import { expect, it } from 'vitest';
import { tintedBackground } from './color';

// La fórmula de §4 da 64 en el canal azul (255·0.16 + 28·0.84 = 64.32); el ejemplo del MD dice 66.
it('fondo teñido del azul sigue la fórmula de §4', () => {
  expect(tintedBackground('#5B8CFF')).toBe('rgb(34, 43, 64)');
});
