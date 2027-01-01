import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ConfirmSheet, controls as c } from '../components/Controls';
import { FinishSheet } from '../components/FinishSheet';
import { ChevronLeft } from '../components/Icons';
import { ResultSheet } from '../components/ResultSheet';
import { currentRound, isDraft, showId, standings, tablePoints, type Tournament } from '../logic/tournament';
import { createTournamentGame } from '../logic/tournamentGame';
import { parseCode, type LiveError } from '../logic/live';
import { useLive } from '../state/live';
import { useApp } from '../state/store';
import { useTournaments, type Joined } from '../state/tournaments';
import { StandingsTable, TableHead, ptsLabel, useNames } from './Tournament';
import s from './Tournament.module.css';

const ERRORS: Record<LiveError, string> = {
  notfound: 'No encontramos ese torneo. Revisa el código con el organizador.',
  key: 'El código no es correcto. Pide al organizador que te muestre el QR otra vez.',
  invalid: 'No se pudo entrar. Actualiza Pulso y vuelve a intentarlo.',
  taken: 'Ese nombre ya tiene otro teléfono.',
};

/** Lo que ve un jugador: su mesa de cada ronda y, al terminarla, la tabla en vivo. */
export function Join() {
  const nav = useNavigate();
  const { id = '' } = useParams();
  const { hash } = useLocation();
  const joined = useTournaments((st) => st.joined[id]);
  const organizes = useTournaments((st) => !!st.links[id]);
  const join = useTournaments((st) => st.join);
  const leave = useTournaments((st) => st.leave);
  const status = useLive((st) => st.status);
  const error = useLive((st) => st.error);
  const send = useLive((st) => st.send);
  const [leaving, setLeaving] = useState(false);

  // La clave viene en el enlace del QR; se guarda y se quita de la dirección.
  const code = hash ? parseCode(id + hash) : null;
  const key = code?.role === 'player' ? code.key : null;
  useEffect(() => {
    if (!hash) return;
    if (key) join(id, key);
    nav(`/entrar/${id}`, { replace: true });
  }, [hash, key, id, join, nav]);

  if (!joined) return hash && key ? null : <Navigate to="/torneos" replace />;
  const { view } = joined;
  const t = view?.doc;
  const me = t?.players.find((p) => p.id === joined.you);
  return (
    <main className={`screen ${s.page}`}>
      <header className={c.header}>
        <button className={c.back} onClick={() => nav(organizes ? `/torneo/${id}` : '/torneos', { replace: true })}>
          <ChevronLeft /> {organizes ? 'Organizar' : 'Torneos'}
        </button>
        <span className={`${s.code} num`} aria-label={`Código del torneo: ${showId(id)}`}>{showId(id)}</span>
      </header>
      <h1 className={s.h1}>{t?.name ?? 'Torneo'}</h1>
      <div className={s.live}>
        <span className={s.dot} data-on={status === 'on' || undefined} aria-hidden="true" />
        <span className={`${s.help} ${s.grow}`} role="status">
          {error ? ERRORS[error] : status === 'on' ? (me ? `Conectado como ${me.name}` : 'Conectado') : t ? 'Sin conexión: se muestra lo último que llegó.' : 'Conectando… Hace falta internet.'}
        </span>
        {!me && <button className={c.secondary} onClick={() => setLeaving(true)}>Salir</button>}
        {me && !Object.values(view!.phones).includes(me.id) && !joined.pending && <button className={c.secondary} disabled={status !== 'on'} onClick={() => send({ type: 'release' })}>No soy yo</button>}
      </div>
      {t && view && (!me ? <WhoAreYou t={t} joined={joined} online={status === 'on'} /> : <MyRound t={t} joined={joined} me={me.id} online={status === 'on'} />)}
      {leaving && (
        <ConfirmSheet
          title="¿Quitar este torneo de tu teléfono?"
          confirmLabel="Quitar"
          onClose={() => setLeaving(false)}
          onConfirm={() => {
            leave(id);
            nav(organizes ? `/torneo/${id}` : '/torneos', { replace: true });
          }}
        />
      )}
    </main>
  );
}

