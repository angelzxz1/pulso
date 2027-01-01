import { DurableObject } from 'cloudflare:workers';
import { applyMessage, expire, heldTable, isTournament, openTable, savedGameOk, seatOf, type ClientMsg, type LiveError, type Room, type Sender } from '../../src/logic/live';
import { renamePlayer, type Tournament } from '../../src/logic/tournament';
import { adminPage } from './admin';

interface Env {
  ROOMS: DurableObjectNamespace<TournamentRoom>;
  CREATE_LIMIT: RateLimit;
  LOOK_LIMIT: RateLimit;
  LOGIN_LIMIT: RateLimit;
  /** Contraseña de admin.pulsotracker.com (`poner-clave.cmd`). */
  ADMIN_KEY?: string;
  /** Solo para probar el borrado en local. */
  RETENTION_MS?: string;
}

const DAY = 86_400_000;
/** Tras este tiempo sin cambios se borran las partidas y los teléfonos conectados. */
const RETENTION_MS = 90 * DAY;

/** Tamaño máximo de un mensaje (un torneo de 500 personas y 20 rondas cabe de sobra). */
const MAX_BYTES = 1_000_000;
/** Los teléfonos dan señal cada 30 s; sin señal en este tiempo, se dan por desconectados. */
const ONLINE_MS = 75_000;

// Sin cookies ni sesiones: cada conexión se identifica con su clave, así que cualquier origen puede llamar.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' };
const reply = (status: number, body: object) => Response.json(body, { status, headers: CORS });

async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Una contraseña corta se podría adivinar probando. */
const MIN_ADMIN_KEY = 14;

/** admin.pulsotracker.com: la página y lo que pide, siempre con la contraseña. */
async function admin(req: Request, url: URL, env: Env): Promise<Response> {
  const answer = (status: number, body: object) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
  if (url.pathname === '/' && req.method === 'GET') return adminPage();
  const m = /^\/api\/(?:login|t\/([2-9A-HJKMNP-Z]{8}))$/.exec(url.pathname);
  if (!m) return answer(404, { error: 'notfound' });
  if (!(await env.LOGIN_LIMIT.limit({ key: req.headers.get('CF-Connecting-IP') ?? '' })).success) return answer(429, { error: 'busy' });
  if (!env.ADMIN_KEY) return answer(503, { error: 'nokey' });
  const sent = req.headers.get('Authorization') ?? '';
  if ((await sha256(sent)) !== (await sha256(`Bearer ${encodeURIComponent(env.ADMIN_KEY)}`))) return answer(403, { error: 'key' });
  if (env.ADMIN_KEY.length < MIN_ADMIN_KEY) return answer(503, { error: 'shortkey' });
  const id = m[1];
  if (!id) return answer(200, { ok: true });
  const room = env.ROOMS.get(env.ROOMS.idFromName(id));
  if (req.method === 'DELETE') return (await room.erase()) ? answer(200, { ok: true }) : answer(404, { error: 'notfound' });
  if (req.method === 'POST') {
    const body = (await req.json().catch(() => null)) as { action?: unknown; playerId?: unknown } | null;
    await room.adminChange(String(body?.action), String(body?.playerId));
  } else if (req.method !== 'GET') return answer(405, { error: 'invalid' });
  const found = await room.adminView();
  return found ? answer(200, found) : answer(404, { error: 'notfound' });
}

export default {
  async fetch(req, env): Promise<Response> {
    const url = new URL(req.url);
    if (url.hostname === 'admin.pulsotracker.com') return admin(req, url, env);
    const m = /^\/t\/([2-9A-HJKMNP-Z]{8})(\/ws)?$/.exec(url.pathname);
    if (!m) return reply(404, { error: 'notfound' });
    const [, id, ws] = m;
    const room = env.ROOMS.get(env.ROOMS.idFromName(id));
    if (ws) {
      if (req.headers.get('Upgrade') !== 'websocket') return reply(426, { error: 'invalid' });
      return room.fetch(req);
    }
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const ip = req.headers.get('CF-Connecting-IP') ?? '';
    if (req.method === 'GET') {
      if (!(await env.LOOK_LIMIT.limit({ key: ip })).success) return reply(429, { error: 'busy' });
      const found = await room.results();
      return typeof found === 'string' ? reply(found === 'notfound' ? 404 : 403, { error: found }) : reply(200, found);
    }
    if (req.method !== 'POST') return reply(405, { error: 'invalid' });
    const { success } = await env.CREATE_LIMIT.limit({ key: ip });
    if (!success) return reply(429, { error: 'busy' });
    const text = await req.text();
    if (text.length > MAX_BYTES) return reply(413, { error: 'invalid' });
    let body: { orgKey?: unknown; joinKey?: unknown; doc?: unknown } | null;
    try {
      body = JSON.parse(text);
    } catch {
      body = null;
    }
    const key = (v: unknown, n: number): v is string => typeof v === 'string' && v.length === n;
    if (!body || !key(body.orgKey, 16) || !key(body.joinKey, 6) || !isTournament(body.doc) || body.doc.id !== id) return reply(400, { error: 'invalid' });
    const created = await room.create(body.doc, await sha256(body.orgKey), body.joinKey);
    return created ? reply(200, { ok: true }) : reply(409, { error: 'taken' });
  },
} satisfies ExportedHandler<Env>;

