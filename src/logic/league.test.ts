import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LEAGUE_RULES, applyLeague, champions, entryOk, isLeague, isNewLeague, leagueCsv, leagueStandings, parseTarget, publicLeague,
  renameInLeague, targetPath, toEntry, type League, type LeagueOp, type LeagueRoom, type LeagueRules, type LeagueSender,
} from './league';
import { DEFAULT_RULES, addPlayers, createTournament, prepareRound, setResult, startRound } from './tournament';

const league = (rules: Partial<LeagueRules> = {}, rows: [string, number, number][][] = []): League => ({
  id: 'K7MQ2XRD', name: 'Liga', createdAt: 1, endedAt: null, aliases: {}, final: null, rules: { ...DEFAULT_LEAGUE_RULES, ...rules },
  entries: rows.map((r, i) => ({ id: `AAAA222${i + 2}`, name: `T${i + 1}`, at: 10 + i, rows: r.map(([name, place, points]) => ({ name, place, points })) })),
});
const three = [
  [['Ana', 1, 10], ['Beto', 2, 6]],
  [['ana ', 2, 4], ['Beto', 1, 12], ['Caro', 3, 1]],
  [['Ana', 1, 9], ['Caro', 2, 5]],
] as [string, number, number][][];
const table = (l: League) => leagueStandings(l).map((r) => [r.place, r.name, r.points]);
const owner: LeagueSender = { role: 'owner', token: 'o' };
const helper: LeagueSender = { role: 'helper', token: 'h' };
const room = (doc: League): LeagueRoom => ({ doc, ownerHash: 'x', helperKey: 'ABCDE23456', hidden: false, by: {} });
const ok = (r: LeagueRoom, from: LeagueSender, op: LeagueOp) => {
  const next = applyLeague(r, from, op, 99);
  if ('error' in next) throw new Error(next.error);
  return next;
};

describe('tabla de la liga', () => {
  it('suma los puntos de los torneos sin distinguir mayúsculas ni espacios', () => {
    expect(table(league({}, three))).toEqual([[1, 'Ana', 23], [2, 'Beto', 18], [3, 'Caro', 6]]);
  });
  it('puntos por puesto, asistencia y mejores resultados', () => {
    expect(table(league({ scoring: 'place', placePoints: [5, 3], attendance: 1 }, three))).toEqual([[1, 'Ana', 16], [2, 'Beto', 10], [3, 'Caro', 5]]);
    const best = leagueStandings(league({ best: 1 }, three));
    expect(best.map((r) => [r.name, r.points])).toEqual([['Beto', 12], ['Ana', 10], ['Caro', 5]]);
    expect(best[1].scores.map((x) => x.counts)).toEqual([true, false, false]);
  });
  it('desempates', () => {
    const rows = [[['Ana', 1, 5], ['Beto', 2, 3]], [['Beto', 2, 2], ['Caro', 1, 5]]] as [string, number, number][][];
    expect(table(league({}, rows)).map((r) => r[0])).toEqual([1, 1, 1]);
    expect(table(league({ tiebreak: 'wins' }, rows)).map((r) => [r[0], r[1]])).toEqual([[1, 'Ana'], [1, 'Caro'], [3, 'Beto']]);
    expect(table(league({ tiebreak: 'attended' }, rows))[0][1]).toBe('Beto');
  });
  it('campeón por puntos o por la mesa final', () => {
    const l = league({}, three);
    expect(champions(l)).toEqual([]);
    expect(champions({ ...l, endedAt: 5 })).toEqual(['Ana']);
    expect(champions({ ...l, endedAt: 5, final: [{ name: 'Beto', place: 1 }, { name: 'Ana', place: 2 }] })).toEqual(['Beto']);
  });
  it('csv con una columna por torneo', () => {
    const lines = leagueCsv(league({}, three), ';').split('\r\n');
    expect(lines[0]).toContain('T1 (AAAA-2222);T2 (AAAA-2223)');
    expect(lines[2]).toBe('K7MQ-2XRD;2;Beto;18;1;2;6;12;');
  });
});

