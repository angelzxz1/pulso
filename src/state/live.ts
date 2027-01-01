import { create } from 'zustand';
import { mergeTournament, openTable, same, type ClientMsg, type LiveError, type LiveView, type ServerMsg } from '../logic/live';
import type { Tournament } from '../logic/tournament';
import { isNative } from './platform';
import { useTournaments } from './tournaments';

/** Dirección del servidor de torneos. Sin ella, la app no ofrece conectar mesas. */
const API: string = import.meta.env.VITE_API_URL ?? '';
export const liveEnabled = !!API;

const PING_MS = 30_000;
/** Sin ninguna señal del servidor en este tiempo, se vuelve a conectar. */
const SILENCE_MS = 70_000;
const RETRY_MS = [1000, 2000, 4000, 8000, 15_000, 30_000];

/** Enlace del QR: abre la web aunque no se tenga la app. */
export const joinUrl = (id: string, key: string) => `${isNative ? 'https://pulsotracker.com' : location.origin}/entrar/${id}#${key}`;

export type LiveRole = 'org' | 'player';

interface LiveState {
  id: string | null;
  status: 'off' | 'connecting' | 'on';
  error: LiveError | null;
  /** Teléfonos del torneo que se organiza. */
  view: LiveView | null;
  send: (msg: ClientMsg) => boolean;
}

export const useLive = create<LiveState>()(() => ({ id: null, status: 'off', error: null, view: null, send: () => false }));

const wsUrl = (id: string) => `${API.replace(/^http/, 'ws')}/t/${id}/ws`;

