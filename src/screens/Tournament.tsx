import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { Connect, useLiveView } from '../components/Connect';
import { ConfirmSheet, Segmented, Sheet, Stepper, controls as c } from '../components/Controls';
import { ChevronLeft } from '../components/Icons';
import { ResultSheet } from '../components/ResultSheet';
import { formatDuration } from '../logic/clock';
import {
  MAX_TABLE, MIN_PLAYERS, active, addPlayers, currentRound, dropPlayer, editTables, isDraft, minutesFor, movePlayer, nameTaken,
  prepareRound, renamePlayer, reshuffle, restorePlayer, resultsCsv, roundDone, setResult, showId, standings, standingsCsv,
  startRound, swapPlayers, tablePoints, tableSizes, tablesOk, type Tournament, type TournamentPlayer, type TournamentRules,
} from '../logic/tournament';
import { useNow } from '../state/hooks';
import { useLive } from '../state/live';
import { saveText } from '../state/saveFile';
import { useTournaments } from '../state/tournaments';
import s from './Tournament.module.css';

type Update = (fn: (t: Tournament) => Tournament) => void;
type Tab = 'round' | 'table' | 'players' | 'rules';

const pts = (v: number) => v.toLocaleString('es');
export const ptsLabel = (v: number) => `${pts(v)} ${v === 1 ? 'pt' : 'pts'}`;
const TIMEOUT: Record<TournamentRules['timeout'], string> = {
  turn: 'Sin tiempo, pierde al pasar el turno',
  now: 'Sin tiempo, pierde al instante',
  warn: 'Sin tiempo, solo se avisa',
};

export function TournamentScreen() {
  const nav = useNavigate();
  const { id = '' } = useParams();
  const t = useTournaments((st) => st.tournaments.find((x) => x.id === id));
  const change = useTournaments((st) => st.update);
  const [tab, setTab] = useState<Tab>(t?.endedAt ? 'table' : 'round');
  if (!t) return <Navigate to="/torneos" replace />;
  const update: Update = (fn) => change(t.id, fn);

  return (
    <main className={`screen ${s.page}`}>
      <header className={c.header}>
        <button className={c.back} onClick={() => nav('/torneos', { replace: true })}>
          <ChevronLeft /> Torneos
        </button>
        <span className={`${s.code} num`} aria-label={`Código del torneo: ${showId(t.id)}`}>{showId(t.id)}</span>
      </header>
      <h1 className={s.h1}>{t.name}</h1>
      <Connect t={t} />
      {!t.startedAt ? (
        <Setup t={t} update={update} />
      ) : (
        <>
          <Segmented
            label="Secciones del torneo"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'round', label: 'Rondas' },
              { value: 'table', label: 'Tabla' },
              { value: 'players', label: 'Jugadores' },
              { value: 'rules', label: 'Reglas' },
            ]}
          />
          {tab === 'round' && <Rounds t={t} update={update} onFinish={() => setTab('table')} />}
          {tab === 'table' && <Standings t={t} />}
          {tab === 'players' && <PlayerList t={t} update={update} />}
          {tab === 'rules' && (
            <>
              <p className={s.help}>Cambiar los puntos o los empates vuelve a calcular toda la tabla.</p>
              <Rules t={t} update={update} />
            </>
          )}
        </>
      )}
    </main>
  );
}

/* ---------- Antes de empezar ---------- */

function Setup({ t, update }: { t: Tournament; update: Update }) {
  const n = t.players.length;
  const sizes = tableSizes(n);
  return (
    <>
      <section className={s.section}>
        <h2 className="section-label">Jugadores · {n}</h2>
        <AddPlayers t={t} update={update} />
        <PlayerList t={t} update={update} />
      </section>
      <Rules t={t} update={update} />
      <div className={s.bar}>
        <p className={s.help}>
          {n < MIN_PLAYERS ? 'Agrega al menos 2 jugadores.' : `${describeSizes(sizes)}. Una vez iniciado no se puede agregar a nadie.`}
        </p>
        <button className={c.primary} disabled={n < MIN_PLAYERS} onClick={() => update((x) => prepareRound(x, Date.now()))}>
          Empezar torneo
        </button>
      </div>
    </>
  );
}

