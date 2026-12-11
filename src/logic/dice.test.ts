import { describe, expect, it } from 'vitest';
import { applyRoll, DICE, DIE_SIDES, INITIAL_DICE, randomInt, ROLL_STEPS_MS, rollFace } from './dice';

describe('dados', () => {
  it('los 8 dados dan valores en su rango', () => {
    for (const d of DICE) {
      for (let i = 0; i < 500; i++) {
        const r = rollFace(d);
        if (d === 'Moneda') expect(['Cara', 'Cruz']).toContain(r);
        else {
          const n = Number(r);
          expect(n).toBeGreaterThanOrEqual(1);
          expect(n).toBeLessThanOrEqual(DIE_SIDES[d]);
        }
      }
    }
  });
  it('sale cada cara del d6', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) seen.add(rollFace('d6'));
    expect(seen.size).toBe(6);
  });
  it('randomInt descarta valores sesgados', () => {
    const seq = [0xffffffff, 5];
    expect(randomInt(6, () => seq.shift()!)).toBe(6);
  });
  it('"Antes:" guarda los últimos 4', () => {
    let s = applyRoll(INITIAL_DICE, 'd6', '4');
    expect(s.history).toEqual([]);
    s = applyRoll(s, 'Moneda', 'Cara');
    s = applyRoll(s, 'd20', '12');
    s = applyRoll(s, 'd8', '1');
    s = applyRoll(s, 'd4', '2');
    s = applyRoll(s, 'd100', '77');
    expect(s.history).toEqual(['d4: 2', 'd8: 1', 'd20: 12', 'Moneda: Cara']);
    expect(s).toMatchObject({ lastDie: 'd100', lastResult: '77' });
  });
  it('la animación dura menos de 2 s', () => {
    expect(ROLL_STEPS_MS.reduce((a, b) => a + b, 0) + 250).toBeLessThan(2000);
  });
});
