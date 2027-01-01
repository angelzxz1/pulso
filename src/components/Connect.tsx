import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ORG_LENGTH, showCode, type LiveError, type LiveView } from '../logic/live';
import { showId, type Tournament } from '../logic/tournament';
import s from '../screens/Tournament.module.css';
import { joinUrl, liveEnabled, resultsUrl, useLive } from '../state/live';
import { useTournaments, type Link } from '../state/tournaments';
import { ConfirmSheet, Sheet, Switch, controls as c } from './Controls';
import { QrCode } from './QrCode';

const ERRORS: Record<LiveError, string> = {
  notfound: 'El torneo ya no está en el servidor.',
  key: 'El servidor no aceptó la clave de este torneo.',
  invalid: 'El servidor rechazó los datos del torneo. Actualiza Pulso y vuelve a abrirlo.',
  taken: 'Ya existe otro torneo con este código. Crea el torneo de nuevo.',
};

/** Teléfonos del torneo abierto; null si no está conectado. */
export function useLiveView(id: string): (LiveView & { hidden?: boolean }) | null {
  return useLive((st) => (st.id === id ? st.view : null));
}

/** Conectar las mesas de un torneo, o el estado de la conexión y su QR. */
export function Connect({ t }: { t: Tournament }) {
  const link = useTournaments((st) => st.links[t.id]);
  const connect = useTournaments((st) => st.connect);
  const unlink = useTournaments((st) => st.unlink);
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
          {error && (error === 'notfound' || !link.base) && <button className={c.secondary} onClick={() => unlink(t.id)}>Desconectar</button>}
          {link.base && error !== 'notfound' && <button className={c.secondary} onClick={() => setSheet('code')}>{t.endedAt ? 'Resultados' : 'Código QR'}</button>}
        </div>
      )}
      {sheet === 'ask' && (
        <Sheet title="Conectar las mesas" onClose={() => setSheet(null)}>
          <p className={s.help}>
            Los jugadores leen un código QR con su teléfono, ven en qué mesa juegan y la mesa envía su resultado. Basta con un teléfono por mesa.
          </p>
          <p className={s.help}>
            El nombre del torneo, los de los jugadores y los resultados se guardan en el servidor de Pulso. Al terminar, cualquiera con el ID puede ver los resultados en pulsotracker.com. Avísales a los jugadores; si alguien no quiere aparecer, usa un apodo.
          </p>
          <p className={s.help}>
            Después puedes ocultar los resultados, cambiar nombres o borrar todo. <a href="https://pulsotracker.com/privacidad" target="_blank" rel="noreferrer">Política de privacidad</a>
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
  const send = useLive((st) => st.send);
  const view = useLiveView(t.id);
  const [erasing, setErasing] = useState(false);
  const code = showCode(t.id, link.joinKey);
  return (
    <Sheet title={t.endedAt ? 'Resultados del torneo' : 'Entrar al torneo'} onClose={onClose}>
      {!link.base ? (
        <p className={s.help} role="status">{error ? ERRORS[error] : 'Conectando con el servidor… Hace falta internet.'}</p>
      ) : (
        <>
          {t.endedAt ? (
            <>
              <p className={s.help}>{view?.hidden ? 'Los resultados están ocultos.' : 'Cualquiera puede verlos con este código o buscando el ID.'}</p>
              {!view?.hidden && <QrCode className={s.qr} text={resultsUrl(t.id)} label={`Código QR de los resultados: ${showId(t.id)}`} />}
              <p className={`${s.bigCode} num`}>{showId(t.id)}</p>
            </>
          ) : (
            <>
              <p className={s.help}>Lean este código con la cámara del teléfono. También pueden escribirlo en Pulso, en Torneos.</p>
              <QrCode className={s.qr} text={joinUrl(t.id, link.joinKey)} label={`Código QR para entrar: ${code}`} />
              <p className={`${s.bigCode} num`}>{code}</p>
            </>
          )}
          {!t.endedAt && <button className={c.secondary} onClick={() => { join(t.id, link.joinKey); nav(`/entrar/${t.id}`); }}>Yo también juego</button>}
          <details className={s.past}>
            <summary>Privacidad</summary>
            <Switch
              label="Mostrar los resultados a quien tenga el ID"
              checked={!view?.hidden}
              onChange={(on) => send({ type: 'hide', on: !on })}
            />
            <p className={s.help}>Ocultarlos no afecta a quienes ya entraron al torneo. Para quitar un nombre, edítalo en Jugadores.</p>
            <button className={`${c.secondary} ${s.wide}`} disabled={!view} onClick={() => setErasing(true)}>Borrar del servidor</button>
          </details>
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
      {erasing && (
        <ConfirmSheet
          title="¿Borrar el torneo del servidor? Se desconectan todos los teléfonos y nadie podrá buscar los resultados. En este teléfono se conserva."
          confirmLabel="Borrar"
          onClose={() => setErasing(false)}
          onConfirm={() => {
            send({ type: 'erase' });
            setErasing(false);
          }}
        />
      )}
    </Sheet>
  );
}
