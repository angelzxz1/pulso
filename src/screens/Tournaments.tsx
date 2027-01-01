import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmSheet, Sheet, controls as c } from '../components/Controls';
import { ChevronLeft, ChevronRight } from '../components/Icons';
import { showId, standings, type Tournament } from '../logic/tournament';
import { parseCode } from '../logic/live';
import { liveEnabled, recoverTournament } from '../state/live';
import { useApp } from '../state/store';
import { useTournaments } from '../state/tournaments';
import s from './Tournament.module.css';

const date = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', year: 'numeric' });

function summary(t: Tournament): string {
  if (!t.startedAt) return 'Sin empezar';
  if (!t.endedAt) return `Ronda ${t.rounds.length} de ${t.rules.rounds}`;
  const first = standings(t).filter((x) => x.place === 1).map((x) => x.player.name);
  return `${first.length > 1 ? 'Ganaron' : 'Ganó'} ${first.join(', ')}`;
}

export function Tournaments() {
  const nav = useNavigate();
  const hasGame = useApp((st) => !!st.game);
  const { tournaments, links, joined, create, remove } = useTournaments();
  const [entering, setEntering] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<Tournament | null>(null);

  return (
    <main className={`screen ${s.page}`}>
      <header className={c.header}>
        <button className={c.back} onClick={() => nav('/', { replace: true })}>
          <ChevronLeft /> {hasGame ? 'Mesa' : 'Nueva partida'}
        </button>
      </header>
      <h1 className={s.h1}>Torneos</h1>
      {tournaments.length === 0 && (
        <p className={s.help}>Organiza un torneo de Commander: agrega a los jugadores, define los puntos y la app arma las mesas de cada ronda y lleva la tabla.</p>
      )}
      <ul className={s.list}>
        {tournaments.map((t) => (
          <li key={t.id} className={s.item}>
            <button className={s.open} onClick={() => nav(`/torneo/${t.id}`)}>
              <span className={s.grow}>
                <span className={s.itemName}>{t.name}</span>
                <span className={s.help}>{summary(t)} · {t.players.length} jugadores</span>
                <span className={s.help}>{date.format(t.createdAt)} · {showId(t.id)}</span>
              </span>
              <ChevronRight />
            </button>
            <button className={s.textBtn} onClick={() => setDeleting(t)} aria-label={`Borrar el torneo ${t.name}`}>Borrar</button>
          </li>
        ))}
      </ul>
      {Object.keys(joined).length > 0 && (
        <section className={s.section}>
          <h2 className="section-label">Donde juegas</h2>
          <ul className={s.list}>
            {Object.entries(joined).map(([id, j]) => (
              <li key={id} className={s.item}>
                <button className={s.open} onClick={() => nav(`/entrar/${id}`)}>
                  <span className={s.grow}>
                    <span className={s.itemName}>{j.view?.doc.name ?? 'Torneo'}</span>
                    <span className={s.help}>{showId(id)}</span>
                  </span>
                  <ChevronRight />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <button className={c.primary} onClick={() => setCreating(true)}>Crear torneo</button>
      {liveEnabled && <button className={c.ghost} onClick={() => setEntering(true)}>Entrar con un código</button>}
      {liveEnabled && <button className={c.ghost} onClick={() => nav('/resultados')}>Buscar resultados por ID</button>}
      {entering && <EnterSheet onClose={() => setEntering(false)} />}

      {creating && (
        <Sheet title="Crear torneo" onClose={() => setCreating(false)}>
          <form
            className={s.form}
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) nav(`/torneo/${create(name.trim())}`);
            }}
          >
            <label className={c.field}>
              <span className={c.fieldLabel}>Nombre del torneo</span>
              <input className={c.input} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoComplete="off" required />
            </label>
            <div className={c.row}>
              <button type="button" className={c.ghost} onClick={() => setCreating(false)}>Cancelar</button>
              <button type="submit" className={c.primary} disabled={!name.trim()}>Crear</button>
            </div>
          </form>
        </Sheet>
      )}
      {deleting && (
        <ConfirmSheet
          title={`¿Borrar el torneo "${deleting.name}" con sus resultados?${links[deleting.id] ? ' En el servidor seguirá: para borrarlo también allí, ábrelo y usa Privacidad.' : ''}`}
          confirmLabel="Borrar"
          onClose={() => setDeleting(null)}
          onConfirm={() => {
            remove(deleting.id);
            setDeleting(null);
          }}
        />
      )}
    </main>
  );
}

/** Código del QR escrito a mano, o el código privado para organizar desde este teléfono. */
function EnterSheet({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const join = useTournaments((st) => st.join);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    const code = parseCode(text);
    if (!code) return setError('El código no es correcto. Tiene 14 letras y números, o 24 si es el del organizador.');
    if (code.role === 'player') {
      join(code.id, code.key);
      return nav(`/entrar/${code.id}`);
    }
    setBusy(true);
    setError('');
    try {
      await recoverTournament(code.id, code.key);
      nav(`/torneo/${code.id}`);
    } catch (e) {
      const why = (e as Error).message;
      setError(why === 'offline' ? 'No hay conexión con el servidor.' : 'No hay ningún torneo con ese código.');
      setBusy(false);
    }
  };
  return (
    <Sheet title="Entrar con un código" onClose={onClose}>
      <form className={s.form} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <label className={c.field}>
          <span className={c.fieldLabel}>Código del torneo</span>
          <input className={c.input} value={text} onChange={(e) => setText(e.target.value)} placeholder="K7MQ-2XRD-ABC-234" autoCapitalize="characters" autoComplete="off" spellCheck={false} required />
        </label>
        <p className={s.help}>Está debajo del QR del organizador. Con el código privado puedes organizar desde este teléfono.</p>
        {error && <p className={s.warn} role="alert">{error}</p>}
        <div className={c.row}>
          <button type="button" className={c.ghost} onClick={onClose}>Cancelar</button>
          <button type="submit" className={c.primary} disabled={!text.trim() || busy}>{busy ? 'Conectando…' : 'Entrar'}</button>
        </div>
      </form>
    </Sheet>
  );
}
