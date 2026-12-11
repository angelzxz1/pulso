import { describe, expect, it } from 'vitest';
import {
  addToken, adjustCommanderDamage, adjustCounter, adjustLife, adjustMana, adjustToken, clearMana, editToken,
  manaTotal, removeToken, setLinkCommanderDamage, tableChips, tokensTotal,
} from './counters';
import { createGame } from './game';
import { DEFAULT_SETTINGS } from './types';

const g = createGame(DEFAULT_SETTINGS, [0, 1, 2, 3].map((i) => ({ name: `J${i}`, color: '#000000' })), 0);
const p = g.players[0];
const rival = g.players[1].id;

describe('contadores', () => {
  it('la vida puede ser negativa', () => {
    expect(adjustLife({ ...p, life: 3 }, -10).life).toBe(-7);
  });
  it('veneno entre 0 y 10', () => {
    expect(adjustCounter(p, 'poison', -1).poison).toBe(0);
    expect(adjustCounter({ ...p, poison: 9 }, 'poison', 10).poison).toBe(10);
  });
  it('impuesto de 2 en 2 y nunca bajo 0', () => {
    expect(adjustCounter(p, 'commanderTax', 1).commanderTax).toBe(2);
    expect(adjustCounter({ ...p, commanderTax: 2 }, 'commanderTax', -10).commanderTax).toBe(0);
  });
  it('energía y experiencia no bajan de 0', () => {
    expect(adjustCounter(p, 'energy', -1).energy).toBe(0);
    expect(adjustCounter(p, 'experience', -1).experience).toBe(0);
  });
  it('maná: suma, mínimo 0 y vaciar', () => {
    let q = adjustMana(p, 'U', 3);
    q = adjustMana(q, 'G', -1);
    q = adjustMana(q, 'R', 2);
    expect(manaTotal(q)).toBe(5);
    expect(manaTotal(clearMana(q))).toBe(0);
  });
});

describe('daño de comandante', () => {
  it('queda entre 0 y 21 y mueve la vida en lo mismo', () => {
    let q = adjustCommanderDamage(p, rival, 20);
    expect(q.commanderDamage[rival]).toBe(20);
    expect(q.life).toBe(20);
    q = adjustCommanderDamage(q, rival, 5);
    expect(q.commanderDamage[rival]).toBe(21);
    expect(q.life).toBe(19);
    q = adjustCommanderDamage(q, rival, -30);
    expect(q.commanderDamage[rival]).toBe(0);
    expect(q.life).toBe(40);
  });
  it('sin enlace no toca la vida', () => {
    const q = adjustCommanderDamage(setLinkCommanderDamage(p, false), rival, 3);
    expect(q.life).toBe(40);
    expect(q.commanderDamage[rival]).toBe(3);
  });
});

describe('tokens', () => {
  it('agregar, sumar, restar, editar y eliminar', () => {
    let q = addToken(p, ' Tóptero ', '1/1 · Vuela', 3);
    q = addToken(q, 'Tesoro', '', 1);
    const [t1, t2] = q.tokens;
    expect(t1.name).toBe('Tóptero');
    expect(tokensTotal(q)).toBe(4);
    q = adjustToken(q, t2.id, -5);
    expect(q.tokens[1].count).toBe(0);
    expect(q.tokens).toHaveLength(2);
    q = editToken(q, t1.id, 'Soldado', '1/1');
    expect(q.tokens[0]).toMatchObject({ name: 'Soldado', description: '1/1', count: 3 });
    q = removeToken(q, t1.id);
    expect(q.tokens).toHaveLength(1);
    expect(tokensTotal(q)).toBe(0);
  });
});

describe('chips', () => {
  it('solo ≠ 0, en orden', () => {
    expect(tableChips(p)).toEqual([]);
    let q = adjustMana(p, 'W', 2);
    q = adjustCommanderDamage(q, rival, 6);
    q = adjustCounter(q, 'commanderTax', 2);
    q = adjustCounter(q, 'energy', 3);
    q = adjustCounter(q, 'poison', 1);
    q = adjustCounter(q, 'experience', 1);
    expect(tableChips(q)).toEqual(['VEN 1', 'ENE 3', 'EXP 1', 'IMP +4', 'CMD 6', 'MANÁ 2']);
  });
});
