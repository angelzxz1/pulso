import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { same } from '../logic/live';
import { toEntry, toFinal } from '../logic/league';
import type { Tournament } from '../logic/tournament';
import s from '../screens/Tournament.module.css';
import { LEAGUE_ERRORS, changeLeague, syncLeagues, useLeagues } from '../state/leagues';
import { Sheet, controls as c } from './Controls';

/** Liga en la que suma un torneo, o el botón para elegirla. */
export function LeagueStatus({ t }: { t: Tournament }) {
  const nav = useNavigate();
  const { links, leagues, link: join, unlink, patchLink } = useLeagues();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const link = links[t.id];
  const mine = Object.entries(leagues).filter(([, l]) => l.role && !l.view.league.endedAt);
  if (!link) {
    if (!mine.length) return null;
    return (
      <>
        <button className={c.secondary} onClick={() => setOpen(true)}>Sumar a una liga</button>
        {open && (
          <Sheet title="Sumar a una liga" onClose={() => setOpen(false)}>
            <p className={s.help}>Al terminar el torneo, su nombre, los de los jugadores y sus puntos se envían a la liga. Avísales a los jugadores; sirve un apodo.</p>
            <ul className={s.list}>
              {mine.map(([id, l]) => (
                <li key={id} className={s.row}><button className={s.pickName} onClick={() => { join(t.id, id); setOpen(false); }}><span className={s.name}>{l.view.league.name}</span></button></li>
              ))}
            </ul>
            <button className={c.ghost} onClick={() => setOpen(false)}>Cancelar</button>
          </Sheet>
        )}
      </>
    );
  }

  const name = leagues[link.league]?.view.league.name ?? 'la liga';
  const data = t.endedAt ? (link.final ? toFinal(t) : toEntry(t)) : null;
  const sent = !!data && same(link.sent, data);
  const refused = data && link.refused && same(link.refused.data, data) ? link.refused.error : null;
  const leave = async () => {
    // Si ya estaba en la tabla, primero se quita de allí.
    const failed = link.sent && !link.final ? await changeLeague(link.league, { type: 'removeEntry', id: t.id }) : null;
    if (failed && failed !== 'notfound') return setError(LEAGUE_ERRORS[failed]);
    setOpen(false);
    unlink(t.id);
  };
  return (
    <div className={s.live}>
      <span className={`${s.help} ${s.grow}`} role="status">
        {refused ? `No se sumó a ${name}. ${LEAGUE_ERRORS[refused]}`
          : !data ? (link.final ? `Mesa final de ${name}. Al terminar se sabrá quién ganó la liga.` : link.sent ? `Está en ${name}. Al terminar de nuevo se actualiza.` : `Se suma a ${name} al terminar.`)
          : sent ? (link.final ? `Final de ${name}: resultado enviado.` : `Sumado a ${name}.`)
          : `Enviando a ${name}… Hace falta internet.`}
      </span>
      {refused && <button className={c.secondary} onClick={() => { patchLink(t.id, { refused: null }); void syncLeagues(); }}>Reintentar</button>}
      <button className={c.secondary} onClick={() => { setError(''); setOpen(true); }}>Liga</button>
      {open && (
        <Sheet title={name} onClose={() => setOpen(false)}>
          <button className={c.primary} onClick={() => nav(`/liga/${link.league}`)}>Ver la liga</button>
          {!(link.final && sent) && <button className={c.secondary} onClick={() => void leave()}>{link.final ? 'Que no sea la mesa final' : 'Quitar este torneo de la liga'}</button>}
          {error && <p className={s.warn} role="alert">{error}</p>}
          <button className={c.ghost} onClick={() => setOpen(false)}>Cerrar</button>
        </Sheet>
      )}
    </div>
  );
}
