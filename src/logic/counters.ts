import { newId } from './id';
import type { ManaColor, Player, TokenType } from './types';
import { MANA_COLORS } from './types';

export type CounterKind = 'poison' | 'energy' | 'experience' | 'commanderTax';

export const COMMANDER_DAMAGE_MAX = 21;
export const POISON_MAX = 10;
export const POISON_ALERT = 7;
export const COMMANDER_ALERT = 15;

const clamp = (v: number, min: number, max = Infinity) => Math.min(max, Math.max(min, v));

export function adjustLife(p: Player, delta: number): Player {
  return { ...p, life: p.life + delta };
}

/** `delta` son "pasos": en impuesto de comandante cada paso vale 2. */
export function adjustCounter(p: Player, kind: CounterKind, delta: number): Player {
  switch (kind) {
    case 'poison':
      return { ...p, poison: clamp(p.poison + delta, 0, POISON_MAX) };
    case 'energy':
      return { ...p, energy: clamp(p.energy + delta, 0) };
    case 'experience':
      return { ...p, experience: clamp(p.experience + delta, 0) };
    case 'commanderTax':
      return { ...p, commanderTax: clamp(p.commanderTax + delta * 2, 0) };
  }
}

export function adjustMana(p: Player, color: ManaColor, delta: number): Player {
  return { ...p, mana: { ...p.mana, [color]: clamp(p.mana[color] + delta, 0) } };
}

export function clearMana(p: Player): Player {
  return { ...p, mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 } };
}

export function manaTotal(p: Player): number {
  return MANA_COLORS.reduce((t, c) => t + p.mana[c], 0);
}

/** Cambia el daño recibido de `fromId`. Si el enlace está activo, la vida cambia en lo que realmente cambió el daño. */
export function adjustCommanderDamage(p: Player, fromId: string, delta: number): Player {
  const before = p.commanderDamage[fromId] ?? 0;
  const after = clamp(before + delta, 0, COMMANDER_DAMAGE_MAX);
  const applied = after - before;
  if (applied === 0) return p;
  return {
    ...p,
    commanderDamage: { ...p.commanderDamage, [fromId]: after },
    life: p.linkCommanderDamageToLife ? p.life - applied : p.life,
  };
}

export function maxCommanderDamage(p: Player): number {
  return Object.values(p.commanderDamage).reduce((m, v) => Math.max(m, v), 0);
}

/** ¿Pierde según las reglas? Vida 0, 10 de veneno o 21 de daño de un mismo comandante. */
export function isLethal(p: Player): boolean {
  return p.life <= 0 || p.poison >= POISON_MAX || maxCommanderDamage(p) >= COMMANDER_DAMAGE_MAX;
}

export function isOut(p: Player): boolean {
  return p.outOverride ? p.outOverride === 'out' : isLethal(p);
}

/** Cambia el estado a mano. Si coincide con las reglas, vuelve a mandar la regla. */
export function setOut(p: Player, out: boolean): Player {
  return { ...p, outOverride: out === isLethal(p) ? undefined : out ? 'out' : 'in' };
}

export function setLinkCommanderDamage(p: Player, on: boolean): Player {
  return { ...p, linkCommanderDamageToLife: on };
}

export function addToken(p: Player, name: string, description: string, count: number): Player {
  const t: TokenType = { id: newId(), name: name.trim(), description: description.trim(), count: clamp(Math.floor(count), 0) };
  return { ...p, tokens: [...p.tokens, t] };
}

export function editToken(p: Player, id: string, name: string, description: string): Player {
  return {
    ...p,
    tokens: p.tokens.map((t) => (t.id === id ? { ...t, name: name.trim(), description: description.trim() } : t)),
  };
}

export function removeToken(p: Player, id: string): Player {
  return { ...p, tokens: p.tokens.filter((t) => t.id !== id) };
}

export function adjustToken(p: Player, id: string, delta: number): Player {
  return { ...p, tokens: p.tokens.map((t) => (t.id === id ? { ...t, count: clamp(t.count + delta, 0) } : t)) };
}

export function tokensTotal(p: Player): number {
  return p.tokens.reduce((t, k) => t + k.count, 0);
}

/** Chips de la mesa (§7.2): solo los ≠ 0, en orden fijo. */
export function tableChips(p: Player): string[] {
  const chips: string[] = [];
  if (p.poison) chips.push(`VEN ${p.poison}`);
  if (p.energy) chips.push(`ENE ${p.energy}`);
  if (p.experience) chips.push(`EXP ${p.experience}`);
  if (p.commanderTax) chips.push(`IMP +${p.commanderTax}`);
  const cmd = maxCommanderDamage(p);
  if (cmd) chips.push(`CMD ${cmd}`);
  const mana = manaTotal(p);
  if (mana) chips.push(`MANÁ ${mana}`);
  return chips;
}