/** "1 mesa de 4 y 2 de 3" */
function describeSizes(sizes: number[]): string {
  const parts = [4, 3, 2].map((k) => [sizes.filter((x) => x === k).length, k]).filter(([q]) => q);
  return parts.map(([q, k], i) => (i ? `${q} de ${k}` : `${q} ${q === 1 ? 'mesa' : 'mesas'} de ${k}`)).join(' y ');
}

function AddPlayers({ t, update }: { t: Tournament; update: Update }) {
  const [name, setName] = useState('');
  const taken = nameTaken(t, name);
  const add = (text: string) => {
    update((x) => addPlayers(x, text.split(/[\r\n,;\t]+/)));
    setName('');
  };
  return (
    <form
      className={s.add}
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() && !taken) add(name);
      }}
    >
      <label className={`${c.field} ${s.grow}`}>
        <span className={c.fieldLabel}>{taken ? 'Ese nombre ya está en la lista' : 'Nombre (o pega una lista, uno por línea)'}</span>
        <input
          className={c.input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onPaste={(e) => {
            const text = e.clipboardData.getData('text');
            if (!/[\r\n]/.test(text.trim())) return;
            e.preventDefault();
            add(text);
          }}
          autoComplete="off"
          enterKeyHint="done"
        />
      </label>
      <button className={c.secondary} disabled={!name.trim() || taken}>Agregar</button>
    </form>
  );
}

/* ---------- Jugadores ---------- */

function PlayerList({ t, update }: { t: Tournament; update: Update }) {
  const [editing, setEditing] = useState<TournamentPlayer | null>(null);
  const seats = useLiveView(t.id)?.seats ?? {};
  return (
    <>
      <ul className={s.list}>
        {t.players.map((p, i) => (
          <li key={p.id} className={s.row}>
            <span className={`${s.pos} num`}>{i + 1}</span>
            <span className={`${s.name} ${p.dropped ? s.dropped : ''}`}>{p.name}</span>
            {p.dropped && <span className={s.tag}>Retirado</span>}
            {Object.hasOwn(seats, p.id) && <span className={s.tag}>{seats[p.id] ? 'Conectado' : 'Sin conexión'}</span>}
            <button className={s.textBtn} onClick={() => setEditing(p)} aria-label={`Editar a ${p.name}`}>Editar</button>
          </li>
        ))}
      </ul>
      {editing && <EditPlayer t={t} player={editing} update={update} onClose={() => setEditing(null)} />}
    </>
  );
}

function EditPlayer({ t, player, update, onClose }: { t: Tournament; player: TournamentPlayer; update: Update; onClose: () => void }) {
  const [name, setName] = useState(player.name);
  const taken = nameTaken(t, name, player.id);
  const send = useLive((st) => st.send);
  const linked = useTournaments((st) => !!st.links[t.id]);
  const anonymous = `Jugador ${t.players.findIndex((p) => p.id === player.id) + 1}`;
  const hasPhone = Object.hasOwn(useLiveView(t.id)?.seats ?? {}, player.id);
  const act = (fn: (x: Tournament) => Tournament) => {
    update(fn);
    onClose();
  };
  return (
    <Sheet title={player.name} onClose={onClose}>
      <form
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && !taken) act((x) => renamePlayer(x, player.id, name));
        }}
      >
        <label className={c.field}>
          <span className={c.fieldLabel}>{taken ? 'Ese nombre ya está en la lista' : 'Nombre'}</span>
          <input className={c.input} value={name} maxLength={30} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </label>
        {linked && anonymous !== player.name && !nameTaken(t, anonymous, player.id) && (
          <button type="button" className={c.secondary} onClick={() => act((x) => renamePlayer(x, player.id, anonymous))}>
            Cambiar su nombre por "{anonymous}"
          </button>
        )}
        {t.endedAt ? null : player.dropped ? (
          <button type="button" className={c.secondary} onClick={() => act((x) => restorePlayer(x, player.id))}>
            Anular el retiro
          </button>
        ) : (
          <button type="button" className={c.secondary} onClick={() => act((x) => dropPlayer(x, player.id))}>
            {t.startedAt ? 'Retirar del torneo' : 'Quitar de la lista'}
          </button>
        )}
        {hasPhone && (
          <button type="button" className={c.secondary} onClick={() => { send({ type: 'freePlayer', playerId: player.id }); onClose(); }}>
            Liberar su teléfono
          </button>
        )}
        {t.startedAt && !t.endedAt && !player.dropped && <p className={s.help}>Conserva sus puntos y no entra en las próximas mesas.</p>}
        <div className={c.row}>
          <button type="button" className={c.ghost} onClick={onClose}>Cancelar</button>
          <button type="submit" className={c.primary} disabled={!name.trim() || taken}>Guardar</button>
        </div>
      </form>
    </Sheet>
  );
}

