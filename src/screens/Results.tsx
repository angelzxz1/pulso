import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Segmented, controls as c } from '../components/Controls';
import { ChevronLeft } from '../components/Icons';
import { isId } from '../logic/live';
import { showId, type Tournament } from '../logic/tournament';
import { fetchLeague } from '../state/leagues';
import { findResults, type Results as Found } from '../state/live';
import { PlayedTables, Standings } from './Tournament';
import s from './Tournament.module.css';

const MESSAGES: Record<Exclude<Found, Tournament>, string> = {
  notfound: 'No hay ningún torneo ni liga con ese ID.',
  hidden: 'El organizador ocultó los resultados de este torneo.',
  playing: 'Este torneo no ha terminado. Los resultados aparecerán aquí cuando termine.',
  offline: 'No hay conexión con el servidor. Vuelve a intentarlo.',
};
const date = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' });

/** Resultados finales de un torneo por su ID, para cualquiera. */
export function Results() {
  const nav = useNavigate();
  const id = (useParams().id ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
  const [text, setText] = useState(id ? showId(id) : '');
  const [found, setFound] = useState<{ id: string; result: Found } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<'table' | 'rounds'>('table');

  useEffect(() => {
    if (!id) return;
    let alive = true;
    setFound(null);
    setText(showId(id));
    findResults(id).then(async (result) => {
      // El mismo buscador sirve para las ligas.
      const league = result === 'notfound' ? await fetchLeague(id) : 'notfound';
      if (!alive) return;
      if (typeof league === 'object' || league === 'hidden') nav(`/liga/${id}`, { replace: true });
      else setFound({ id, result: league === 'offline' || league === 'busy' ? 'offline' : result });
    });
    return () => {
      alive = false;
    };
  }, [id, attempt, nav]);

  const result = found?.id === id ? found.result : null;
  const t = typeof result === 'object' ? result : null;
  const typed = text.toUpperCase().replace(/[^0-9A-Z]/g, '');
  return (
    <main className={`screen ${s.page}`}>
      <header className={c.header}>
        <button className={c.back} onClick={() => nav('/torneos', { replace: true })}>
          <ChevronLeft /> Torneos
        </button>
      </header>
      <h1 className={s.h1}>{t?.name ?? 'Buscar un torneo o una liga'}</h1>
      {t && <p className={s.help}>{date.format(t.startedAt ?? t.createdAt)} · {t.players.length} jugadores · {t.rounds.length} {t.rounds.length === 1 ? 'ronda' : 'rondas'} · {showId(t.id)}</p>}
      {t ? (
        <>
          <Segmented label="Secciones del torneo" value={tab} onChange={setTab} options={[{ value: 'table', label: 'Tabla' }, { value: 'rounds', label: 'Mesas' }]} />
          {tab === 'table' ? <Standings t={t} /> : t.rounds.map((_, i) => (
            <section key={i} className={s.section}>
              <h2 className={s.h2}>Ronda {i + 1}</h2>
              <PlayedTables t={t} index={i} />
            </section>
          ))}
          <button className={c.ghost} onClick={() => { setText(''); nav('/resultados'); }}>Buscar otro torneo</button>
        </>
      ) : (
        <form
          className={s.form}
          onSubmit={(e) => {
            e.preventDefault();
            if (typed === id) setAttempt(attempt + 1);
            else nav(`/resultados/${typed}`, { replace: true });
          }}
        >
          <label className={c.field}>
            <span className={c.fieldLabel}>ID del torneo o la liga</span>
            <input className={c.input} value={text} onChange={(e) => setText(e.target.value)} placeholder="K7MQ-2XRD" autoCapitalize="characters" autoComplete="off" spellCheck={false} />
          </label>
          <p className={s.help}>Son 8 letras y números. Lo tiene el organizador y se ve arriba en el torneo o la liga.</p>
          {id && <p className={result ? s.warn : s.help} role={result ? 'alert' : 'status'}>{typeof result === 'string' ? MESSAGES[result] : 'Buscando…'}</p>}
          <button className={c.primary} disabled={!isId(typed) || (!!id && !result)}>Buscar</button>
        </form>
      )}
    </main>
  );
}
