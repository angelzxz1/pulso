import { expect, test, type Browser, type Page } from '@playwright/test';

/** Torneos conectados, con varios teléfonos contra el servidor local (`server/`). */

async function organize(page: Page, names: string[]) {
  await page.goto('/torneos');
  await page.getByRole('button', { name: 'Crear torneo' }).click();
  await page.getByLabel('Nombre del torneo').fill('Torneo conectado');
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  for (const name of names) {
    await page.getByLabel(/^Nombre \(o pega/).fill(name);
    await page.getByRole('button', { name: 'Agregar' }).click();
  }
  await page.getByRole('button', { name: 'Conectar las mesas con un código QR' }).click();
  await page.getByRole('button', { name: 'Conectar', exact: true }).click();
  const qr = page.getByRole('img', { name: /^Código QR/ });
  await expect(qr).toBeVisible();
  const code = (await qr.getAttribute('aria-label'))!.split(': ')[1];
  await page.getByText('Código privado del organizador').click();
  const secret = (await page.getByText(/^([2-9A-Z]{4}-){5}[2-9A-Z]{4}$/).textContent())!;
  await page.getByRole('button', { name: 'Cerrar' }).click();
  const raw = code.replaceAll('-', '');
  return { code, secret, link: `/entrar/${raw.slice(0, 8)}#${raw.slice(8)}` };
}

async function phone(browser: Browser, link: string, name: string, prepare?: (p: Page) => Promise<void>) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await prepare?.(page);
  await page.goto(link);
  await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByText(`Conectado como ${name}`)).toBeVisible();
  expect(page.url()).not.toContain('#');
  return page;
}

async function startRound(page: Page) {
  await page.getByRole('button', { name: 'Empezar torneo' }).click();
  await page.getByRole('button', { name: 'Empezar la ronda 1' }).click();
}

