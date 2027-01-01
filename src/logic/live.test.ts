import { describe, expect, it } from 'vitest';
import { applyMessage, expire, isTournament, mergeTournament, parseCode, same, showCode, type ClientMsg, type Room } from './live';
import { DEFAULT_RULES, addPlayers, createTournament, prepareRound, setResult, startRound, type Tournament } from './tournament';

const started = (n: number) => startRound(prepareRound(addPlayers(createTournament('Prueba', DEFAULT_RULES, 1), Array.from({ length: n }, (_, i) => `J${i}`)), 2), 3);
const places = (t: Tournament, table: number) => Object.fromEntries(t.rounds.at(-1)!.tables[table].playerIds.map((id, i) => [id, i + 1]));
const room = (doc: Tournament): Room => ({ version: 1, doc, orgHash: 'x', joinKey: 'ABC234', seats: {}, phones: {}, hidden: false, touchedAt: 1 });
const ok = (r: Room, from: Parameters<typeof applyMessage>[1], msg: ClientMsg) => {
  const next = applyMessage(r, from, msg);
  if ('error' in next) throw new Error(next.error);
  return next;
};
const ORG = { org: true } as const;
const phone = (token: string) => ({ org: false, token }) as const;

describe('códigos', () => {
  it('ida y vuelta, escritos a mano o desde el enlace', () => {
    expect(showCode('K7MQ2XRD', 'ABC234')).toBe('K7MQ-2XRD-ABC-234');
    const want = { id: 'K7MQ2XRD', key: 'ABC234', role: 'player' };
    expect(parseCode(' k7mq 2xrd abc234')).toEqual(want);
    expect(parseCode('https://pulsotracker.com/entrar/K7MQ2XRD#ABC234')).toEqual(want);
    expect(parseCode(showCode('K7MQ2XRD', 'ABCDEFGHJKMNPQRS'))?.role).toBe('org');
  });
  it('rechaza lo incompleto o con letras que no se usan', () => {
    for (const bad of ['', 'K7MQ2XRD', 'K7MQ2XRDABC23', 'K7MQ2XRDABC23O']) expect(parseCode(bad)).toBeNull();
  });
});

describe('validación', () => {
  it('acepta torneos reales en cualquier etapa', () => {
    const t = started(10);
    expect(isTournament(createTournament('a', DEFAULT_RULES, 1))).toBe(true);
    expect(isTournament(JSON.parse(JSON.stringify(setResult(t, 0, t.rounds[0].tables[0].id, places(t, 0)))))).toBe(true);
  });
  it('rechaza datos rotos', () => {
    const t = started(6);
    const table = t.rounds[0].tables[0];
    const bad: unknown[] = [
      null, [], 'x', { ...t, id: 'corto' }, { ...t, extra: 1 }, { ...t, name: 'a'.repeat(61) }, { ...t, players: [...t.players, t.players[0]] },
      { ...t, rounds: [{ startedAt: 1, tables: [{ ...table, playerIds: ['nadie'] }] }] },
      { ...t, rounds: [{ startedAt: 1, tables: [table, { ...table, id: 'otra' }] }] },
      { ...t, rounds: [{ startedAt: 1, tables: [{ ...table, places: { [table.playerIds[0]]: 1 } }] }] },
      { ...t, rules: { ...t.rules, points: [Number.NaN] } },
    ];
    for (const v of bad) expect(isTournament(v)).toBe(false);
  });
});

describe('juntar cambios', () => {
  it('el resultado de una mesa no se pierde si el organizador anota otra a la vez', () => {
    const base = started(8);
    const [a, b] = base.rounds[0].tables;
    const local = setResult({ ...base, name: 'Otro' }, 0, a.id, places(base, 0));
    const server = setResult(base, 0, b.id, places(base, 1));
    const m = mergeTournament(base, local, server);
    expect(m.name).toBe('Otro');
    expect(m.rounds[0].tables.map((x) => !!x.places)).toEqual([true, true]);
    expect(isTournament(m)).toBe(true);
  });
  it('en el mismo resultado manda el organizador, y sin cambios locales manda el servidor', () => {
    const base = started(4);
    const [x] = base.rounds[0].tables;
    const mine = Object.fromEntries(x.playerIds.map((id) => [id, 1]));
    const server = setResult(base, 0, x.id, places(base, 0));
    expect(mergeTournament(base, setResult(base, 0, x.id, mine), server).rounds[0].tables[0].places).toEqual(mine);
    expect(same(mergeTournament(base, base, server), server)).toBe(true);
  });
  it('si el organizador volvió a preparar las mesas, el resultado que llegó no cuenta', () => {
    const base = started(4);
    const local = { ...base, rounds: [{ ...base.rounds[0], startedAt: null }] };
    const server = setResult(base, 0, base.rounds[0].tables[0].id, places(base, 0));
    expect(mergeTournament(base, local, server).rounds[0].tables[0].places).toBeNull();
  });
});