describe('nombres', () => {
  const l = league({}, [[['Beto', 1, 5], ['Ana', 2, 2]], [['Alberto', 1, 5]]]);
  const join = (x: League, a: string, b: string, forget = false) => renameInLeague(x, a, b, forget) as League;
  it('une dos nombres, encadena y separa', () => {
    const one = join(l, 'Alberto', 'Beto');
    expect(table(one)).toEqual([[1, 'Beto', 10], [2, 'Ana', 2]]);
    expect(leagueStandings(one)[0].others).toEqual(['Alberto']);
    expect(table(join(one, 'Beto', 'Alberto R.'))[0]).toEqual([1, 'Alberto R.', 10]);
    expect(table(join(join(one, 'Beto', 'X'), 'X', 'Beto'))[0]).toEqual([1, 'Beto', 10]);
    expect(table(ok(room(one), owner, { type: 'split', name: 'Alberto' }).doc)).toHaveLength(3);
  });
  it('no une a dos que jugaron el mismo torneo', () => {
    expect(renameInLeague(l, 'Ana', 'beto')).toEqual({ error: 'clash' });
  });
  it('si más tarde juegan juntos, cada uno conserva lo suyo', () => {
    const both = { ...join(l, 'Alberto', 'Beto') };
    both.entries = [...both.entries, { id: 'AAAA2229', name: 'T', at: 50, rows: [{ name: 'Beto', place: 1, points: 4 }, { name: 'Alberto', place: 2, points: 1 }] }];
    expect(table(both)).toEqual([[1, 'Beto', 14], [2, 'Ana', 2], [3, 'Alberto', 1]]);
    expect(table(publicLeague(both))).toEqual(table(both));
  });
  it('lo público no revela el nombre anterior y olvidar lo borra de verdad', () => {
    expect(JSON.stringify(publicLeague(join(l, 'Alberto', 'Jugador 1')))).not.toContain('lberto');
    expect(JSON.stringify(join(join(l, 'Alberto', 'Beto'), 'Beto', 'Jugador 1', true))).not.toMatch(/lberto|eto/i);
  });
  it('los nombres especiales de JavaScript no rompen nada', () => {
    const odd = league({}, [[['constructor', 1, 5], ['__proto__', 2, 3]]]);
    expect(table(odd)).toEqual([[1, 'constructor', 5], [2, '__proto__', 3]]);
    expect(table(join(odd, 'constructor', 'Ana'))[0][1]).toBe('Ana');
  });
});

describe('permisos', () => {
  const [a, b] = league({}, three).entries;
  it('un ayudante solo cambia los torneos que sumó', () => {
    let r = ok(room(league()), helper, { type: 'entry', entry: a });
    r = ok(r, owner, { type: 'entry', entry: b });
    expect(applyLeague(r, helper, { type: 'entry', entry: { ...b, name: 'Otro' } }, 1)).toEqual({ error: 'taken' });
    expect(applyLeague(r, helper, { type: 'removeEntry', id: b.id }, 1)).toEqual({ error: 'taken' });
    r = ok(r, helper, { type: 'entry', entry: { ...a, name: 'Corregido' } });
    expect(r.doc.entries.map((e) => e.name).sort()).toEqual(['Corregido', 'T2']);
    // El dueño lo corrige sin quitárselo.
    r = ok(r, owner, { type: 'entry', entry: a });
    expect(ok(r, helper, { type: 'removeEntry', id: a.id }).doc.entries).toHaveLength(1);
  });
  it('lo demás es solo del dueño', () => {
    const ops: LeagueOp[] = [
      { type: 'rename', from: 'Ana', to: 'X' }, { type: 'split', name: 'x' }, { type: 'settings', name: 'X', rules: DEFAULT_LEAGUE_RULES },
      { type: 'final', places: [{ name: 'A', place: 1 }, { name: 'B', place: 2 }] }, { type: 'end', on: true }, { type: 'hide', on: true }, { type: 'helperKey', key: 'ABCDE23457' },
    ];
    for (const op of ops) expect(applyLeague(room(league()), helper, op, 1)).toEqual({ error: 'key' });
    for (const op of ops) expect('error' in applyLeague(room(league()), owner, op, 1)).toBe(false);
  });
  it('terminada no recibe torneos hasta que se reabre', () => {
    const done = ok(room(league({}, three)), owner, { type: 'final', places: [{ name: 'Ana', place: 1 }, { name: 'Beto', place: 2 }] });
    expect(done.doc.endedAt).toBe(99);
    expect(applyLeague(done, owner, { type: 'entry', entry: a }, 1)).toEqual({ error: 'ended' });
    expect(ok(done, owner, { type: 'end', on: false }).doc).toMatchObject({ endedAt: null, final: null });
  });
  it('rechaza lo mal formado', () => {
    expect(isNewLeague(league())).toBe(true);
    expect(isNewLeague(league({}, three))).toBe(false);
    expect(isLeague(league({}, three))).toBe(true);
    expect(isLeague({ ...league(), extra: 1 })).toBe(false);
    expect(entryOk({ ...a, rows: [] })).toBe(false);
    expect(entryOk({ ...a, rows: [a.rows[0], a.rows[0]] })).toBe(false);
    expect(applyLeague(room(league()), owner, { type: 'nada' } as never, 1)).toEqual({ error: 'invalid' });
  });
});

