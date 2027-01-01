import { useEffect, useRef } from 'react';
import { crossedAlert, playerClockNow } from '../logic/clock';
import { useNow } from '../state/hooks';
import { vibrateOnce } from '../state/platform';
import { playAlert, unlockSound } from '../state/sound';
import { useApp } from '../state/store';
import { Switch } from './Controls';

/** Avisa una vez cuando el reloj que corre baja a 1 minuto y cuando llega a 0, en cualquier pantalla de la partida. */
export function ClockAlerts() {
  const game = useApp((st) => st.game);
  const alerts = useApp((st) => st.alerts);
  const timeOut = useApp((st) => st.timeOut);
  const now = useNow(250);
  const prev = useRef<{ id: string; ms: number } | null>(null);

  useEffect(() => {
    if (!alerts.sound) return;
    window.addEventListener('pointerdown', unlockSound);
    return () => window.removeEventListener('pointerdown', unlockSound);
  }, [alerts.sound]);

  useEffect(() => {
    const p = game?.players.find((x) => x.id === game.runningPlayerId);
    if (!game || !p || game.settings.clockMode === 'none') {
      prev.current = null;
      return;
    }
    const ms = playerClockNow(game, p, now);
    const alert = prev.current?.id === p.id ? crossedAlert(prev.current.ms, ms) : null;
    prev.current = { id: p.id, ms };
    if (ms <= 0 && game.tournament?.timeout === 'now' && !p.outOverride) timeOut(p.id);
    if (!alert) return;
    if (alerts.vibrate) vibrateOnce();
    if (alerts.sound) playAlert(alert);
  }, [game, now, alerts, timeOut]);
  return null;
}

export function AlertSwitches() {
  const alerts = useApp((st) => st.alerts);
  const setAlerts = useApp((st) => st.setAlerts);
  return (
    <div>
      <Switch label="Vibrar" checked={alerts.vibrate} onChange={(vibrate) => setAlerts({ vibrate })} />
      <Switch
        label="Sonido"
        checked={alerts.sound}
        onChange={(sound) => {
          setAlerts({ sound });
          if (sound) playAlert('minute');
        }}
      />
    </div>
  );
}