describe('sala', () => {
  const t = started(8);
  const [one, two] = t.rounds[0].tables;
  const [ana, beto] = one.playerIds;

  it('un teléfono por jugador; cambiar de nombre libera el anterior', () => {
    let r = ok(room(t), phone('A'), { type: 'claim', playerId: ana });
    expect(applyMessage(r, phone('B'), { type: 'claim', playerId: ana })).toEqual({ error: 'taken' });
    r = ok(r, phone('A'), { type: 'claim', playerId: beto });
    expect(r.seats).toEqual({ [beto]: 'A' });
  });

  it('solo el teléfono de la mesa envía el resultado, y una sola vez', () => {
    let r = ok(room(t), phone('A'), { type: 'claim', playerId: ana });
    r = ok(r, phone('B'), { type: 'claim', playerId: beto });
    const send: ClientMsg = { type: 'result', tableId: one.id, places: places(t, 0) };
    expect(ok(r, phone('A'), send)).toBe(r);
    expect(ok(r, phone('A'), { type: 'phone', tableId: two.id, on: true })).toBe(r);
    r = ok(r, phone('A'), { type: 'phone', tableId: one.id, on: true });
    expect(applyMessage(r, phone('B'), { type: 'phone', tableId: one.id, on: true })).toEqual({ error: 'taken' });
    expect(ok(r, phone('B'), send)).toBe(r);
    expect(applyMessage(r, phone('A'), { ...send, places: { [ana]: 1 } })).toEqual({ error: 'invalid' });
    r = ok(r, phone('A'), send);
    expect(r.doc.rounds[0].tables[0].places).toEqual(send.places);
    expect([r.version, r.phones]).toEqual([2, {}]);
    expect(ok(r, phone('A'), send)).toBe(r);
  });

  it('el organizador libera la mesa o el teléfono y otro lo toma', () => {
    let r = ok(room(t), phone('A'), { type: 'claim', playerId: ana });
    r = ok(r, phone('B'), { type: 'claim', playerId: beto });
    r = ok(r, phone('A'), { type: 'phone', tableId: one.id, on: true });
    const free = ok(r, ORG, { type: 'freeTable', tableId: one.id });
    expect(ok(free, phone('B'), { type: 'phone', tableId: one.id, on: true }).phones).toEqual({ [one.id]: beto });
    expect(ok(r, ORG, { type: 'freePlayer', playerId: ana })).toMatchObject({ phones: {}, seats: { [beto]: 'B' } });
  });

  it('a los 90 días quedan los resultados sin teléfonos; sin resultados, nada', () => {
    const r = { ...room(t), seats: { [ana]: 'A' }, phones: { [one.id]: ana } };
    expect(expire(r)).toBeNull();
    const doc = setResult(t, 0, one.id, places(t, 0));
    expect(expire({ ...r, doc })).toMatchObject({ doc, seats: {}, phones: {} });
  });

  it('solo el organizador oculta los resultados', () => {
    expect(ok(room(t), ORG, { type: 'hide', on: true }).hidden).toBe(true);
    expect(ok(room(t), phone('A'), { type: 'hide', on: true }).hidden).toBe(false);
  });

  it('un cambio sobre una versión vieja no pisa nada; un jugador no puede organizar', () => {
    const r = room(t);
    expect(ok(r, ORG, { type: 'put', base: 0, doc: { ...t, name: 'Viejo' } })).toBe(r);
    expect(ok(r, ORG, { type: 'put', base: 1, doc: { ...t, name: 'Nuevo' } })).toMatchObject({ version: 2, doc: { name: 'Nuevo' } });
    expect(ok(r, phone('A'), { type: 'put', base: 1, doc: { ...t, name: 'Nuevo' } })).toBe(r);
    expect(ok(r, phone('A'), { type: 'freeTable', tableId: one.id })).toBe(r);
    expect(applyMessage(r, ORG, { type: 'put', base: 1, doc: { ...t, id: 'K7MQ2XRD' } })).toEqual({ error: 'invalid' });
  });
});