/* ---------- Reglas ---------- */

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function Rules({ t, update }: { t: Tournament; update: Update }) {
  const r = t.rules;
  const set = (fn: (r: TournamentRules) => Partial<TournamentRules>) => update((x) => ({ ...x, rules: { ...x.rules, ...fn(x.rules) } }));
  if (t.endedAt) return <p className={s.help}>El torneo terminó. Reábrelo en Rondas para cambiar las reglas.</p>;
  const minRounds = Math.max(1, t.rounds.length);
  return (
    <>
      <section className={s.section}>
        <h2 className="section-label">Rondas</h2>
        <div className={s.grid}>
          <Stepper label="Rondas" display={String(r.rounds)} holdStep={1} canDec={r.rounds > minRounds}
            onStep={(d) => set((x) => ({ rounds: clamp(x.rounds + d, minRounds, 20) }))} />
          <Stepper label="Límite de la ronda" display={r.roundMinutes ? `${r.roundMinutes} min` : 'No'} canDec={r.roundMinutes > 0}
            onStep={(d) => set((x) => ({ roundMinutes: clamp(x.roundMinutes + d * 5, 0, 600) }))} />
        </div>
      </section>

      <section className={s.section}>
        <h2 className="section-label">Puntos por puesto</h2>
        <div className={s.grid}>
          {r.points.map((p, i) => (
            <Stepper key={i} label={`${i + 1}.º puesto`} display={ptsLabel(p)} canDec={p > 0}
              onStep={(d) => set((x) => ({ points: x.points.map((v, j) => (j === i ? clamp(v + d, 0, 99) : v)) }))} />
          ))}
        </div>
        <p className={s.help}>En una mesa de 3, el último recibe lo del 3.º puesto.</p>
        <Choice
          label="Si varios quedan empatados en la mesa"
          value={r.ties}
          onChange={(ties) => set(() => ({ ties }))}
          options={[
            { value: 'best', label: 'Todos reciben los puntos del mejor puesto' },
            { value: 'split', label: 'Se reparten los puntos de sus puestos' },
          ]}
        />
        <Choice
          label="Si hay igualdad en la tabla general"
          value={r.tiebreak}
          onChange={(tiebreak) => set(() => ({ tiebreak }))}
          options={[
            { value: 'shared', label: 'Comparten el puesto' },
            { value: 'wins', label: 'Va primero quien ganó más mesas' },
            { value: 'opponents', label: 'Va primero quien tuvo rivales con más puntos' },
          ]}
        />
      </section>

      <section className={s.section}>
        <h2 className="section-label">Tiempo por jugador</h2>
        <div className={s.grid}>
          {([4, 3, 2] as const).map((k) => (
            <Stepper key={k} label={`Mesa de ${k}`} display={`${r.minutes[k]} min`} canDec={r.minutes[k] > 1}
              onStep={(d) => set((x) => ({ minutes: { ...x.minutes, [k]: clamp(x.minutes[k] + d, 1, 180) } }))} />
          ))}
        </div>
        <Choice
          label="Cuando a alguien se le acaba el tiempo"
          value={r.timeout}
          onChange={(timeout) => set(() => ({ timeout }))}
          options={[
            { value: 'turn', label: 'Pierde al pasar el turno' },
            { value: 'now', label: 'Pierde al instante' },
            { value: 'warn', label: 'Solo se avisa y la mesa decide' },
          ]}
        />
        <p className={s.help}>Las mesas conectadas aplican estas reglas en su reloj. En las demás, el tiempo es informativo.</p>
      </section>
    </>
  );
}

