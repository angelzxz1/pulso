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
  await other.getByRole('button', { name: 'Entrar con un código' }).click();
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
