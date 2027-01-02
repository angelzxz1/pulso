import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Choice } from '../components/Choice';
import { ConfirmSheet, Segmented, Sheet, Stepper, Switch, controls as c } from '../components/Controls';
import { ChevronLeft, ChevronRight } from '../components/Icons';
import { QrCode } from '../components/QrCode';
import { ResultSheet } from '../components/ResultSheet';
import { randomKey, same } from '../logic/live';
import {
  HELPER_LENGTH, byDate, champions, leagueCsv, leagueStandings, parseTarget, showLeagueCode,
  type League, type LeagueEntry, type LeagueError, type LeagueOp, type LeagueRules, type LeagueStanding, type LeagueView,
} from '../logic/league';
import { MAX_TABLE, addPlayers, showId, type Tournament } from '../logic/tournament';
import { LEAGUE_ERRORS, changeLeague, eraseLeague, fetchLeague, joinLeague, leagueUrl, useLeagues, type SavedLeague } from '../state/leagues';
import { saveText } from '../state/saveFile';
import { useTournaments } from '../state/tournaments';
import { ptsLabel } from './Tournament';
import s from './Tournament.module.css';

const date = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });
const pts = (v: number) => v.toLocaleString('es');
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
export const torneos = (n: number) => count(n, 'torneo', 'torneos');

type Tab = 'table' | 'dates' | 'rules';
type Change = (op: LeagueOp) => Promise<boolean>;