it('un torneo terminado se convierte en una fecha de la liga', () => {
  let t = addPlayers(createTournament('Viernes', DEFAULT_RULES, 5), ['Ana', 'Beto', 'Jugador 3', 'Dani']);
  t = startRound(prepareRound(t, 6), 7);
  const [x] = t.rounds[0].tables;
  const id = (n: string) => t.players.find((p) => p.name === n)!.id;
  t = setResult(t, 0, x.id, { [id('Ana')]: 1, [id('Beto')]: 2, [id('Jugador 3')]: 3, [id('Dani')]: 4 });
  const e = toEntry(t);
  expect(entryOk(e)).toBe(true);
  expect(e.rows.map((r) => [r.place, r.name, r.points])).toEqual([[1, 'Ana', 5], [2, 'Beto', 2], [3, `Jugador 3 (${t.id.slice(0, 4)})`, 1], [4, 'Dani', 0]]);
});

describe('lo que lee el lector de QR', () => {
  const path = (v: string) => {
    const t = parseTarget(v);
    return t && targetPath(t);
  };
  it('enlaces y códigos de Pulso', () => {
    expect(path('https://pulsotracker.com/entrar/K7MQ2XRD#ABC234')).toBe('/entrar/K7MQ2XRD#ABC234');
    expect(path('k7mq-2xrd-abc-234')).toBe('/entrar/K7MQ2XRD#ABC234');
    expect(path('https://pulsotracker.com/resultados/K7MQ-2XRD')).toBe('/resultados/K7MQ2XRD');
    expect(path('K7MQ-2XRD')).toBe('/resultados/K7MQ2XRD');
    expect(path('https://pulsotracker.com/liga/K7MQ-2XRD')).toBe('/liga/K7MQ2XRD');
    expect(path('https://pulsotracker.com/liga/K7MQ2XRD#ABCDE23456')).toBe('/liga/K7MQ2XRD#ABCDE23456');
    expect(parseTarget('K7MQ-2XRD-ABCDE-23456-ABCDE-23456')).toMatchObject({ kind: 'league', role: 'owner' });
    expect(parseTarget(`K7MQ2XRD${'A'.repeat(16)}`)).toMatchObject({ kind: 'organize' });
  });
  it('lo demás se ignora', () => {
    for (const v of ['', 'https://example.com', 'https://example.com/K7MQ2XRD', 'WIFI:S:casa;;', 'K7MQ2XR', 'https://pulsotracker.com/entrar/K7MQ2XRD', '/liga/K7MQ2XRD#ABC', 'javascript:alert(1)//liga/K7MQ2XRD#!!ABC']) expect(parseTarget(v)).toBeNull();
  });
});
