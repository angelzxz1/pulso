import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { controls as c } from '../components/Controls';
import { QrCode } from '../components/QrCode';
import { showCode } from '../logic/live';
import type { TableLock } from '../logic/tournamentGame';
import type { Game } from '../logic/types';
import { joinUrl, useLive } from '../state/live';
import { useApp } from '../state/store';
import { useTournaments } from '../state/tournaments';
import s from './Tournament.module.css';

/** La partida de la mesa ya no la lleva este teléfono: se para aquí para que no haya dos a la vez. */
export function TableLocked({ lock, table }: { lock: TableLock; table: NonNullable<Game['tournament']> }) {
  const nav = useNavigate();
  const joined = useTournaments((st) => st.joined[table.id]);
  const send = useLive((st) => st.send);
  const online = useLive((st) => st.status === 'on');
  const pause = useApp((st) => st.pause);
  /** Sin partida, `GameLayout` lleva al torneo. */
  const endGame = useApp((st) => st.endGame);
  useEffect(() => pause(), [pause]);
  // Otro teléfono jugó mientras tanto: se trae lo último antes de seguir.
  useEffect(() => {
    if (lock === 'stale' && online) send({ type: 'load', tableId: table.tableId });
  }, [lock, online, send, table.tableId]);

  const holder = joined.view?.doc.players.find((p) => p.id === joined.view?.phones[table.tableId])?.name;
  const back = () => nav(`/entrar/${table.id}`, { replace: true });
  return (
    <main className={`screen ${s.page} ${s.locked}`}>
      {lock === 'free' && (
        <>
          <h1 className={s.h1}>La mesa {table.table} espera otro teléfono</h1>
          <p className={s.help}>
            La partida quedó guardada y en pausa. Quien la vaya a llevar toca "Usar este teléfono en la mesa". Si aún no entró al torneo, que lea este código:
          </p>
          <QrCode className={s.qr} text={joinUrl(table.id, joined.key)} label={`Código QR para entrar: ${showCode(table.id, joined.key)}`} />
          <p className={`${s.bigCode} num`}>{showCode(table.id, joined.key)}</p>
          <button className={c.primary} disabled={!online} onClick={() => send({ type: 'phone', tableId: table.tableId, on: true })}>Seguir en este teléfono</button>
          <button className={c.ghost} onClick={back}>Ir al torneo</button>
        </>
      )}
      {lock === 'moved' && (
        <>
          <h1 className={s.h1}>La partida sigue en el teléfono de {holder}</h1>
          <p className={s.help}>Lo que se haya cambiado aquí sin conexión no se guardó en la mesa.</p>
          <button className={c.primary} onClick={endGame}>Cerrar la partida en este teléfono</button>
        </>
      )}
      {lock === 'done' && (
        <>
          <h1 className={s.h1}>Esta mesa ya no está en juego</h1>
          <p className={s.help}>El organizador anotó el resultado o cambió la ronda.</p>
          <button className={c.primary} onClick={endGame}>Ir al torneo</button>
        </>
      )}
      {lock === 'seat' && (
        <>
          <h1 className={s.h1}>El organizador liberó tu teléfono</h1>
          <p className={s.help}>La partida sigue guardada. Elige tu nombre otra vez para continuar.</p>
          <button className={c.primary} onClick={back}>Elegir mi nombre</button>
        </>
      )}
      {lock === 'stale' && <p className={s.lead} role="status">{online ? 'Trayendo la partida…' : 'Sin conexión: la partida se traerá al volver.'}</p>}
    </main>
  );
}
