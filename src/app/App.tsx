import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { Menu } from '../screens/Menu';
import { NewGame } from '../screens/NewGame';
import { PlayerPanel } from '../screens/PlayerPanel';
import { Table } from '../screens/Table';
import { useKeepAwake } from '../state/hooks';
import { lockOrientation } from '../state/platform';
import { useApp } from '../state/store';

/** Mesa, panel y menú: la partida está en curso y la pantalla no se apaga. */
function GameLayout() {
  useKeepAwake();
  const hasGame = useApp((s) => !!s.game);
  if (!hasGame) return <Navigate to="/nueva" replace />;
  return <Outlet />;
}

function Home() {
  const hasGame = useApp((s) => !!s.game);
  return <Navigate to={hasGame ? '/mesa' : '/nueva'} replace />;
}

export function App() {
  const [hydrated, setHydrated] = useState(() => useApp.persist.hasHydrated());
  useEffect(() => {
    lockOrientation();
    const unsub = useApp.persist.onFinishHydration(() => setHydrated(true));
    if (useApp.persist.hasHydrated()) setHydrated(true);
    return unsub;
  }, []);

  if (!hydrated) return null;

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/nueva" element={<NewGame />} />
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