/** Una liga: su tabla y sus torneos para cualquiera; lo demás, según el código que tenga este teléfono. */
export function LeagueScreen() {
  const nav = useNavigate();
  const { hash } = useLocation();
  const id = (useParams().id ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const saved = useLeagues((st) => st.leagues[id]) as SavedLeague | undefined;
  const save = useLeagues((st) => st.save);
  const forget = useLeagues((st) => st.forget);
  const [guest, setGuest] = useState<LeagueView | null>(null);
  const [error, setError] = useState<LeagueError | null>(null);
  /** La invitación no sirvió: se dice aunque la liga se pueda mirar. */
  const [refused, setRefused] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('table');
  const [sheet, setSheet] = useState<'share' | 'leave' | null>(null);

  const target = hash ? parseTarget(`/liga/${id}${hash}`) : null;
  const key = target?.kind === 'league' ? target.key : null;
  const load = useCallback(async () => {
    setLoading(true);
    // El código de una invitación se guarda y se quita de la dirección.
    if (hash) {
      const failed = key ? await joinLeague(id, key) : 'key';
      setLoading(false);
      // Sin conexión se conserva, para poder reintentar.
      if (failed === 'offline' || failed === 'busy') return setError(failed);
      setRefused(!!failed);
      nav(`/liga/${id}`, { replace: true });
      return;
    }
    const r = await fetchLeague(id);
    if (typeof r === 'string') setError(r);
    else {
      setGuest(r);
      setError(null);
    }
    setLoading(false);
  }, [hash, id, key, nav]);
  useEffect(() => {
    void load();
    const wake = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', wake);
    return () => document.removeEventListener('visibilitychange', wake);
  }, [load]);

  const change: Change = async (op) => {
    const failed = await changeLeague(id, op);
    setError(failed);
    return !failed;
  };

  const view = saved?.view ?? (guest?.league.id === id ? guest : null);
  const l = view?.league;
  const owner = saved?.role === 'owner';
  const won = l ? champions(l) : [];
  return (
    <main className={`screen ${s.page}`}>
      <header className={c.header}>
        <button className={c.back} onClick={() => nav('/torneos', { replace: true })}>
          <ChevronLeft /> Torneos
        </button>
        <span className={`${s.code} num`} aria-label={`ID de la liga: ${showId(id)}`}>{showId(id)}</span>
      </header>
      <h1 className={s.h1}>{l?.name ?? 'Liga'}</h1>
      {refused && !error && <p className={s.warn} role="alert">{LEAGUE_ERRORS.key}</p>}
      {error && (
        <div className={s.live}>
          <p className={`${s.warn} ${s.grow}`} role="alert">{LEAGUE_ERRORS[error]}{l && error === 'offline' ? ' Se muestra lo último que llegó.' : ''}</p>
          <button className={c.secondary} disabled={loading} onClick={() => void load()}>Reintentar</button>
        </div>
      )}
      {!l ? (!error && <p className={s.help} role="status">Cargando…</p>) : (
        <>
          <div className={s.live}>
            <span className={`${s.help} ${s.grow}`}>
              {torneos(l.entries.length)} · {owner ? 'La organizas tú' : saved?.role === 'helper' ? 'Puedes sumar torneos' : 'Solo lectura'}{view.hidden ? ' · Oculta' : ''}
            </span>
            {!saved && <button className={c.secondary} onClick={() => save(id, { role: null, key: '', view })}>Guardar</button>}
            {saved && !owner && <button className={c.secondary} onClick={() => setSheet('leave')}>Quitar</button>}
            {(owner || !view.hidden) && <button className={c.secondary} onClick={() => setSheet('share')}>Compartir</button>}
          </div>
          {l.endedAt && won.length > 0 && <p className={s.lead}>{won.length > 1 ? 'Ganaron la liga' : 'Ganó la liga'}: <strong>{won.join(', ')}</strong></p>}
          <Segmented label="Secciones de la liga" value={tab} onChange={setTab}
            options={[{ value: 'table', label: 'Tabla' }, { value: 'dates', label: 'Torneos' }, { value: 'rules', label: 'Reglas' }]} />
          {tab === 'table' && <Table l={l} owner={owner} change={change} />}
          {tab === 'dates' && <Dates l={l} view={view} saved={saved} change={change} />}
          {tab === 'rules' && (owner ? <RulesForm l={l} change={change} /> : <RulesText l={l} />)}
        </>
      )}
      {sheet === 'share' && view && <ShareSheet view={view} saved={saved} change={change} onClose={() => setSheet(null)} onErased={() => nav('/torneos', { replace: true })} />}
      {sheet === 'leave' && (
        <ConfirmSheet title="¿Quitar esta liga de tu teléfono? Los torneos que ya sumaste se quedan en ella." confirmLabel="Quitar" onClose={() => setSheet(null)}
          onConfirm={() => {
            forget(id);
            nav('/torneos', { replace: true });
          }} />
      )}
    </main>
  );
}

/* ---------- Tabla ---------- */

function Table({ l, owner, change }: { l: League; owner: boolean; change: Change }) {
  const [open, setOpen] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const rows = leagueStandings(l);
  const row = rows.find((r) => r.key === open);
  const wins = l.rules.tiebreak === 'wins';
  return (
    <>
      {!rows.length && <p className={s.help}>La tabla aparece al terminar el primer torneo de la liga.</p>}
      {rows.length > 0 && (
        <>
          <p className={s.help}>
            {l.final ? 'Así quedó la tabla antes de la final. ' : ''}{l.rules.best ? `Cuentan los ${l.rules.best} mejores resultados de cada uno. ` : ''}Toca un nombre para ver sus torneos.
          </p>
          <table className={s.standings}>
            <thead>
              <tr>
                <th scope="col">#</th><th scope="col">Jugador</th><th scope="col">{wins ? 'Ganados' : 'Torneos'}</th><th scope="col">Puntos</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} data-first={r.place === 1 || undefined}>
                  <td className="num">{r.place}</td>
                  <th scope="row"><button className={s.rowBtn} onClick={() => setOpen(r.key)}>{r.name}</button></th>
                  <td className="num">{wins ? r.wins : r.attended}</td>
                  <td className="num">{pts(r.points)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {l.final && (
        <section className={s.section}>
          <h2 className="section-label">Mesa final</h2>
          <ul className={`${s.card} ${s.results}`}>
            {[...l.final].sort((a, b) => a.place - b.place).map((x) => (
              <li key={x.name}><span className={`${s.pos} num`}>{x.place}.º</span><span className={s.name}>{x.name}</span></li>
            ))}
          </ul>
        </section>
      )}
      {owner && rows.length > 0 && <Ending l={l} rows={rows} change={change} />}
      {rows.length > 0 && (
        <section className={s.section}>
          <button className={c.secondary} onClick={() => {
            setFailed(false);
            const name = l.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'liga';
            saveText(`${name}-${showId(l.id)}.csv`, leagueCsv(l)).catch(() => setFailed(true));
          }}>Exportar a Excel (.csv)</button>
          {failed && <p className={s.warn} role="alert">No se pudo guardar el archivo.</p>}
        </section>
      )}
      {row && <PlayerSheet l={l} row={row} rows={rows} owner={owner} change={change} onClose={() => setOpen(null)} />}
    </>
  );
}

/** Terminar por puntos, o jugar la mesa final. */
function Ending({ l, rows, change }: { l: League; rows: LeagueStanding[]; change: Change }) {
  const nav = useNavigate();
  const [sheet, setSheet] = useState<'end' | 'reopen' | 'final' | 'result' | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const links = useLeagues((st) => st.links);
  const link = useLeagues((st) => st.link);
  const tournaments = useTournaments((st) => st.tournaments);
  const final = tournaments.find((t) => links[t.id]?.final && links[t.id].league === l.id);
  const close = () => setSheet(null);

  if (l.endedAt) {
    return (
      <>
        <button className={c.secondary} onClick={() => setSheet('reopen')}>Reabrir la liga</button>
        {sheet === 'reopen' && (
          <ConfirmSheet title={`¿Reabrir la liga?${l.final ? ' El resultado de la final se borra.' : ''}`} confirmLabel="Reabrir" onClose={close}
            onConfirm={async () => {
              close();
              // Si la final se jugó aquí como torneo, deja de estar ligada: si no, se volvería a enviar.
              if (await change({ type: 'end', on: false }) && final) useLeagues.getState().unlink(final.id);
            }} />
        )}
      </>
    );
  }
  if (l.rules.final === 'points') {
    return (
      <>
        <button className={c.ghost} onClick={() => setSheet('end')}>Terminar la liga</button>
        {sheet === 'end' && (
          <ConfirmSheet title={`¿Terminar la liga? ${rows.filter((r) => r.place === 1).length > 1 ? 'Hay empate en el primer puesto: ganarán' : 'Ganará'} ${rows.filter((r) => r.place === 1).map((r) => r.name).join(', ')}.`}
            confirmLabel="Terminar" onClose={close} onConfirm={() => { close(); void change({ type: 'end', on: true }); }} />
        )}
      </>
    );
  }
  if (final) return <button className={c.primary} onClick={() => nav(`/torneo/${final.id}`)}>Ir a la mesa final</button>;
  const play = () => {
    const { create, update } = useTournaments.getState();
    const id = create(`Final · ${l.name}`.slice(0, 40));
    update(id, (t) => addPlayers({ ...t, rules: { ...t.rules, rounds: 1 } }, picked));
    link(id, l.id, true);
    nav(`/torneo/${id}`);
  };
  return (
    <>
      <button className={c.ghost} disabled={rows.length < 2} onClick={() => { setPicked(rows.slice(0, l.rules.finalists).map((r) => r.name)); setSheet('final'); }}>Jugar la mesa final</button>
      {sheet === 'final' && (
        <Sheet title="Mesa final" onClose={close}>
          <p className={s.help}>Clasifican los {l.rules.finalists} primeros. Si alguien no puede venir o hay empate, cambia la selección.</p>
          <ul className={s.list}>
            {rows.slice(0, Math.max(12, l.rules.finalists * 2)).map((r) => {
              const on = picked.includes(r.name);
              return (
                <li key={r.key} className={s.row}>
                  <button className={s.pickName} role="checkbox" aria-checked={on} disabled={!on && picked.length >= MAX_TABLE}
                    onClick={() => setPicked(on ? picked.filter((x) => x !== r.name) : [...picked, r.name])}>
                    <span className={s.check} aria-hidden="true" /><span className={s.name}>{r.place}. {r.name}</span><span className={`${s.small} num`}>{ptsLabel(r.points)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button className={c.primary} disabled={picked.length < 2} onClick={play}>Jugarla con el reloj de Pulso</button>
          <button className={c.secondary} disabled={picked.length < 2} onClick={() => setSheet('result')}>Solo anotar el resultado</button>
          <button className={c.ghost} onClick={close}>Cancelar</button>
        </Sheet>
      )}
      {sheet === 'result' && (
        <ResultSheet title="Resultado de la final" players={picked.map((name) => ({ id: name, name }))} places={{}} onClose={close}
          onSave={(places) => { close(); void change({ type: 'final', places: picked.map((name) => ({ name, place: places[name] })) }); }} />
      )}
    </>
  );
}

function PlayerSheet({ l, row, rows, owner, change, onClose }: { l: League; row: LeagueStanding; rows: LeagueStanding[]; owner: boolean; change: Change; onClose: () => void }) {
  const [name, setName] = useState(row.name);
  const [error, setError] = useState('');
  const other = rows.find((r) => r.key !== row.key && r.key === name.trim().toLocaleLowerCase('es'));
  const clash = !!other && other.scores.some((x) => row.scores.some((y) => y.entry.id === x.entry.id));
  const act = async (op: LeagueOp) => {
    if (await change(op)) onClose();
    else setError('No se pudo guardar. Revisa la conexión.');
  };
  return (
    <Sheet title={row.name} onClose={onClose}>
      <ul className={s.results}>
        {row.scores.map((x) => (
          <li key={x.entry.id}>
            <span className={`${s.pos} num`}>{x.place}.º</span>
            <span className={s.name}>{x.entry.name} <span className={s.tag}>{date.format(x.entry.at)}</span></span>
            <span className={`num ${x.counts ? '' : s.dropped}`}>{ptsLabel(x.points)}</span>
          </li>
        ))}
      </ul>
      {row.scores.some((x) => !x.counts) && <p className={s.help}>Lo tachado no cuenta: solo suman sus {l.rules.best} mejores resultados.</p>}
      {owner && (
        <details className={s.past}>
          <summary>Cambiar el nombre o unirlo con otro</summary>
        <form className={s.form} onSubmit={(e) => { e.preventDefault(); void act({ type: 'rename', from: row.name, to: name.trim() }); }}>
          <label className={c.field}>
            <span className={c.fieldLabel}>Nombre en la liga</span>
            <input className={c.input} value={name} maxLength={30} list="liga-nombres" onChange={(e) => setName(e.target.value)} autoComplete="off" />
          </label>
          <datalist id="liga-nombres">{rows.filter((r) => r !== row).map((r) => <option key={r.key} value={r.name} />)}</datalist>
          <p className={clash ? s.warn : s.help} role="status">
            {clash ? LEAGUE_ERRORS.clash : other ? `Se unirá con ${other.name}: sus puntos quedarán juntos.` : 'Si se anotó con otro nombre en algún torneo, escribe aquí ese nombre para unirlos.'}
          </p>
          <button className={c.primary} disabled={!name.trim() || name.trim() === row.name || clash}>{other ? 'Unir' : 'Guardar'}</button>
          {row.others.map((o) => (
            <button key={o} type="button" className={c.secondary} onClick={() => void act({ type: 'split', name: o })}>Separar a "{o}"</button>
          ))}
          {error && <p className={s.warn} role="alert">{error}</p>}
        </form>
        </details>
      )}
      <button className={c.ghost} onClick={onClose}>Cerrar</button>
    </Sheet>
  );
}

/* ---------- Torneos ---------- */

function Dates({ l, view, saved, change }: { l: League; view: LeagueView; saved: SavedLeague | undefined; change: Change }) {
  const nav = useNavigate();
  const [removing, setRemoving] = useState<LeagueEntry | null>(null);
  const [adding, setAdding] = useState(false);
  const { tournaments } = useTournaments();
  const { links, unlink } = useLeagues();
  const can = saved?.role && !l.endedAt;
  const waiting = tournaments.filter((t) => links[t.id]?.league === l.id && !links[t.id].final && !l.entries.some((e) => e.id === t.id));
  return (
    <>
      {can && <button className={c.primary} onClick={() => setAdding(true)}>Sumar un torneo</button>}
      {!l.entries.length && !waiting.length && <p className={s.help}>Todavía no hay torneos en esta liga.</p>}
      <ul className={s.list}>
        {waiting.map((t) => (
          <li key={t.id} className={s.item}>
            <button className={s.open} onClick={() => nav(`/torneo/${t.id}`)}>
              <span className={s.grow}><span className={s.itemName}>{t.name}</span><span className={s.help}>{t.endedAt ? 'Por enviar' : 'Se suma al terminar'}</span></span>
              <ChevronRight />
            </button>
          </li>
        ))}
        {byDate(l).reverse().map((e) => {
          const first = e.rows.filter((r) => r.place === 1).map((r) => r.name);
          return (
            <li key={e.id} className={s.item}>
              <button className={s.open} onClick={() => nav(tournaments.some((t) => t.id === e.id) ? `/torneo/${e.id}` : `/resultados/${e.id}`)}>
                <span className={s.grow}>
                  <span className={s.itemName}>{e.name}</span>
                  <span className={s.help}>{first.length > 1 ? 'Ganaron' : 'Ganó'} {first.join(', ')} · {count(e.rows.length, 'jugador', 'jugadores')}</span>
                  <span className={s.help}>{date.format(e.at)} · {showId(e.id)}</span>
                </span>
                <ChevronRight />
              </button>
              {can && (saved.role === 'owner' || view.mine.includes(e.id)) && <button className={s.textBtn} onClick={() => setRemoving(e)} aria-label={`Quitar ${e.name} de la liga`}>Quitar</button>}
            </li>
          );
        })}
      </ul>
      {adding && <AddSheet l={l} onClose={() => setAdding(false)} />}
      {removing && (
        <ConfirmSheet title={`¿Quitar "${removing.name}" de la liga? Sus puntos dejan de contar. El torneo no se borra.`} confirmLabel="Quitar" onClose={() => setRemoving(null)}
          onConfirm={async () => {
            const { id } = removing;
            setRemoving(null);
            if (await change({ type: 'removeEntry', id }) && links[id]?.league === l.id) unlink(id);
          }} />
      )}
    </>
  );
}

/** Crear un torneo para la liga, o sumar uno que ya está en este teléfono. */
function AddSheet({ l, onClose }: { l: League; onClose: () => void }) {
  const nav = useNavigate();
  const { tournaments, create } = useTournaments();
  const { links, link } = useLeagues();
  const [name, setName] = useState(`${l.name} · ${l.entries.length + 1}`.slice(0, 40));
  const free = tournaments.filter((t: Tournament) => !links[t.id] && !l.entries.some((e) => e.id === t.id));
  return (
    <Sheet title="Sumar un torneo" onClose={onClose}>
      <form className={s.form} onSubmit={(e) => {
        e.preventDefault();
        const id = create(name.trim());
        link(id, l.id);
        nav(`/torneo/${id}`);
      }}>
        <label className={c.field}>
          <span className={c.fieldLabel}>Torneo nuevo</span>
          <input className={c.input} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" required />
        </label>
        <button className={c.primary} disabled={!name.trim()}>Crear</button>
      </form>
      {free.length > 0 && (
        <section className={s.section}>
          <h2 className="section-label">O uno de este teléfono</h2>
          <ul className={s.list}>
            {free.map((t) => (
              <li key={t.id} className={s.row}>
                <button className={s.pickName} onClick={() => { link(t.id, l.id); onClose(); }}>
                  <span className={s.name}>{t.name}</span><span className={s.tag}>{t.endedAt ? 'Terminado' : 'En juego'}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className={s.help}>Al terminar, el nombre del torneo, los de sus jugadores y sus puntos se envían a la liga. Avísales a los jugadores; sirve un apodo.</p>
      <button className={c.ghost} onClick={onClose}>Cancelar</button>
    </Sheet>
  );
}

/* ---------- Reglas ---------- */

function RulesText({ l }: { l: League }) {
  const r = l.rules;
  const lines = [
    r.scoring === 'points' ? 'Se suman los puntos ganados en cada torneo.' : `Puntos según el puesto final de cada torneo: ${r.placePoints.map((p, i) => [p, i] as const).filter(([p]) => p > 0).map(([p, i]) => `${i + 1}.º, ${pts(p)}`).join('; ')}.`,
    r.attendance ? `Cada torneo jugado da ${ptsLabel(r.attendance)} más.` : '',
    r.best ? `Cuentan los ${r.best} mejores resultados de cada jugador.` : 'Cuentan todos los torneos.',
    { shared: 'Con los mismos puntos se comparte el puesto.', wins: 'Con los mismos puntos va primero quien ganó más torneos.', attended: 'Con los mismos puntos va primero quien jugó más torneos.' }[r.tiebreak],
    r.final === 'points' ? 'Gana quien quede primero en la tabla.' : `Los ${r.finalists} primeros juegan una mesa final, y quien la gana es campeón.`,
  ];
  return <div className={s.section}>{lines.filter(Boolean).map((x) => <p key={x} className={s.lead}>{x}</p>)}</div>;
}

function RulesForm({ l, change }: { l: League; change: Change }) {
  const [name, setName] = useState(l.name);
  const [r, setR] = useState(l.rules);
  const [busy, setBusy] = useState(false);
  const set = (fn: (r: LeagueRules) => Partial<LeagueRules>) => setR((x) => ({ ...x, ...fn(x) }));
  const dirty = name.trim() !== l.name || !same(r, l.rules);
  return (
    <>
      <label className={c.field}>
        <span className={c.fieldLabel}>Nombre de la liga</span>
        <input className={c.input} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </label>
      <section className={s.section}>
        <h2 className="section-label">Puntos</h2>
        <Choice label="Qué suma cada torneo" value={r.scoring} onChange={(scoring) => set(() => ({ scoring }))}
          options={[
            { value: 'points', label: 'Los puntos que cada uno ganó en el torneo' },
            { value: 'place', label: 'Puntos fijos según el puesto final' },
          ]} />
        {r.scoring === 'points' && <p className={s.help}>Los torneos con más rondas o con otros puntos pesan más. Si van a ser distintos entre sí, conviene usar puntos fijos.</p>}
        <div className={s.grid}>
          {r.scoring === 'place' && r.placePoints.map((p, i) => (
            <Stepper key={i} label={`${i + 1}.º puesto`} display={ptsLabel(p)} canDec={p > 0}
              onStep={(d) => set((x) => ({ placePoints: x.placePoints.map((v, j) => (j === i ? clamp(v + d, 0, 999) : v)) }))} />
          ))}
          <Stepper label="Extra por asistir" display={r.attendance ? ptsLabel(r.attendance) : 'No'} canDec={r.attendance > 0} holdStep={1}
            onStep={(d) => set((x) => ({ attendance: clamp(x.attendance + d, 0, 999) }))} />
          <Stepper label="Torneos que cuentan" display={r.best ? `${r.best} mejores` : 'Todos'} canDec={r.best > 0} holdStep={1}
            onStep={(d) => set((x) => ({ best: clamp(x.best + d, 0, 200) }))} />
        </div>
        <Choice label="Si hay igualdad en la tabla" value={r.tiebreak} onChange={(tiebreak) => set(() => ({ tiebreak }))}
          options={[
            { value: 'shared', label: 'Comparten el puesto' },
            { value: 'wins', label: 'Va primero quien ganó más torneos' },
            { value: 'attended', label: 'Va primero quien jugó más torneos' },
          ]} />
      </section>
      <section className={s.section}>
        <h2 className="section-label">Final</h2>
        <Choice label="Quién gana la liga" value={r.final} onChange={(final) => set(() => ({ final }))}
          options={[
            { value: 'points', label: 'El primero de la tabla' },
            { value: 'table', label: 'Los mejores juegan una mesa final' },
          ]} />
        {r.final === 'table' && (
          <Stepper label="Jugadores en la final" display={String(r.finalists)} canDec={r.finalists > 2} holdStep={1}
            onStep={(d) => set((x) => ({ finalists: clamp(x.finalists + d, 2, MAX_TABLE) }))} />
        )}
      </section>
      <div className={s.bar}>
        <p className={s.help}>Cambiar las reglas vuelve a calcular toda la tabla.</p>
        <button className={c.primary} disabled={!dirty || !name.trim() || busy} onClick={async () => {
          setBusy(true);
          await change({ type: 'settings', name: name.trim(), rules: r });
          setBusy(false);
        }}>{busy ? 'Guardando…' : dirty ? 'Guardar cambios' : 'Guardado'}</button>
      </div>
    </>
  );
}

/* ---------- Compartir ---------- */

function ShareSheet({ view, saved, change, onClose, onErased }: { view: LeagueView; saved: SavedLeague | undefined; change: Change; onClose: () => void; onErased: () => void }) {
  const { league: l, hidden, helperKey } = view;
  const owner = saved?.role === 'owner';
  const [who, setWho] = useState<'see' | 'help'>('see');
  const [confirm, setConfirm] = useState<'erase' | 'renew' | null>(null);
  const [error, setError] = useState<LeagueError | null>(null);
  return (
    <Sheet title="Compartir la liga" onClose={onClose}>
      {owner && (
        <Segmented label="Para qué es el código" value={who} onChange={setWho}
          options={[{ value: 'see', label: 'Ver la tabla' }, { value: 'help', label: 'Sumar torneos' }]} />
      )}
      {who === 'help' && helperKey ? (
        <>
          <p className={s.help}>Solo para quienes organizan contigo: pueden sumar sus torneos y corregirlos, pero no cambiar las reglas ni los de otros.</p>
          <QrCode className={s.qr} text={leagueUrl(l.id, helperKey)} label={`Código QR para sumar torneos: ${showLeagueCode(l.id, helperKey)}`} />
          <p className={`${s.bigCode} num`}>{showLeagueCode(l.id, helperKey)}</p>
          <button className={c.secondary} onClick={() => setConfirm('renew')}>Cambiar este código</button>
        </>
      ) : hidden ? (
        <p className={s.help}>La liga está oculta: solo la ven quienes la organizan.</p>
      ) : (
        <>
          <p className={s.help}>Cualquiera con este código o el ID ve la tabla y los torneos, sin poder cambiar nada.</p>
          <QrCode className={s.qr} text={leagueUrl(l.id)} label={`Código QR de la liga: ${showId(l.id)}`} />
          <p className={`${s.bigCode} num`}>{showId(l.id)}</p>
        </>
      )}
      {owner && (
        <>
          <details className={s.past}>
            <summary>Privacidad</summary>
            <Switch label="Mostrar la liga a quien tenga el ID" checked={!hidden} onChange={(on) => void change({ type: 'hide', on: !on })} />
            <p className={s.help}>Para cambiar o quitar un nombre, tócalo en la tabla y cámbialo también en sus torneos.</p>
            <button className={`${c.secondary} ${s.wide}`} onClick={() => setConfirm('erase')}>Borrar la liga</button>
          </details>
          <details className={s.past}>
            <summary>Código privado de la liga</summary>
            <p className={s.help}>Guárdalo y no lo compartas: con él puedes organizar la liga desde otro teléfono. Si pierdes este teléfono y el código, no se puede recuperar.</p>
            <p className={`${s.orgCode} num`}>{showLeagueCode(l.id, saved.key)}</p>
          </details>
        </>
      )}
      {error && <p className={s.warn} role="alert">{LEAGUE_ERRORS[error]}</p>}
      <button className={c.ghost} onClick={onClose}>Cerrar</button>
      {confirm === 'renew' && (
        <ConfirmSheet title="¿Cambiar el código? El anterior deja de servir, y quienes ya lo usaban tendrán que entrar con el nuevo." confirmLabel="Cambiar" onClose={() => setConfirm(null)}
          onConfirm={() => { setConfirm(null); void change({ type: 'helperKey', key: randomKey(HELPER_LENGTH) }); }} />
      )}
      {confirm === 'erase' && (
        <ConfirmSheet title={`¿Borrar la liga "${l.name}" para siempre? Nadie podrá verla. Sus torneos no se borran.`} confirmLabel="Borrar" onClose={() => setConfirm(null)}
          onConfirm={async () => {
            setConfirm(null);
            const failed = await eraseLeague(l.id);
            if (failed) setError(failed);
            else onErased();
          }} />
      )}
    </Sheet>
  );
}