/** Mantiene la conexión con un torneo hasta que se llama a la función que devuelve. */
export function openLive(id: string, role: LiveRole): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let tries = 0;
  let heard = 0;
  let retry: number | undefined;
  /** Torneo enviado que el servidor aún no confirma. */
  let sent: Tournament | null = null;
  const store = useTournaments;
  const mine = () => store.getState().tournaments.find((t) => t.id === id);

  const send = (msg: ClientMsg) => {
    if (ws?.readyState !== WebSocket.OPEN || useLive.getState().status !== 'on') return false;
    ws.send(JSON.stringify(msg));
    return true;
  };
  useLive.setState({ id, status: 'connecting', error: null, view: null, send });

  const stop = (error: LiveError) => {
    closed = true;
    useLive.setState({ status: 'off', error });
    ws?.close();
  };

  /** Envía los cambios del organizador que el servidor no tiene. */
  const push = () => {
    const { view, status } = useLive.getState();
    const doc = mine();
    if (role !== 'org' || status !== 'on' || sent || !view || !doc || same(doc, view.doc)) return;
    if (send({ type: 'put', base: view.version, doc })) sent = doc;
  };

  const onOrgState = (m: Extract<ServerMsg, { type: 'state' }>) => {
    const local = mine();
    const link = store.getState().links[id];
    if (!local || !link) return;
    // Confirmado: lo enviado ya es el punto de partida, aunque después se haya deshecho.
    const base = m.ack && sent ? sent : link.base ?? m.doc;
    sent = null;
    const merged = mergeTournament(base, local, m.doc);
    useLive.setState({ status: 'on', error: null, view: m });
    store.getState().setBase(id, m.doc);
    if (!same(merged, local)) store.getState().update(id, () => merged);
    push();
  };

  const onPlayerState = (m: Extract<ServerMsg, { type: 'state' }>) => {
    const j = store.getState().joined[id];
    if (!j) return;
    useLive.setState({ status: 'on', error: null });
    let { pending, lost } = j;
    if (pending) {
      const table = openTable(m.doc, pending.tableId);
      const done = m.doc.rounds.flatMap((r) => r.tables).find((x) => x.id === pending!.tableId)?.places;
      if (!table || m.phones[pending.tableId] !== m.you) {
        // Ya está anotado, o la mesa pasó a otro teléfono.
        lost = !done;
        pending = null;
      } else send({ type: 'result', ...pending });
    }
    const { version, doc, seats, phones, you } = m;
    store.getState().patchJoined(id, { view: { version, doc, seats, phones }, you, pending, lost });
  };

  const connect = async () => {
    clearTimeout(retry);
    if (closed) return;
    useLive.setState({ status: 'connecting' });
    const { links, joined } = store.getState();
    const link = links[id];
    if (role === 'org' && !link) return;
    if (role === 'org' && !link.base) {
      const doc = mine();
      if (!doc) return;
      try {
        const res = await fetch(`${API}/t/${id}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orgKey: link.orgKey, joinKey: link.joinKey, doc }),
        });
        if (closed) return;
        if (res.status === 400 || res.status === 413) return stop('invalid');
        if (res.status === 409) return stop('taken');
        if (!res.ok) return again();
        store.getState().setBase(id, doc);
      } catch {
        return again();
      }
      if (closed) return;
    }
    const sock = new WebSocket(wsUrl(id));
    ws = sock;
    sent = null;
    heard = Date.now();
    sock.onopen = () => sock.send(JSON.stringify(
      role === 'org' ? { type: 'org', key: link.orgKey } : { type: 'join', key: joined[id].key, token: joined[id].token },
    ));
    sock.onmessage = (e) => {
      if (ws !== sock || closed) return;
      heard = Date.now();
      if (e.data === 'pong') return;
      const m = JSON.parse(e.data) as ServerMsg;
      if (m.type === 'error') {
        // "taken": otro teléfono se adelantó; el estado que llega después ya lo muestra.
        if (m.code !== 'taken') stop(m.code);
        return;
      }
      tries = 0;
      if (role === 'org') onOrgState(m);
      else onPlayerState(m);
    };
    sock.onclose = () => {
      if (ws === sock) again();
    };
  };

  const again = () => {
    ws = null;
    if (closed) return;
    useLive.setState({ status: 'connecting' });
    clearTimeout(retry);
    // Con algo de azar, para que no vuelvan todos los teléfonos a la vez.
    retry = window.setTimeout(connect, RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)] * (0.7 + Math.random() * 0.6));
  };

  const drop = () => {
    const old = ws;
    ws = null;
    old?.close();
  };

  const beat = window.setInterval(() => {
    if (!ws || ws.readyState === WebSocket.CONNECTING) return;
    if (Date.now() - heard > SILENCE_MS) {
      drop();
      again();
    } else if (ws.readyState === WebSocket.OPEN) {
      ws.send('ping');
      // Así el organizador se entera de los teléfonos que se apagaron sin despedirse.
      if (role === 'org' && document.visibilityState === 'visible') send({ type: 'refresh' });
    }
  }, PING_MS);

  /** Al volver a la app o a tener señal no se espera al siguiente intento. */
  const wake = () => {
    if (closed || document.visibilityState !== 'visible') return;
    if (!ws && retry) {
      tries = 0;
      void connect();
    } else if (ws?.readyState === WebSocket.OPEN) ws.send('ping');
  };
  window.addEventListener('online', wake);
  document.addEventListener('visibilitychange', wake);
  const unsub = store.subscribe((a, b) => {
    if (role === 'org' && a.tournaments !== b.tournaments) push();
  });
  void connect();

  return () => {
    closed = true;
    clearTimeout(retry);
    clearInterval(beat);
    window.removeEventListener('online', wake);
    document.removeEventListener('visibilitychange', wake);
    unsub();
    drop();
    useLive.setState({ id: null, status: 'off', error: null, view: null, send: () => false });
  };
}

/** Entra con el código privado y trae el torneo a este teléfono. */
export function recoverTournament(id: string, orgKey: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const sock = new WebSocket(wsUrl(id));
    const timer = window.setTimeout(() => sock.close(), 15_000);
    sock.onopen = () => sock.send(JSON.stringify({ type: 'org', key: orgKey } satisfies ClientMsg));
    sock.onmessage = (e) => {
      const m = JSON.parse(e.data) as ServerMsg;
      if (m.type === 'state') {
        useTournaments.getState().recover(id, orgKey, m.doc, m.joinKey ?? '');
        resolve();
      } else reject(new Error(m.code));
      sock.close();
    };
    sock.onclose = () => {
      clearTimeout(timer);
      reject(new Error('offline'));
    };
  });
}
