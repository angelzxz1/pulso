// Genera el material de la ficha de Google Play en store/play/:
//   icon-512.png, feature-graphic.png y screenshots/ (teléfono 1080×1920, tablet 1920×1200).
// Uso: npm run build && node scripts/store-assets.mjs
import { spawn } from 'node:child_process';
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
      },
      settings: { ...settings, playerCount: 4 },
      seats: NAMES.map((name, i) => ({ name, color: COLORS[i] })),
      dice: { lastDie: 'd20', lastResult: '17', history: ['d6: 4', 'Moneda: Cara', 'd20: 12'] },
      layout: 'sides',
    },
    version: 1,
  };
}

async function shot(browser, { viewport, scale, state, url, file, before }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.addInitScript((json) => {
    if (!localStorage.getItem('__seeded')) {
      localStorage.setItem('pulso', json.replace('"__NOW__"', String(Date.now() - 400)));
      localStorage.setItem('__seeded', '1');
    }
  }, JSON.stringify(state));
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

  await shot(browser, { ...phone, state: four, url: '/mesa', file: 'screenshots/phone-1-mesa.png' });
  await shot(browser, { ...phone, state: four, url: '/jugador/p0', file: 'screenshots/phone-2-panel.png' });
  await shot(browser, { ...phone, state: four, url: '/menu', file: 'screenshots/phone-3-dados.png' });
  await shot(browser, { ...phone, state: six, url: '/mesa', file: 'screenshots/phone-4-seis-jugadores.png' });
  await shot(browser, { ...phone, state: two, url: '/mesa', file: 'screenshots/phone-5-duelo.png' });
  await shot(browser, { ...phone, state: { state: { ...four.state, game: null }, version: 1 }, url: '/nueva', file: 'screenshots/phone-6-nueva-partida.png' });
  await shot(browser, { ...tablet, state: four, url: '/mesa', file: 'screenshots/tablet-1-mesa.png' });
  await shot(browser, { ...tablet, state: four, url: '/jugador/p0', file: 'screenshots/tablet-2-panel.png' });

  await browser.close();
} finally {
  server.kill();
}