test('la mesa juega en su teléfono, envía el resultado y el organizador lo corrige', async ({ page, browser }) => {
  const { link } = await organize(page, ['Ana', 'Beto', 'Caro']);
  const ana = await phone(browser, link, 'Ana');
  const beto = await phone(browser, link, 'Beto');
  await expect(page.getByText('Conectado · 2 teléfonos')).toBeVisible();
  await expect(ana.getByText('El torneo aún no empieza')).toBeVisible();

  // Un nombre ocupado no se puede tomar dos veces.
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto(link);
  await expect(other.getByRole('button', { name: /Ana/ })).toBeDisabled();

  await startRound(page);
  await ana.getByRole('button', { name: 'Usar este teléfono en la mesa' }).click();
  await expect(beto.getByText('La partida va en el teléfono de Ana')).toBeVisible();
  await expect(page.getByText('Teléfono de Ana · conectado')).toBeVisible();

  await ana.getByRole('button', { name: 'Abrir la partida' }).click();
  await expect(ana).toHaveURL(/\/mesa$/);
  await expect(ana.getByText('15:00').first()).toBeVisible();
  // Caro y luego Beto caen: el orden ya viene propuesto.
  await ana.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('pulso')!);
    const g = raw.state.game;
    const id = (n: string) => g.players.find((p: { name: string }) => p.name === n).id;
    for (const p of g.players) if (p.name !== 'Ana') p.life = 0;
    g.tournament.outs = [id('Caro'), id('Beto')];
    localStorage.setItem('pulso', JSON.stringify(raw));
  });
  await ana.reload();
  const sheet = ana.getByRole('dialog');
  await expect(sheet.getByRole('radiogroup', { name: 'Puesto de Beto' }).getByRole('radio', { name: '2' })).toBeChecked();
  await expect(sheet.getByRole('radiogroup', { name: 'Puesto de Caro' }).getByRole('radio', { name: '3' })).toBeChecked();
  await sheet.getByRole('button', { name: 'Enviar resultado' }).click();

  await expect(ana).toHaveURL(/\/entrar\//);
  await expect(ana.getByRole('heading', { name: 'Tabla general' })).toBeVisible();
  const place = (p: Page, name: string) => p.getByRole('row').filter({ hasText: name }).getByRole('cell').last();
  await expect(place(ana, 'Beto')).toHaveText('2');
  await expect(page.getByText('Todas las mesas tienen resultado.')).toBeVisible();

  await page.getByRole('button', { name: 'Corregir el resultado de la mesa 1' }).click();
  await page.getByRole('radiogroup', { name: 'Puesto de Beto' }).getByRole('radio', { name: '1' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(place(ana, 'Beto')).toHaveText('5');
  await expect(place(beto, 'Beto')).toHaveText('5');
});

test('sin internet el resultado espera; liberar la mesa la pasa a otro teléfono', async ({ page, browser }) => {
  const { link } = await organize(page, ['Ana', 'Beto', 'Caro', 'Dani', 'Eva', 'Fede', 'Gabi', 'Hugo']);
  await startRound(page);
  const first = page.getByRole('article', { name: 'Ronda 1, mesa 1' });
  const second = page.getByRole('article', { name: 'Ronda 1, mesa 2' });
  const [a, b] = await first.getByRole('listitem').allTextContents();
  const [c] = await second.getByRole('listitem').allTextContents();
  const one = await phone(browser, link, a);
  const two = await phone(browser, link, b);
  // El tercer teléfono puede quedarse sin señal: se corta su conexión y no se le deja volver.
  let down = false;
  let cut = () => {};
  const three = await phone(browser, link, c, (p) => p.routeWebSocket(/:8787/, (ws) => {
    if (down) return void ws.close();
    ws.connectToServer();
    cut = () => void ws.close();
  }));

  await one.getByRole('button', { name: 'Usar este teléfono en la mesa' }).click();
  await page.getByRole('button', { name: 'Liberar la mesa 1' }).click();
  await two.getByRole('button', { name: 'Usar este teléfono en la mesa' }).click();
  await expect(one.getByText(`La partida va en el teléfono de ${b}`)).toBeVisible();

  await three.getByRole('button', { name: 'Usar este teléfono en la mesa' }).click();
  await three.getByRole('button', { name: 'Solo anotar el resultado' }).click();
  down = true;
  cut();
  await expect(three.getByText(/^Sin conexión/)).toBeVisible();
  const rows = three.getByRole('dialog').getByRole('radiogroup');
  for (let i = 0; i < 4; i++) await rows.nth(i).getByRole('radio', { name: String(i + 1), exact: true }).click();
  await three.getByRole('button', { name: 'Enviar' }).click();
  await expect(three.getByText(/^Resultado guardado/)).toBeVisible();
  await three.reload();
  await expect(three.getByText(/^Resultado guardado/)).toBeVisible();
  await expect(second.getByRole('button', { name: /Anotar/ })).toBeVisible();
  down = false;
  await expect(three.getByRole('heading', { name: 'Tabla general' })).toBeVisible({ timeout: 15_000 });
  await expect(second.getByRole('button', { name: /Corregir/ })).toBeVisible();

  // Mientras tanto, el organizador anota la mesa 1: no se pisan.
  await first.getByRole('button', { name: /Anotar/ }).click();
  const mine = page.getByRole('dialog').getByRole('radiogroup');
  for (let i = 0; i < 4; i++) await mine.nth(i).getByRole('radio', { name: String(i + 1), exact: true }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(two.getByRole('heading', { name: 'Tabla general' })).toBeVisible();
  await expect(page.getByText('Todas las mesas tienen resultado.')).toBeVisible();
});

test('organizar desde otro teléfono con el código privado, y códigos equivocados', async ({ page, browser }) => {
  const { code, secret } = await organize(page, ['Ana', 'Beto']);
  await startRound(page);
  const ctx = await browser.newContext();
  const other = await ctx.newPage();
  await other.goto('/torneos');
  await other.getByRole('button', { name: 'Leer código QR' }).click();
  await other.getByRole('button', { name: 'Escribir el código' }).click();
  const field = other.getByLabel('Código del torneo');
  const enter = other.getByRole('button', { name: 'Entrar', exact: true });
  await field.fill('ABC');
  await enter.click();
  await expect(other.getByRole('alert')).toContainText('no es correcto');
  await field.fill(`${code.slice(0, 9)}2222222222222222`);
  await enter.click();
  await expect(other.getByRole('alert')).toContainText('No hay ningún torneo');
  await field.fill(secret);
  await enter.click();
  await expect(other.getByText('Conectado · 0 teléfonos')).toBeVisible();
  await other.getByRole('radio', { name: 'Reglas' }).click();
  await other.getByRole('button', { name: 'Sumar a 1.º puesto' }).click();
  await page.getByRole('radio', { name: 'Reglas' }).click();
  await expect(page.getByText('6 pts')).toBeVisible();

  await other.goto(`/entrar/${code.replaceAll('-', '').slice(0, 8)}#222222`);
  await expect(other.getByText('El código no es correcto')).toBeVisible();
});

test('el organizador también juega y lo que cambia sin conexión llega después', async ({ page, browser }) => {
  // Sin servidor: la conexión falla hasta que se quita el bloqueo.
  let down = true;
  await page.route('http://localhost:8787/**', (r) => (down ? r.abort() : r.continue()));
  await page.goto('/torneos');
  await page.getByRole('button', { name: 'Crear torneo' }).click();
  await page.getByLabel('Nombre del torneo').fill('Sin red');
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  await page.getByRole('button', { name: 'Conectar las mesas con un código QR' }).click();
  await page.getByRole('button', { name: 'Conectar', exact: true }).click();
  await expect(page.getByText(/Hace falta internet/)).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar' }).click();
  await page.getByLabel(/^Nombre \(o pega/).fill('Ana');
  await page.getByRole('button', { name: 'Agregar' }).click();
  down = false;
  await expect(page.getByText(/^Conectado ·/)).toBeVisible({ timeout: 15_000 });
  await page.getByLabel(/^Nombre \(o pega/).fill('Beto');
  await page.getByRole('button', { name: 'Agregar' }).click();

  await page.getByRole('button', { name: 'Código QR' }).click();
  const code = (await page.getByRole('img', { name: /^Código QR/ }).getAttribute('aria-label'))!.split(': ')[1].replaceAll('-', '');
  const beto = await phone(browser, `/entrar/${code.slice(0, 8)}#${code.slice(8)}`, 'Beto');
  await page.getByRole('button', { name: 'Yo también juego' }).click();
  await page.getByRole('button', { name: 'Ana', exact: true }).click();
  await page.getByRole('button', { name: 'Organizar' }).click();
  await startRound(page);
  await expect(beto.getByText('15 min cada uno')).toBeVisible();
});

const useThis = (p: Page) => p.getByRole('button', { name: 'Usar este teléfono en la mesa' }).click();
const minus = (p: Page, who: string) => p.getByRole('button', { name: `Restar 1 de vida a ${who}` }).click();
const lifeOf = (p: Page, who: string, n: number) => p.getByLabel(`Vida de ${who}: ${n}`, { exact: true });

test('pasar la partida a otro teléfono y de vuelta, con vida y reloj', async ({ page, browser }) => {
  const { link } = await organize(page, ['Ana', 'Beto', 'Caro']);
  const ana = await phone(browser, link, 'Ana');
  const beto = await phone(browser, link, 'Beto');
  await startRound(page);
  await useThis(ana);
  await ana.getByRole('button', { name: 'Abrir la partida' }).click();
  await minus(ana, 'Caro');
  await ana.getByRole('button', { name: 'Menú' }).click();
  await ana.getByRole('button', { name: 'Pasar a otro teléfono' }).click();
  await expect(ana.getByRole('heading', { name: 'La mesa 1 espera otro teléfono' })).toBeVisible();
  await expect(ana.getByRole('img', { name: /^Código QR/ })).toBeVisible();

  await useThis(beto);
  await expect(ana.getByRole('heading', { name: 'La partida sigue en el teléfono de Beto' })).toBeVisible();
  await beto.getByRole('button', { name: 'Seguir la partida guardada' }).click();
  await expect(lifeOf(beto, 'Caro', 39)).toBeVisible();
  await minus(beto, 'Caro');
  await beto.getByRole('button', { name: 'Menú' }).click();
  await beto.getByRole('button', { name: 'Pasar a otro teléfono' }).click();

  // La copia vieja de Ana no vale: al tomar la mesa se trae lo que jugó Beto.
  await ana.getByRole('button', { name: 'Seguir en este teléfono' }).click();
  await ana.goto('/mesa');
  await expect(lifeOf(ana, 'Caro', 38)).toBeVisible();
  // Solo un teléfono a la vez.
  await expect(beto.getByRole('heading', { name: 'La partida sigue en el teléfono de Ana' })).toBeVisible();
  await beto.getByRole('button', { name: 'Cerrar la partida en este teléfono' }).click();
  await expect(beto).toHaveURL(/\/entrar\//);
});

test('el teléfono de la mesa se apaga: otro sigue desde el respaldo y el viejo no pisa nada', async ({ page, browser }) => {
  const { link } = await organize(page, ['Ana', 'Beto', 'Caro']);
  let down = false;
  let cut = () => {};
  const ana = await phone(browser, link, 'Ana', (p) => p.routeWebSocket(/:8787/, (ws) => {
    if (down) return void ws.close();
    ws.connectToServer();
    cut = () => void ws.close();
  }));
  const beto = await phone(browser, link, 'Beto');
  await startRound(page);
  await useThis(ana);
  await ana.getByRole('button', { name: 'Abrir la partida' }).click();
  await minus(ana, 'Beto');
  // Empieza el turno de Ana: a los 2 s queda respaldado.
  const clock = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('pulso')!).state.game);
  await ana.getByText('Ana', { exact: true }).click();
  await expect.poll(async () => (await clock(ana)).runningPlayerId).not.toBeNull();
  await ana.waitForTimeout(2600);

  down = true;
  cut();
  await minus(ana, 'Beto');
  await page.getByRole('button', { name: 'Liberar la mesa 1' }).click();
  await useThis(beto);
  await beto.getByRole('button', { name: 'Seguir la partida guardada' }).click();
  await expect(lifeOf(beto, 'Beto', 39)).toBeVisible();
  const g = await clock(beto);
  expect(g.runningPlayerId).toBeNull();
  const mine = g.players.find((p: { name: string }) => p.name === 'Ana').clockMs;
  expect(mine).toBeLessThan(15 * 60_000);
  expect(mine).toBeGreaterThan(15 * 60_000 - 15_000);

  down = false;
  await expect(ana.getByRole('heading', { name: 'La partida sigue en el teléfono de Beto' })).toBeVisible({ timeout: 15_000 });
  await ana.getByRole('button', { name: 'Cerrar la partida en este teléfono' }).click();
  await expect(ana.getByText('La partida va en el teléfono de Beto')).toBeVisible();
});

test('el organizador anota la mesa mientras se juega: la partida se cierra', async ({ page, browser }) => {
  const { link } = await organize(page, ['Ana', 'Beto']);
  const ana = await phone(browser, link, 'Ana');
  await startRound(page);
  await useThis(ana);
  await ana.getByRole('button', { name: 'Abrir la partida' }).click();
  await expect(ana).toHaveURL(/\/mesa$/);
  await page.getByRole('button', { name: /Anotar el resultado/ }).click();
  const rows = page.getByRole('dialog').getByRole('radiogroup');
  for (let i = 0; i < 2; i++) await rows.nth(i).getByRole('radio', { name: String(i + 1), exact: true }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(ana.getByRole('heading', { name: 'Esta mesa ya no está en juego' })).toBeVisible();
  await ana.getByRole('button', { name: 'Ir al torneo' }).click();
  await expect(ana.getByRole('heading', { name: 'Tabla general' })).toBeVisible();
});

test('resultados por ID: en juego, terminados, ocultos, sin un nombre y borrados', async ({ page, browser }) => {
  const { code, link } = await organize(page, ['Ana', 'Beto']);
  const id = code.slice(0, 9);
  const ana = await phone(browser, link, 'Ana');
  await page.getByRole('button', { name: 'Restar a Rondas' }).click({ clickCount: 2 });
  await startRound(page);
  const ctx = await browser.newContext();
  const guest = await ctx.newPage();
  const search = async () => {
    await guest.goto('/torneos');
    await guest.getByRole('button', { name: 'Buscar por ID' }).click();
    await guest.getByLabel('ID del torneo').fill(id.toLowerCase());
    await guest.getByRole('button', { name: 'Buscar', exact: true }).click();
  };
  await search();
  await expect(guest.getByRole('alert')).toContainText('no ha terminado');

  await page.getByRole('button', { name: /Anotar el resultado/ }).click();
  const rows = page.getByRole('dialog').getByRole('radiogroup');
  for (let i = 0; i < 2; i++) await rows.nth(i).getByRole('radio', { name: String(i + 1), exact: true }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Terminar torneo' }).click();
  await page.getByRole('button', { name: 'Terminar', exact: true }).click();
  await expect(ana.getByText(/^El torneo terminó/)).toBeVisible();

  await search();
  await expect(guest.getByRole('heading', { name: 'Torneo conectado' })).toBeVisible();
  await expect(guest.getByRole('row').filter({ hasText: 'Beto' })).toBeVisible();
  const download = guest.waitForEvent('download');
  await guest.getByRole('button', { name: 'Mesa por mesa' }).click();
  expect((await download).suggestedFilename()).toContain(id);
  await guest.getByRole('radio', { name: 'Mesas' }).click();
  await expect(guest.getByRole('article', { name: 'Ronda 1, mesa 1' })).toContainText('5 pts');
  await expect(guest.getByRole('button', { name: /Corregir|Anotar/ })).toHaveCount(0);

  // Terminado, todavía se puede quitar un nombre.
  await page.getByRole('radio', { name: 'Jugadores' }).click();
  await page.getByRole('button', { name: 'Editar a Beto' }).click();
  await page.getByRole('button', { name: 'Cambiar su nombre por "Jugador 2"' }).click();
  await expect(ana.getByRole('row').filter({ hasText: 'Jugador 2' })).toBeVisible();
  await search();
  await expect(guest.getByRole('row').filter({ hasText: 'Jugador 2' })).toBeVisible();
  await expect(guest.getByText('Beto')).toHaveCount(0);

  await page.getByRole('button', { name: 'Resultados', exact: true }).click();
  await page.getByText('Privacidad', { exact: true }).click();
  await page.getByRole('switch', { name: /Mostrar los resultados/ }).click();
  await expect(page.getByText('Los resultados están ocultos.')).toBeVisible();
  await search();
  await expect(guest.getByRole('alert')).toContainText('ocultó');

  await page.getByRole('button', { name: 'Borrar del servidor' }).click();
  await page.getByRole('button', { name: 'Borrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resultados', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Torneo conectado' })).toBeVisible();
  await expect(ana.getByText('No encontramos ese torneo')).toBeVisible();
  await search();
  await expect(guest.getByRole('alert')).toContainText('No hay ningún torneo');
});

test('torneo de 4: una sola mesa y 3 rondas', async ({ page, browser }) => {
  const { link } = await organize(page, ['Ana', 'Beto', 'Caro', 'Dani']);
  await expect(page.getByText('1 mesa de 4.')).toBeVisible();
  const ana = await phone(browser, link, 'Ana');
  await page.getByRole('button', { name: 'Empezar torneo' }).click();
  for (const round of [1, 2, 3]) {
    if (round > 1) await page.getByRole('button', { name: `Preparar la ronda ${round}` }).click();
    await page.getByRole('button', { name: `Empezar la ronda ${round}` }).click();
    await expect(ana.getByRole('heading', { name: `Ronda ${round} de 3` })).toBeVisible();
    await useThis(ana);
    await ana.getByRole('button', { name: 'Solo anotar el resultado' }).click();
    for (const [i, name] of ['Ana', 'Beto', 'Caro', 'Dani'].entries()) {
      await ana.getByRole('radiogroup', { name: `Puesto de ${name}` }).getByRole('radio', { name: String(i + 1) }).click();
    }
    await ana.getByRole('button', { name: 'Enviar' }).click();
    await expect(ana.getByRole('row').filter({ hasText: 'Ana' }).getByRole('cell').last()).toHaveText(String(5 * round));
  }
  await page.getByRole('button', { name: 'Terminar torneo' }).click();
  await page.getByRole('button', { name: 'Terminar', exact: true }).click();
  await expect(ana.getByText('El torneo terminó. Quedaste en el puesto 1.')).toBeVisible();
});
