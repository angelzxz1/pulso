// Genera el material de la ficha de Google Play en store/play/:
//   icon-512.png, feature-graphic.png y screenshots/ (teléfono 1080×1920, tablet 1920×1200).
// Uso: npm run build && node scripts/store-assets.mjs
import { spawn } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'store', 'play');
const PORT = 4180;
const base = `http://localhost:${PORT}`;

const COLORS = ['#5B8CFF', '#F0A23B', '#3CC4A0', '#E36D9A', '#A98BFA', '#D9CB5B'];
const NAMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elena', 'Fede'];
const MIN = 60_000;

/** Partida de ejemplo en el formato que guarda la app (zustand persist, clave "pulso"). */
function sampleState(n, { life, clocks, running, mods = {}, startingLife = 40 }) {
  const ids = NAMES.slice(0, n).map((_, i) => `p${i}`);
  const players = ids.map((id, i) => ({
    id, seat: i, name: NAMES[i], color: COLORS[i], life: life[i],
    poison: 0, energy: 0, experience: 0, commanderTax: 0,
    mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 },
    commanderDamage: Object.fromEntries(ids.filter((o) => o !== id).map((o) => [o, 0])),
    linkCommanderDamageToLife: true, tokens: [], clockMs: clocks[i],
    ...(mods[i] ?? {}),
  }));
  for (const [i, m] of Object.entries(mods)) {
    if (m.cmd) Object.assign(players[i].commanderDamage, m.cmd);
    delete players[i].cmd;
  }
  const settings = { playerCount: n, startingLife, clockMode: 'bank', bankMinutes: 20, perTurnMinutes: 3 };
  return {
    state: {
      game: {
        id: 'demo', settings, players,
        runningPlayerId: running == null ? null : ids[running],
        runningSince: running == null ? null : '__NOW__',
        lastRunningPlayerId: running == null ? null : ids[running],
        elapsedMs: 72 * MIN + 42_000, startedAt: 0,
        firstPlayerId: ids[0], turnPlayerId: ids[running ?? 0], turn: 7 * n + (running ?? 0) + 1, round: 8,
      },
      settings: { ...settings, playerCount: 4 },
      seats: NAMES.map((name, i) => ({ name, color: COLORS[i] })),
      dice: { lastDie: 'd20', lastResult: '17', history: ['d6: 4', 'Moneda: Cara', 'd20: 12'] },
      layout: 'sides',
    },
    version: 1,
  };
}

const TID = 'K7MQ2XRD';
const PLAYERS = [...NAMES, 'Gabi', 'Hugo', 'Inés', 'Julio', 'Karla', 'Leo'].map((name, i) => ({ id: `j${i}`, name, dropped: false }));

/** Torneo de ejemplo de 12 jugadores (clave "pulso-torneos"). Cada mesa va en orden de llegada; sin terminar: `open`. */
function sampleTournament(rounds) {
  const at = Date.now() - 95 * MIN;
  const doc = {
    id: TID, name: 'Commander del viernes', createdAt: at, startedAt: rounds.length ? at : null, endedAt: null,
    rules: { rounds: 3, points: [5, 2, 1, 0], ties: 'best', minutes: { 2: 15, 3: 15, 4: 13 }, timeout: 'turn', tiebreak: 'shared', roundMinutes: 0 },
    players: PLAYERS,
    rounds: rounds.map((tables, r) => ({
      startedAt: at + r * 60 * MIN,
      tables: tables.map(({ seats, open }, i) => ({
        id: `r${r}m${i}`, playerIds: seats.map((n) => `j${n}`),
        places: open ? null : Object.fromEntries(seats.map((n, k) => [`j${n}`, k + 1])),
      })),
    })),
  };
  const link = { orgKey: 'A'.repeat(16), joinKey: 'H4WT9P', base: doc };
  return { doc, stored: { state: { tournaments: [doc], links: { [TID]: link }, joined: {} }, version: 1 } };
}

/** Hace de servidor de torneos: las capturas no tocan el real. */
async function fakeServer(page, doc) {
  await page.route((u) => u.hostname !== 'localhost', (route) => route.abort());
  await page.routeWebSocket((u) => u.hostname !== 'localhost', (ws) => {
    ws.onMessage((raw) => {
      if (raw === 'ping' || JSON.parse(raw).type !== 'org') return;
      const seats = Object.fromEntries(doc.players.map((p) => [p.id, true]));
      ws.send(JSON.stringify({ type: 'state', version: 1, doc, seats, phones: {}, saves: {}, you: null, joinKey: 'H4WT9P', hidden: false }));
    });
  });
}

async function shot(browser, { viewport, scale, state, tournament, url, file, before }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await fakeServer(page, tournament?.doc);
  await page.addInitScript(([json, torneos]) => {
    if (!localStorage.getItem('__seeded')) {
      localStorage.setItem('pulso', json.replace('"__NOW__"', String(Date.now() - 400)));
      if (torneos) localStorage.setItem('pulso-torneos', torneos);
      localStorage.setItem('__seeded', '1');
    }
  }, [JSON.stringify(state), tournament && JSON.stringify(tournament.stored)]);
  await page.goto(base + url);
  await page.waitForLoadState('networkidle');
  if (before) await before(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, file) });
  await ctx.close();
  console.log('  ', file);
}

