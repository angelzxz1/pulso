import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ORG_LENGTH, showCode, type LiveError, type LiveView } from '../logic/live';
import type { Tournament } from '../logic/tournament';
import s from '../screens/Tournament.module.css';
import { joinUrl, liveEnabled, useLive } from '../state/live';
import { useTournaments, type Link } from '../state/tournaments';
import { Sheet, controls as c } from './Controls';
import { QrCode } from './QrCode';

const ERRORS: Record<LiveError, string> = {
  notfound: 'El torneo ya no está en el servidor.',
  key: 'El servidor no aceptó la clave de este torneo.',
  invalid: 'El servidor rechazó los datos del torneo. Actualiza Pulso y vuelve a abrirlo.',
  taken: 'Ya existe otro torneo con este código. Crea el torneo de nuevo.',
};

/** Teléfonos del torneo abierto; null si no está conectado. */
export function useLiveView(id: string): LiveView | null {
  return useLive((st) => (st.id === id ? st.view : null));
}

/** Conectar las mesas de un torneo, o el estado de la conexión y su QR. */
export function Connect({ t }: { t: Tournament }) {
  const link = useTournaments((st) => st.links[t.id]);
  const connect = useTournaments((st) => st.connect);
  const status = useLive((st) => st.status);
  const error = useLive((st) => st.error);
  const view = useLiveView(t.id);
  const [sheet, setSheet] = useState<'ask' | 'code' | null>(null);
  if (!liveEnabled || (!link && t.endedAt)) return null;

  const online = view ? Object.values(view.seats).filter(Boolean).length : 0;
  return (
    <>
      {!link ? (
        <button className={c.secondary} onClick={() => setSheet('ask')}>Conectar las mesas con un código QR</button>
      ) : (
        <div className={s.live}>
          <span className={s.dot} data-on={status === 'on' || undefined} aria-hidden="true" />
          <span className={`${s.help} ${s.grow}`} role="status">
            {error ? ERRORS[error]
              : status === 'on' ? `Conectado · ${online === 1 ? '1 teléfono' : `${online} teléfonos`}`
              : 'Sin conexión: los cambios se enviarán al volver.'}
          </span>
          {link.base && <button className={c.secondary} onClick={() => setSheet('code')}>Código QR</button>}
        </div>
      )}
      {sheet === 'ask' && (
        <Sheet title="Conectar las mesas" onClose={() => setSheet(null)}>
          <p className={s.help}>
            Los jugadores leen un código QR con su teléfono, ven en qué mesa juegan y la mesa envía su resultado. Basta con un teléfono por mesa.
          </p>
          <p className={s.help}>
            El nombre del torneo, los de los jugadores y los resultados se guardan en el servidor de Pulso, y los ve quien tenga el código. Avísales a los jugadores.
          </p>
          <div className={c.row}>
            <button className={c.ghost} onClick={() => setSheet(null)}>Cancelar</button>
            <button className={c.primary} onClick={() => { connect(t.id); setSheet('code'); }}>Conectar</button>
          </div>
        </Sheet>
      )}
      {sheet === 'code' && link && <CodeSheet t={t} link={link} onClose={() => setSheet(null)} />}
    </>
  );
}

function CodeSheet({ t, link, onClose }: { t: Tournament; link: Link; onClose: () => void }) {
  const nav = useNavigate();
  const join = useTournaments((st) => st.join);
  const error = useLive((st) => st.error);
  const code = showCode(t.id, link.joinKey);
  return (
    <Sheet title="Entrar al torneo" onClose={onClose}>
      {!link.base ? (
        <p className={s.help} role="status">{error ? ERRORS[error] : 'Conectando con el servidor… Hace falta internet.'}</p>
      ) : (
        <>
          <p className={s.help}>Lean este código con la cámara del teléfono. También pueden escribirlo en Pulso, en Torneos.</p>
          <QrCode className={s.qr} text={joinUrl(t.id, link.joinKey)} label={`Código QR para entrar: ${code}`} />
          <p className={`${s.bigCode} num`}>{code}</p>
          <button className={c.secondary} onClick={() => { join(t.id, link.joinKey); nav(`/entrar/${t.id}`); }}>Yo también juego</button>
          <details className={s.past}>
            <summary>Código privado del organizador</summary>
            <p className={s.help}>
              Guárdalo y no lo compartas: con él puedes seguir organizando desde otro teléfono. Si pierdes este teléfono y el código, no se puede recuperar.
            </p>
            <p className={`${s.orgCode} num`}>{showCode(t.id, link.orgKey.slice(0, ORG_LENGTH))}</p>
          </details>
        </>
      )}
      <button className={c.ghost} onClick={onClose}>Cerrar</button>
    </Sheet>
  );
}