/** Lo que se recuerda de cada conexión mientras la sala duerme. */
type Who = { from: Sender | null; at: number };

/** Respaldo de la partida de una mesa: la clave del teléfono que lo hizo y la partida en texto. */
type Save = { token: string; game: string };
const SAVE = 'game:';
const MAX_GAME = 300_000;

export class TournamentRoom extends DurableObject<Env> {
  private room: Room | null = null;
  private saves = new Map<string, Save>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // El "ping" se responde sin despertar la sala.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    void ctx.blockConcurrencyWhile(async () => {
      this.room = (await ctx.storage.get<Room>('room')) ?? null;
      if (!this.room) return;
      for (const [key, save] of await ctx.storage.list<Save>({ prefix: SAVE })) this.saves.set(key.slice(SAVE.length), save);
    });
  }

  /** Repetir la creación con la misma clave no cambia nada: la respuesta anterior pudo perderse. */
  create(doc: Tournament, orgHash: string, joinKey: string): boolean {
    if (this.room) return this.room.orgHash === orgHash;
    this.save({ version: 1, doc, orgHash, joinKey, seats: {}, phones: {}, hidden: false, touchedAt: 0 });
    return true;
  }

  /** Lo que ve cualquiera con el ID: el torneo terminado, si el organizador no lo ocultó. */
  results(): Tournament | 'notfound' | 'hidden' | 'playing' {
    if (!this.room) return 'notfound';
    if (this.room.hidden) return 'hidden';
    return this.room.doc.endedAt ? this.room.doc : 'playing';
  }

  adminView() {
    if (!this.room) return null;
    const { doc, hidden, touchedAt } = this.room;
    return {
      id: doc.id, name: doc.name, createdAt: doc.createdAt, touchedAt, hidden,
      state: doc.endedAt ? 'terminado' : doc.startedAt ? 'en juego' : 'sin empezar',
      players: doc.players.map(({ id, name }) => ({ id, name })),
    };
  }

  adminChange(action: string, playerId: string): void {
    const { room } = this;
    if (!room) return;
    let next = room;
    if (action === 'hide' || action === 'show') next = { ...room, hidden: action === 'hide' };
    if (action === 'anonymize') {
      const i = room.doc.players.findIndex((p) => p.id === playerId);
      const doc = i < 0 ? room.doc : renamePlayer(room.doc, playerId, `Jugador ${i + 1}`);
      if (doc !== room.doc) next = { ...room, doc, version: room.version + 1 };
    }
    if (next === room) return;
    this.save(next);
    this.send(this.ctx.getWebSockets());
  }

  /** Borra todo y desconecta a todos. */
  async erase(): Promise<boolean> {
    if (!this.room) return false;
    this.room = null;
    this.saves.clear();
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    for (const ws of this.ctx.getWebSockets()) this.fail(ws, 'notfound');
    return true;
  }

  async alarm(): Promise<void> {
    const { room } = this;
    if (!room) return;
    const due = room.touchedAt + this.retention;
    if (Date.now() < due) return this.ctx.storage.setAlarm(due);
    const kept = expire(room);
    if (!kept) return void (await this.erase());
    this.room = kept;
    await this.ctx.storage.put('room', kept);
    for (const id of this.saves.keys()) await this.ctx.storage.delete(SAVE + id);
    this.saves.clear();
    this.send(this.ctx.getWebSockets());
  }

  private get retention(): number {
    return Number(this.env.RETENTION_MS) || RETENTION_MS;
  }

  fetch(): Response {
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ from: null, at: Date.now() } satisfies Who);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    if (typeof data !== 'string' || data.length > MAX_BYTES) return this.fail(ws, 'invalid');
    let msg: ClientMsg;
    try {
      msg = JSON.parse(data);
    } catch {
      return this.fail(ws, 'invalid');
    }
    if (!msg || typeof msg !== 'object') return this.fail(ws, 'invalid');
    const who = ws.deserializeAttachment() as Who;

    if (!who.from) {
      if (!this.room) return this.fail(ws, 'notfound');
      let from: Sender | null = null;
      if (msg.type === 'org' && (await sha256(String(msg.key))) === this.room.orgHash) from = { org: true };
      if (msg.type === 'join' && msg.key === this.room.joinKey && typeof msg.token === 'string' && msg.token.length >= 20) {
        from = { org: false, token: await sha256(msg.token) };
      }
      if (!from) return this.fail(ws, 'key');
      ws.serializeAttachment({ ...who, from } satisfies Who);
      this.send([ws]);
      this.presence(ws);
      return;
    }

    const { room } = this;
    if (!room) return this.fail(ws, 'notfound');
    if (msg.type === 'refresh') return this.send([ws]);
    if (msg.type === 'erase') {
      if (!who.from.org) return;
      // Primero se confirma: después ya no queda a quién.
      ws.send(JSON.stringify({ type: 'erased' }));
      await this.erase();
      return;
    }
    if (msg.type === 'save' || msg.type === 'load') return this.backup(ws, room, who.from, msg);
    const next = applyMessage(room, who.from, msg);
    if ('error' in next) {
      ws.send(JSON.stringify({ type: 'error', code: next.error }));
      if (next.error === 'taken') this.send([ws]);
      return;
    }
    if (next === room) return this.send([ws]);
    this.save(next);
    this.send([ws], msg.type === 'put');
    this.send(this.ctx.getWebSockets().filter((x) => x !== ws));
  }

  webSocketClose(ws: WebSocket): void {
    this.presence(ws);
  }

  webSocketError(ws: WebSocket): void {
    this.presence(ws);
  }

  private save(next: Room): void {
    const room = { ...next, touchedAt: Date.now() };
    this.room = room;
    void this.ctx.storage.put('room', room);
    // Una sola alarma: si al sonar hubo cambios recientes, se corre.
    void this.ctx.storage.getAlarm().then((at) => (at === null && this.room ? this.ctx.storage.setAlarm(room.touchedAt + this.retention) : undefined));
    // El respaldo de una mesa terminada ya no sirve.
    for (const id of this.saves.keys()) {
      if (openTable(room.doc, id)) continue;
      this.saves.delete(id);
      void this.ctx.storage.delete(SAVE + id);
    }
  }

  /** Solo el teléfono que lleva la mesa guarda o trae su partida. */
  private backup(ws: WebSocket, room: Room, from: Sender, msg: Extract<ClientMsg, { type: 'save' | 'load' }>): void {
    const table = heldTable(room, from, msg.tableId);
    if (!table || from.org) return this.send([ws]);
    const before = this.saves.get(table.id);
    if (msg.type === 'save') {
      // Lo de un teléfono que volvió con una partida vieja no pisa lo que jugó otro: primero tiene que traerla.
      if (before && before.token !== from.token) return this.send([ws]);
      const game = JSON.stringify(msg.game) ?? '';
      if (game.length > MAX_GAME || !savedGameOk(msg.game, table.id, table.playerIds)) return;
      this.keep(table.id, { token: from.token, game });
      return;
    }
    if (!before) return this.send([ws]);
    ws.send(`{"type":"game","tableId":${JSON.stringify(table.id)},"game":${before.game}}`);
    this.keep(table.id, { ...before, token: from.token });
    this.send([ws]);
  }

  private keep(tableId: string, save: Save): void {
    this.saves.set(tableId, save);
    void this.ctx.storage.put(SAVE + tableId, save);
  }

  /** Un teléfono entró o salió: solo le importa al organizador. */
  private presence(ws: WebSocket): void {
    this.send(this.ctx.getWebSockets().filter((x) => x !== ws && (x.deserializeAttachment() as Who).from?.org), false, ws);
  }

  private send(to: WebSocket[], ack = false, leaving?: WebSocket): void {
    const { room } = this;
    if (!room || !to.length) return;
    const now = Date.now();
    const online = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      const { from, at } = ws.deserializeAttachment() as Who;
      const seen = Math.max(at, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
      if (from && !from.org && now - seen < ONLINE_MS && (ws !== leaving || ws.readyState === WebSocket.OPEN)) online.add(from.token);
    }
    const seats = Object.fromEntries(Object.entries(room.seats).map(([id, token]) => [id, online.has(token)]));
    // El torneo se convierte a texto una sola vez, aunque haya muchos teléfonos.
    const shared = JSON.stringify({ type: 'state', version: room.version, doc: room.doc, seats, phones: room.phones, ...(ack && { ack }) }).slice(0, -1);
    for (const ws of to) {
      const { from } = ws.deserializeAttachment() as Who;
      if (!from) continue;
      const saves = from.org ? {} : Object.fromEntries([...this.saves].map(([id, x]) => [id, x.token === from.token ? 'mine' : 'other']));
      const own = from.org ? { you: null, saves, joinKey: room.joinKey, hidden: room.hidden } : { you: seatOf(room, from.token), saves };
      try {
        ws.send(`${shared},${JSON.stringify(own).slice(1)}`);
      } catch {
        /* se cerró mientras tanto */
      }
    }
  }

  private fail(ws: WebSocket, code: LiveError): void {
    try {
      ws.send(JSON.stringify({ type: 'error', code }));
      ws.close(4000, code);
    } catch {
      /* ya estaba cerrada */
    }
  }
}