function Choice<T extends string>(props: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className={s.choice} role="radiogroup" aria-label={props.label}>
      <p className={s.choiceLabel}>{props.label}</p>
      {props.options.map((o) => (
        <button key={o.value} role="radio" aria-checked={o.value === props.value} className={s.option} onClick={() => props.onChange(o.value)}>
          <span className={s.radio} aria-hidden="true" />
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Rondas ---------- */

function Rounds({ t, update, onFinish }: { t: Tournament; update: Update; onFinish: () => void }) {
  const [finishing, setFinishing] = useState(false);
  const round = currentRound(t);
  if (!round) return null;
  const index = t.rounds.length - 1;
  const draft = isDraft(round);
  const done = roundDone(round);
  const missing = round.tables.filter((x) => !x.places).length;
  const enough = active(t).length >= MIN_PLAYERS;
  const lastRound = t.rounds.length >= t.rules.rounds;
  const next = (
    <button className={lastRound ? c.ghost : c.primary} disabled={!enough} onClick={() => update((x) => prepareRound(x, Date.now()))}>
      {lastRound ? 'Jugar una ronda más' : `Preparar la ronda ${t.rounds.length + 1}`}
    </button>
  );
  const finish = <button className={lastRound ? c.primary : c.ghost} onClick={() => setFinishing(true)}>Terminar torneo</button>;

  return (
    <>
      <section className={s.section} aria-label={`Ronda ${index + 1}`}>
        <div className={s.roundHead}>
          <h2 className={s.h2}>Ronda {index + 1} <small>de {t.rules.rounds}</small></h2>
          {round.startedAt != null && !done && <RoundTime startedAt={round.startedAt} limit={t.rules.roundMinutes} />}
        </div>
        {draft ? (
          <DraftTables t={t} update={update} />
        ) : (
          <>
            <p className={s.help}>{done ? 'Todas las mesas tienen resultado.' : `${missing === 1 ? 'Falta 1 mesa' : `Faltan ${missing} mesas`} por terminar. ${TIMEOUT[t.rules.timeout]}.`}</p>
            <PlayedTables t={t} index={index} update={update} />
            {missing === round.tables.length && !t.endedAt && (
              <button className={c.secondary} onClick={() => update(editTables)}>Cambiar las mesas</button>
            )}
          </>
        )}
      </section>

      {t.endedAt ? (
        <button className={c.secondary} onClick={() => update((x) => ({ ...x, endedAt: null }))}>Reabrir el torneo</button>
      ) : done ? (
        <div className={s.stack}>
          {!enough && <p className={s.help}>Quedan menos de 2 jugadores: no se puede armar otra ronda.</p>}
          {lastRound ? <>{finish}{next}</> : <>{next}{finish}</>}
        </div>
      ) : null}

      {t.rounds.slice(0, -1).map((_, i) => i).reverse().map((i) => (
        <details key={i} className={s.past}>
          <summary>Ronda {i + 1}</summary>
          <PlayedTables t={t} index={i} update={update} />
        </details>
      ))}

      {finishing && (
        <ConfirmSheet
          title="¿Terminar el torneo?"
          confirmLabel="Terminar"
          onClose={() => setFinishing(false)}
          onConfirm={() => {
            update((x) => ({ ...x, endedAt: Date.now() }));
            onFinish();
          }}
        />
      )}
    </>
  );
}

function RoundTime({ startedAt, limit }: { startedAt: number; limit: number }) {
  const now = useNow(1000);
  const gone = Math.max(0, now - startedAt);
  const left = limit * 60_000 - gone;
  return (
    <p className={`${s.time} ${limit && left <= 0 ? s.late : ''}`}>
      {!limit ? 'Lleva ' : left > 0 ? 'Quedan ' : 'Se pasó '}
      <span className="num">{formatDuration(limit ? Math.abs(left) : gone)}</span>
    </p>
  );
}

export function useNames(t: Tournament) {
  const byId = new Map(t.players.map((p) => [p.id, p.name]));
  return (id: string) => byId.get(id) ?? '—';
}

/** Mesas propuestas: se toca a un jugador para moverlo, intercambiarlo o retirarlo. */
function DraftTables({ t, update }: { t: Tournament; update: Update }) {
  const [moving, setMoving] = useState<string | null>(null);
  const name = useNames(t);
  const round = currentRound(t)!;
  const score = new Map(standings(t).map((x) => [x.player.id, x.points]));
  return (
    <>
      <p className={s.help}>
        {t.rounds.length === 1 ? 'Mesas al azar.' : 'Mesas por puntaje.'} Toca a un jugador para cambiarlo de mesa o retirarlo.
      </p>
      {round.tables.map((x, i) => (
        <article key={x.id} className={s.card} aria-label={`Mesa ${i + 1}`}>
          <TableHead t={t} n={i + 1} size={x.playerIds.length} />
          <div className={s.seats}>
            {x.playerIds.map((p) => (
              <button key={p} className={s.seat} onClick={() => setMoving(p)} aria-label={`Cambiar a ${name(p)}`}>
                <span className={s.name}>{name(p)}</span>
                {t.rounds.length > 1 && <span className={`${s.small} num`}>{ptsLabel(score.get(p) ?? 0)}</span>}
              </button>
            ))}
          </div>
          {(x.playerIds.length < 2 || x.playerIds.length > MAX_TABLE) && (
            <p className={s.warn}>{x.playerIds.length < 2 ? 'Falta al menos un jugador en esta mesa.' : `Hay demasiados jugadores: el máximo es ${MAX_TABLE}.`}</p>
          )}
        </article>
      ))}
      <button className={c.secondary} onClick={() => update((x) => reshuffle(x))}>Volver a repartir las mesas</button>
      <div className={s.bar}>
        <button className={c.primary} disabled={!tablesOk(round)} onClick={() => update((x) => startRound(x, Date.now()))}>
          Empezar la ronda {t.rounds.length}
        </button>
      </div>
      {moving && <MoveSheet t={t} playerId={moving} update={update} onClose={() => setMoving(null)} />}
    </>
  );
}

function MoveSheet({ t, playerId, update, onClose }: { t: Tournament; playerId: string; update: Update; onClose: () => void }) {
  const name = useNames(t);
  const { tables } = currentRound(t)!;
  const mine = tables.find((x) => x.playerIds.includes(playerId));
  const act = (fn: (x: Tournament) => Tournament) => {
    update(fn);
    onClose();
  };
  return (
    <Sheet title={name(playerId)} onClose={onClose}>
      {tables.map((x, i) => x !== mine && (
        <section key={x.id} className={s.target}>
          <button className={s.moveTo} onClick={() => act((y) => movePlayer(y, playerId, x.id))}>Mover a la mesa {i + 1}</button>
          <div className={s.swaps} role="group" aria-label={`Intercambiar con alguien de la mesa ${i + 1}`}>
            <span className={s.small}>o cambiar por</span>
            {x.playerIds.map((p) => (
              <button key={p} className={s.swap} onClick={() => act((y) => swapPlayers(y, playerId, p))} aria-label={`Cambiar por ${name(p)}`}>{name(p)}</button>
            ))}
          </div>
        </section>
      ))}
      <div className={c.row}>
        <button className={c.secondary} onClick={() => act((y) => movePlayer(y, playerId, null))}>Mesa nueva</button>
        <button className={c.secondary} onClick={() => act((y) => dropPlayer(y, playerId))}>Retirar del torneo</button>
      </div>
      <button className={c.ghost} onClick={onClose}>Cancelar</button>
    </Sheet>
  );
}

export function TableHead({ t, n, size }: { t: Tournament; n: number; size: number }) {
  return (
    <div className={s.cardHead}>
      <h3 className={s.h3}>Mesa {n}</h3>
      <span className={s.small}>{size} jugadores · {minutesFor(t.rules, size)} min cada uno</span>
    </div>
  );
}

/** Sin `update`, solo se ven. */
export function PlayedTables({ t, index, update }: { t: Tournament; index: number; update?: Update }) {
  const [editing, setEditing] = useState<string | null>(null);
  const name = useNames(t);
  const view = useLiveView(t.id);
  const send = useLive((st) => st.send);
  const { tables } = t.rounds[index];
  const at = tables.findIndex((x) => x.id === editing);
  const save = (places: Record<string, number> | null) => {
    update?.((y) => setResult(y, index, tables[at].id, places));
    setEditing(null);
  };
  return (
    <div className={s.stack}>
      {tables.map((x, i) => {
        const { places } = x;
        const points = places && tablePoints(t.rules, places);
        const order = places ? [...x.playerIds].sort((a, b) => places[a] - places[b]) : x.playerIds;
        return (
          <article key={x.id} className={s.card} aria-label={`Ronda ${index + 1}, mesa ${i + 1}`}>
            <TableHead t={t} n={i + 1} size={x.playerIds.length} />
            <ul className={s.results}>
              {order.map((p) => (
                <li key={p}>
                  {places && <span className={`${s.pos} num`}>{places[p]}.º</span>}
                  <span className={s.name}>{name(p)}</span>
                  {points && <span className="num">{ptsLabel(Math.round(points[p] * 100) / 100)}</span>}
                </li>
              ))}
            </ul>
            {view?.phones[x.id] && !places && (
              <div className={s.phone}>
                <span className={`${s.help} ${s.grow}`}>
                  Teléfono de {name(view.phones[x.id])} · {view.seats[view.phones[x.id]] ? 'conectado' : 'sin conexión'}
                </span>
                <button className={c.secondary} onClick={() => send({ type: 'freeTable', tableId: x.id })} aria-label={`Liberar la mesa ${i + 1}`}>Liberar</button>
              </div>
            )}
            {update && !t.endedAt && (
              <button className={places ? c.secondary : s.result} onClick={() => setEditing(x.id)} aria-label={`${places ? 'Corregir' : 'Anotar'} el resultado de la mesa ${i + 1}`}>
                {places ? 'Corregir' : 'Anotar resultado'}
              </button>
            )}
          </article>
        );
      })}
      {at >= 0 && (
        <ResultSheet
          title={`Resultado de la mesa ${at + 1}`}
          players={tables[at].playerIds.map((p) => ({ id: p, name: name(p) }))}
          places={tables[at].places ?? {}}
          extra={tables[at].places ? { label: 'Borrar el resultado', onClick: () => save(null) } : undefined}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}
    </div>
  );
}

/* ---------- Tabla ---------- */

/** Tabla general y exportar. */
export function Standings({ t }: { t: Tournament }) {
  const [error, setError] = useState(false);
  const round = currentRound(t);
  const missing = round && !isDraft(round) ? round.tables.filter((x) => !x.places).length : 0;
  const file = (kind: string) => `${t.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'torneo'}-${showId(t.id)}-${kind}.csv`;
  const save = (kind: string, text: string) => {
    setError(false);
    saveText(file(kind), text).catch((e) => {
      console.warn('Exportar:', e);
      setError(true);
    });
  };
  return (
    <>
      <p className={s.help}>
        {t.endedAt ? 'Resultado final.' : missing ? `Tabla provisional: ${missing === 1 ? 'falta 1 mesa' : `faltan ${missing} mesas`} de la ronda ${t.rounds.length}.` : 'Con todas las mesas jugadas hasta ahora.'}
      </p>
      <StandingsTable t={t} />
      <section className={s.section}>
        <h2 className="section-label">Exportar a Excel (.csv)</h2>
        <div className={c.row}>
          <button className={c.secondary} onClick={() => save('tabla', standingsCsv(t))}>Tabla general</button>
          <button className={c.secondary} onClick={() => save('resultados', resultsCsv(t))}>Mesa por mesa</button>
        </div>
        {error && <p className={s.warn} role="alert">No se pudo guardar el archivo.</p>}
      </section>
    </>
  );
}

/** `me`: jugador que se resalta. */
export function StandingsTable({ t, me }: { t: Tournament; me?: string }) {
  const rows = standings(t);
  return (
    <table className={s.standings}>
      <thead>
        <tr>
          <th scope="col">#</th>
          <th scope="col">Jugador</th>
          {t.rules.tiebreak === 'wins' && <th scope="col">Ganadas</th>}
          {t.rules.tiebreak === 'opponents' && <th scope="col">Rivales</th>}
          <th scope="col">Puntos</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.player.id} data-me={r.player.id === me || undefined} data-first={r.place === 1 && r.played > 0 ? true : undefined}>
            <td className="num">{r.place}</td>
            <th scope="row">
              <span className={r.player.dropped ? s.dropped : undefined}>{r.player.name}</span>
              {r.player.dropped && <span className={s.tag}> Retirado</span>}
            </th>
            {t.rules.tiebreak === 'wins' && <td className="num">{r.wins}</td>}
            {t.rules.tiebreak === 'opponents' && <td className="num">{pts(r.opponents)}</td>}
            <td className="num">{pts(r.points)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