function WhoAreYou({ t, joined, online }: { t: Tournament; joined: Joined; online: boolean }) {
  const send = useLive((st) => st.send);
  const players = [...t.players].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  return (
    <section className={s.section}>
      <h2 className={s.h2}>¿Quién eres?</h2>
      {!players.length && <p className={s.help}>El organizador todavía no agregó jugadores.</p>}
      <ul className={s.list}>
        {players.map((p) => {
          const taken = Object.hasOwn(joined.view!.seats, p.id);
          return (
            <li key={p.id} className={s.row}>
              <button className={s.pickName} disabled={taken || !online} onClick={() => send({ type: 'claim', playerId: p.id })}>
                <span className={s.name}>{p.name}</span>
                {taken && <span className={s.tag}>Ya tiene teléfono</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {players.length > 0 && <p className={s.help}>Si tu nombre ya está ocupado, pide al organizador que libere ese teléfono.</p>}
    </section>
  );
}

function MyRound({ t, joined, me, online }: { t: Tournament; joined: Joined; me: string; online: boolean }) {
  const round = currentRound(t);
  const name = useNames(t);
  const patch = useTournaments((st) => st.patchJoined);
  const player = t.players.find((p) => p.id === me)!;
  const at = round && !isDraft(round) ? round.tables.findIndex((x) => x.playerIds.includes(me)) : -1;
  const table = at >= 0 ? round!.tables[at] : null;
  const playing = !!table && !table.places && !t.endedAt;
  const place = standings(t).find((x) => x.player.id === me);

  return (
    <>
      {joined.lost && (
        <div className={s.card} role="alert">
          <p className={s.warn}>Tu resultado no se envió: el organizador liberó la mesa o cambió la ronda. Díselo para que lo anote.</p>
          <button className={c.secondary} onClick={() => patch(t.id, { lost: false })}>Entendido</button>
        </div>
      )}
      {t.endedAt ? <p className={s.lead}>El torneo terminó. Quedaste en el puesto {place?.place}.</p>
        : player.dropped && !playing ? <p className={s.lead}>Te retiraste del torneo.</p>
        : !round ? <p className={s.lead}>El torneo aún no empieza. Aquí verás tu mesa.</p>
        : isDraft(round) ? <p className={s.lead}>El organizador está preparando las mesas de la ronda {t.rounds.length}.</p>
        : !table ? <p className={s.lead}>No juegas en la ronda {t.rounds.length}.</p>
        : null}

      {table && (
        <section className={s.section} aria-label="Tu mesa">
          {!t.endedAt && <h2 className={s.h2}>Ronda {t.rounds.length} <small>de {t.rules.rounds}</small></h2>}
          <article className={s.card} aria-label={`Mesa ${at + 1}`}>
            <TableHead t={t} n={at + 1} size={table.playerIds.length} />
            <ul className={s.results}>
              {(table.places ? [...table.playerIds].sort((a, b) => table.places![a] - table.places![b]) : table.playerIds).map((p) => (
                <li key={p}>
                  {table.places && <span className={`${s.pos} num`}>{table.places[p]}.º</span>}
                  <span className={s.name}>{name(p)}{p === me ? ' (tú)' : ''}</span>
                  {table.places && <span className="num">{ptsLabel(Math.round(tablePoints(t.rules, table.places)[p] * 100) / 100)}</span>}
                </li>
              ))}
            </ul>
            {playing && <TableActions t={t} joined={joined} me={me} n={at + 1} tableId={table.id} online={online} />}
          </article>
          {table.places && !t.endedAt && <p className={s.help}>Si el resultado está mal, el organizador lo puede corregir.</p>}
        </section>
      )}

      {!playing && t.rounds.some((r) => r.tables.some((x) => x.places)) && (
        <section className={s.section}>
          <h2 className={s.h2}>Tabla general</h2>
          <StandingsTable t={t} me={me} />
        </section>
      )}
    </>
  );
}

/** Abrir la partida en este teléfono, o saber cuál la lleva. */
function TableActions({ t, joined, me, n, tableId, online }: { t: Tournament; joined: Joined; me: string; n: number; tableId: string; online: boolean }) {
  const nav = useNavigate();
  const name = useNames(t);
  const game = useApp((st) => st.game);
  const openGame = useApp((st) => st.openGame);
  const patch = useTournaments((st) => st.patchJoined);
  const send = useLive((st) => st.send);
  const [sheet, setSheet] = useState<'result' | 'replace' | null>(null);
  const holder = joined.view!.phones[tableId];
  const table = currentRound(t)!.tables[n - 1];
  const local = game?.tournament?.tableId === tableId;
  const save = joined.view!.saves[tableId];
  /** La partida sigue desde el respaldo: aquí no está, o la de aquí es vieja. */
  const resume = save === 'other' || (!!save && !local);
  const open = local && !resume;
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (loading && open) nav('/mesa');
  }, [loading, open, nav]);

  if (joined.pending) return <p className={s.help} role="status">Resultado guardado. Se enviará cuando haya conexión; no cierres Pulso.</p>;
  if (holder && holder !== me) {
    return <p className={s.help}>La partida va en el teléfono de {name(holder)}. Si tiene que irse, en su Menú puede pasarla a otro teléfono. Si se apagó, pide al organizador que libere la mesa.</p>;
  }
  if (!holder) {
    return (
      <>
        <p className={s.help}>{save ? 'La partida está guardada y en pausa. Cualquiera de la mesa puede seguirla en su teléfono.' : 'Un solo teléfono lleva la partida de la mesa.'}</p>
        <button className={c.primary} disabled={!online} onClick={() => send({ type: 'phone', tableId, on: true })}>Usar este teléfono en la mesa</button>
      </>
    );
  }
  const start = () => {
    if (resume) {
      setSheet(null);
      setLoading(true);
      send({ type: 'load', tableId });
      return;
    }
    openGame(createTournamentGame(t, table, Date.now()));
    nav('/mesa');
  };
  return (
    <>
      <p className={s.help}>Este teléfono lleva la partida.</p>
      <button className={c.primary} disabled={resume && !online} onClick={() => (open ? nav('/mesa') : game && !local ? setSheet('replace') : start())}>
        {open ? 'Volver a la partida' : resume ? 'Seguir la partida guardada' : 'Abrir la partida'}
      </button>
      {!open && (
        <div className={c.row}>
          <button className={c.secondary} onClick={() => setSheet('result')}>Solo anotar el resultado</button>
          <button className={c.secondary} disabled={!online} onClick={() => send({ type: 'phone', tableId, on: false })}>Que lo lleve otro teléfono</button>
        </div>
      )}
      {sheet === 'result' && (
        <ResultSheet
          title={`Resultado de la mesa ${n}`}
          players={table.playerIds.map((id) => ({ id, name: name(id) }))}
          places={{}}
          saveLabel="Enviar"
          onClose={() => setSheet(null)}
          onSave={(places) => {
            patch(t.id, { pending: { tableId, places } });
            setSheet(null);
          }}
        />
      )}
      {sheet === 'replace' && game && (
        <FinishSheet
          game={game}
          title="Hay otra partida abierta"
          saveLabel="Guardarla y abrir la del torneo"
          closeLabel="Cancelar"
          onSaved={start}
          onClose={() => setSheet(null)}
          discard={{ label: 'Abrir sin guardarla', onClick: start }}
        />
      )}
    </>
  );
}
