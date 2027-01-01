import { App as CapApp } from '@capacitor/app';
import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Join } from '../screens/Join';
import { Menu } from '../screens/Menu';
import { NewGame } from '../screens/NewGame';
import { PlayerPanel } from '../screens/PlayerPanel';
import { Records } from '../screens/Records';
import { Results } from '../screens/Results';
import { Table } from '../screens/Table';
import { TableLocked } from '../screens/TableLocked';
import { TournamentScreen } from '../screens/Tournament';
import { Tournaments } from '../screens/Tournaments';
import { ClockAlerts } from '../components/ClockAlerts';
import { tableLock } from '../logic/tournamentGame';
import { useKeepAwake } from '../state/hooks';
import { runBackHandler } from '../state/back';
import { liveEnabled, openLive, useLive } from '../state/live';
import { isNative, lockOrientation } from '../state/platform';
import { useApp } from '../state/store';
import { useTournaments } from '../state/tournaments';

/** Mesa, panel y menú: la partida está en curso y la pantalla no se apaga. */
function GameLayout() {
  useKeepAwake();
  const hasGame = useApp((s) => !!s.game);
  const table = useApp((s) => s.game?.tournament);
  const lock = useTournaments((s) => {
    const j = table && s.joined[table.id];
    return j ? tableLock(j.view, j.you, table.tableId) : null;
  });
  // Al cerrarse la partida de una mesa de torneo se vuelve al torneo.
  const last = useRef(table?.id);
  if (hasGame) last.current = table?.id;
  if (!hasGame) return <Navigate to={last.current ? `/entrar/${last.current}` : '/nueva'} replace />;
  if (table && lock) return <TableLocked lock={lock} table={table} />;
  return (
    <>
      <ClockAlerts />
      <Outlet />
    </>
  );
}

function Home() {
  const hasGame = useApp((s) => !!s.game);
  return <Navigate to={hasGame ? '/mesa' : '/nueva'} replace />;
}

/**
 * Botón atrás de Android: cierra la hoja abierta; si no hay, vuelve a la mesa desde el panel,
 * el menú o Nueva partida; en la mesa (o sin partida) minimiza la app en vez de cerrarla.
 */
function HardwareBack() {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const hasGame = useApp((s) => !!s.game);
  const where = useRef({ pathname, hasGame });
  where.current = { pathname, hasGame };

  useEffect(() => {
    if (!isNative) return;
    const sub = CapApp.addListener('backButton', () => {
      if (runBackHandler()) return;
      const { pathname, hasGame } = where.current;
      if (/^\/(torneo\/|entrar\/|resultados)/.test(pathname)) nav('/torneos', { replace: true });
      else if (hasGame && pathname !== '/mesa') nav('/mesa', { replace: true });
      else if (pathname === '/partidas' || pathname === '/torneos') nav('/nueva', { replace: true });
      else CapApp.minimizeApp().catch(() => {});
    });
    return () => {
      sub.then((h) => h.remove());
    };
  }, [nav]);
  return null;
}

/**
 * Una conexión a la vez: el torneo que se organiza en pantalla, o aquel donde juega este
 * teléfono (también durante la partida, o si queda un resultado por enviar).
 */
function LiveConnector() {
  const { pathname } = useLocation();
  const playing = useApp((s) => s.game?.tournament?.id);
  const target = useTournaments((s) => {
    const [, page, id] = pathname.split('/');
    if (page === 'torneo' && s.links[id]) return `org/${id}`;
    if (page === 'entrar' && s.joined[id]) return `player/${id}`;
    if (playing && s.joined[playing]) return `player/${playing}`;
    const waiting = Object.keys(s.joined).find((x) => s.joined[x].pending);
    return waiting ? `player/${waiting}` : null;
  });
  // Otra clave (se leyó un QR nuevo) es otra conexión.
  const key = useTournaments((s) => (target?.startsWith('player/') ? s.joined[target.slice(7)]?.key : null));
  useEffect(() => {
    if (!target || !liveEnabled) return;
    const [role, id] = target.split('/');
    return openLive(id, role as 'org' | 'player');
  }, [target, key]);

  // El resultado que se guardó con la conexión abierta se envía enseguida.
  const pending = useTournaments((s) => (target?.startsWith('player/') ? s.joined[target.slice(7)]?.pending : null));
  const send = useLive((s) => s.send);
  useEffect(() => {
    if (pending) send({ type: 'result', ...pending });
  }, [pending, send]);
  return null;
}

/** Cada pantalla se abre desde arriba, aunque la anterior estuviera desplazada. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function App() {
  const ready = () => useApp.persist.hasHydrated() && useTournaments.persist.hasHydrated();
  const [hydrated, setHydrated] = useState(ready);
  useEffect(() => {
    lockOrientation();
    const check = () => setHydrated(ready());
    const unsubs = [useApp.persist.onFinishHydration(check), useTournaments.persist.onFinishHydration(check)];
    check();
    return () => unsubs.forEach((off) => off());
  }, []);

  if (!hydrated) return null;

  return (
    <BrowserRouter>
      <HardwareBack />
      <ScrollToTop />
      <LiveConnector />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/nueva" element={<NewGame />} />
        <Route path="/partidas" element={<Records />} />
        <Route path="/torneos" element={<Tournaments />} />
        <Route path="/torneo/:id" element={<TournamentScreen />} />
        {liveEnabled && <Route path="/resultados/:id?" element={<Results />} />}
        <Route path="/entrar/:id" element={<Join />} />
        <Route element={<GameLayout />}>
          <Route path="/mesa" element={<Table />} />
          <Route path="/jugador/:id" element={<PlayerPanel />} />
          <Route path="/menu" element={<Menu />} />
        </Route>
        <Route path="*" element={<Home />} />
      </Routes>
    </BrowserRouter>
  );
}