const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
try {
  await new Promise((r) => setTimeout(r, 2500));
  const browser = await chromium.launch();

  // Ícono 512×512 y gráfico destacado 1024×500
  {
    const page = await browser.newPage({ viewport: { width: 512, height: 512 } });
    await page.goto(pathToFileURL(path.join(root, 'assets', 'icon.svg')).href);
    await page.screenshot({ path: path.join(out, 'icon-512.png') });
    await page.setViewportSize({ width: 1024, height: 500 });
    await page.goto(pathToFileURL(path.join(out, 'feature-graphic.html')).href);
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: path.join(out, 'feature-graphic.png') });
    await page.close();
    console.log('   icon-512.png, feature-graphic.png');
  }

  const phone = { viewport: { width: 432, height: 768 }, scale: 2.5 }; // 1080×1920
  const tablet = { viewport: { width: 1280, height: 800 }, scale: 1.5 }; // 1920×1200

  const four = sampleState(4, {
    life: [34, 27, 38, 40],
    clocks: [14 * MIN + 32_000, 18 * MIN + 50_000, 16 * MIN + 55_000, 4 * MIN + 22_000],
    running: 0,
    mods: {
      0: { energy: 3, mana: { W: 0, U: 2, B: 0, R: 1, G: 0, C: 2 }, cmd: { p1: 6 },
           tokens: [
             { id: 't1', name: 'Tóptero', description: '1/1 · Artefacto, vuela', count: 3 },
             { id: 't2', name: 'Tesoro', description: 'Artefacto', count: 2 },
           ] },
      1: { cmd: { p3: 14 } },
      2: { poison: 4 },
    },
  });
  const two = sampleState(2, { life: [14, 17], clocks: [12 * MIN + 40_000, 9 * MIN + 5_000], running: 0, startingLife: 20,
    mods: { 0: { mana: { W: 0, U: 0, B: 0, R: 2, G: 0, C: 0 } }, 1: { poison: 2, cmd: { p0: 6 } } } });
  const six = sampleState(6, {
    life: [27, 33, 40, 38, 35, 22],
    clocks: [10 * MIN + 31_000, 8 * MIN + 12_000, 14 * MIN + 55_000, 12 * MIN + 47_000, 9 * MIN + 40_000, 3 * MIN + 48_000],
    running: 4,
    mods: { 0: { energy: 4 }, 5: { poison: 5 }, 4: { mana: { W: 0, U: 0, B: 0, R: 0, G: 3, C: 0 } }, 1: { cmd: { p0: 7 } } },
  });

  const first = [{ seats: [0, 5, 7, 10] }, { seats: [6, 1, 8, 3] }, { seats: [11, 2, 4, 9] }];
  const second = [{ seats: [0, 11, 6, 2] }, { seats: [5, 1, 4, 8], open: true }, { seats: [7, 3, 10, 9], open: true }];
  const entry = sampleTournament([]);
  const playing = sampleTournament([first, second]);
  const idle = { state: { ...four.state, game: null }, version: 1 };
  const connected = (page) => page.getByText('Conectado · 12 teléfonos').waitFor();
  const openQr = async (page) => {
    await connected(page);
    await page.getByRole('button', { name: 'Código QR', exact: true }).click();
  };
  const openStandings = async (page) => {
    await connected(page);
    await page.getByText('Tabla', { exact: true }).click();
  };

  // Google Play acepta 8 capturas de teléfono como máximo. Se vacía la carpeta para no dejar las de antes.
  await rm(path.join(out, 'screenshots'), { recursive: true, force: true });
  const shots = [
    { ...phone, state: four, url: '/mesa', file: 'phone-1-mesa.png' },
    { ...phone, state: four, url: '/jugador/p0', file: 'phone-2-panel.png' },
    { ...phone, state: idle, tournament: entry, url: `/torneo/${TID}`, before: openQr, file: 'phone-3-torneo-qr.png' },
    { ...phone, state: idle, tournament: playing, url: `/torneo/${TID}`, before: connected, file: 'phone-4-torneo-mesas.png' },
    { ...phone, state: idle, tournament: playing, url: `/torneo/${TID}`, before: openStandings, file: 'phone-5-torneo-tabla.png' },
    { ...phone, state: six, url: '/mesa', file: 'phone-6-seis-jugadores.png' },
    { ...phone, state: four, url: '/menu', file: 'phone-7-dados.png' },
    { ...phone, state: two, url: '/mesa', file: 'phone-8-duelo.png' },
    { ...tablet, state: four, url: '/mesa', file: 'tablet-1-mesa.png' },
    { ...tablet, state: four, url: '/jugador/p0', file: 'tablet-2-panel.png' },
    { ...tablet, state: idle, tournament: playing, url: `/torneo/${TID}`, before: connected, file: 'tablet-3-torneo.png' },
  ];
  for (const { file, ...options } of shots) await shot(browser, { ...options, file: `screenshots/${file}` });

  await browser.close();
} finally {
  server.kill();
}
