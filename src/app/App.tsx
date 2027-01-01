import { App as CapApp } from '@capacitor/app';
import { useEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { Menu } from '../screens/Menu';
import { NewGame } from '../screens/NewGame';
import { PlayerPanel } from '../screens/PlayerPanel';
import { Records } from '../screens/Records';
import { Table } from '../screens/Table';
import { TournamentScreen } from '../screens/Tournament';
import { Tournaments } from '../screens/Tournaments';
import { ClockAlerts } from '../components/ClockAlerts';
import { useKeepAwake } from '../state/hooks';
import { runBackHandler } from '../state/back';
import { isNative, lockOrientation } from '../state/platform';
import { useApp } from '../state/store';
import { useTournaments } from '../state/tournaments';

/** Mesa, panel y menú: la partida está en curso y la pantalla no se apaga. */
function GameLayout() {
  useKeepAwake();
  const hasGame = useApp((s) => !!s.game);
  if (!hasGame) return <Navigate to="/nueva" replace />;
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
      if (pathname.startsWith('/torneo/')) nav('/torneos', { replace: true });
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
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/nueva" element={<NewGame />} />
        <Route path="/partidas" element={<Records />} />
        <Route path="/torneos" element={<Tournaments />} />
        <Route path="/torneo/:id" element={<TournamentScreen />} />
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
