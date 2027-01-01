import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmSheet, controls as c } from '../components/Controls';
import { ChevronLeft } from '../components/Icons';
import { formatDuration } from '../logic/clock';
import { useApp } from '../state/store';
import s from './Records.module.css';

const date = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Partidas terminadas, guardadas solo en este dispositivo. */
export function Records() {
  const nav = useNavigate();
  const finished = useApp((st) => st.finished);
  const remove = useApp((st) => st.deleteFinished);
  const hasGame = useApp((st) => !!st.game);
  const [deleting, setDeleting] = useState<string | null>(null);

  return (
    <main className={`screen ${s.page}`}>
      <header className={c.header}>
        <button className={c.back} onClick={() => nav('/', { replace: true })}>
          <ChevronLeft /> {hasGame ? 'Mesa' : 'Nueva partida'}
        </button>
      </header>
      <h1 className={s.h1}>Partidas guardadas</h1>
      {finished.length === 0 && (
        <p className={s.empty}>Todavía no hay ninguna. Al terminar una partida, elige quién ganó y quedará aquí.</p>
      )}
      {finished.map((f) => {
        const winner = f.players.find((p) => p.id === f.winnerId);
        const when = date.format(f.endedAt);
        return (
          <article key={f.id} className={s.card} aria-label={`Partida del ${when}`}>
            <div className={s.top}>
              <div>
                <h2 className={s.winner}>{winner ? `Ganó ${winner.name}` : 'Sin ganador'}</h2>
                <p className={s.meta}>{when}</p>
                <p className={s.meta}>
                  Duró {formatDuration(f.durationMs)} · {f.rounds} {f.rounds === 1 ? 'ronda' : 'rondas'} · {f.startingLife} de vida
                </p>
              </div>
              <button className={c.secondary} onClick={() => setDeleting(f.id)} aria-label={`Borrar la partida del ${when}`}>Borrar</button>
            </div>
            <table className={s.table}>
              <thead>
                <tr>
                  <th scope="col">Jugador</th>
                  <th scope="col">Vida</th>
                  {f.clockMode !== 'none' && <th scope="col">Tiempo usado</th>}
                </tr>
              </thead>
              <tbody>
                {f.players.map((p) => (
                  <tr key={p.id} data-winner={p.id === f.winnerId || undefined}>
                    <th scope="row">
                      <span className={s.player}><span className={s.dot} style={{ background: p.color }} /><span className={s.name}>{p.name}</span></span>
                    </th>
                    <td className="num">{p.life}</td>
                    {f.clockMode !== 'none' && <td className="num">{formatDuration(p.usedMs)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        );
      })}
      {deleting && (
        <ConfirmSheet
          title="¿Borrar esta partida guardada?"
          confirmLabel="Borrar"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            remove(deleting);
            setDeleting(null);
          }}
        />
      )}
    </main>
  );
}
