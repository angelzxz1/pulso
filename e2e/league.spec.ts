import { expect, test, type Browser, type Page } from '@playwright/test';

/** Ligas, con varios teléfonos contra el servidor local (`server/`). */

test.describe.configure({ timeout: 60_000 });

async function createLeague(page: Page, name: string) {
  await page.goto('/torneos');
  await page.getByRole('button', { name: 'Crear liga' }).click();
  await page.getByLabel('Nombre de la liga').fill(name);
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  return page.url().split('/').pop()!;
}

/** Desde la liga, crea un torneo de una mesa y una ronda, y lo termina con ese orden de llegada. */
async function playDate(page: Page, name: string, players: string[]) {
  await page.getByRole('radio', { name: 'Torneos', exact: true }).click();
  await page.getByRole('button', { name: 'Sumar un torneo' }).click();
  await page.getByLabel('Torneo nuevo').fill(name);
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  await page.getByLabel(/^Nombre \(o pega/).fill(players.join(','));
  await page.getByRole('button', { name: 'Agregar' }).click();
  await expect(page.getByText(/^Se suma a .* al terminar\.$/)).toBeVisible();
  await finish(page, players);
}

async function finish(page: Page, players: string[]) {
  await page.getByRole('button', { name: 'Empezar torneo' }).click();
  await page.getByRole('button', { name: 'Empezar la ronda 1' }).click();
  await page.getByRole('button', { name: 'Anotar el resultado de la mesa 1' }).click();
  await places(page, players);
  await page.getByRole('button', { name: 'Terminar torneo' }).click();
  await page.getByRole('button', { name: 'Terminar', exact: true }).click();
}

async function places(page: Page, players: string[]) {
  for (const [i, p] of players.entries()) await page.getByRole('radiogroup', { name: new RegExp(p) }).getByRole('radio').nth(i).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar' }).click();
}

const rows = async (page: Page) => (await page.locator('tbody tr').allTextContents()).map((x) => x.trim());
const phone = async (browser: Browser) => (await browser.newContext()).newPage();

test('liga con dos organizadores, tabla pública, nombres unidos y permisos', async ({ page, browser }) => {
  const id = await createLeague(page, 'Liga de prueba');
  await playDate(page, 'Fecha 1', ['Ana', 'Beto', 'Caro', 'Dani']);
  await expect(page.getByText('Sumado a Liga de prueba.')).toBeVisible();

  // Otra persona entra con el código para sumar torneos.
  await page.goto(`/liga/${id}`);
  await page.getByRole('button', { name: 'Compartir' }).click();
  await page.getByRole('radio', { name: 'Sumar torneos', exact: true }).click();
  const code = (await page.getByRole('img', { name: /para sumar torneos/ }).getAttribute('aria-label'))!.split(': ')[1].replaceAll('-', '');
  await page.getByRole('button', { name: 'Cerrar' }).click();
  const helper = await phone(browser);
  await helper.goto(`/liga/${id}#${code.slice(8)}`);
  await expect(helper.getByText('Puedes sumar torneos')).toBeVisible();
  expect(helper.url()).not.toContain('#');
  await playDate(helper, 'Fecha 2', ['Alberto', 'Ana', 'Dani']);
  await expect(helper.getByText('Sumado a Liga de prueba.')).toBeVisible();

  // Solo puede quitar el suyo y no ve las reglas para cambiarlas.
  await helper.goto(`/liga/${id}`);
  await helper.getByRole('radio', { name: 'Torneos', exact: true }).click();
  await expect(helper.getByRole('button', { name: 'Quitar Fecha 2 de la liga' })).toBeVisible();
  await expect(helper.getByRole('button', { name: 'Quitar Fecha 1 de la liga' })).toHaveCount(0);
  await helper.getByRole('radio', { name: 'Reglas', exact: true }).click();
  await expect(helper.getByText('Cuentan todos los torneos.')).toBeVisible();
  await expect(helper.getByRole('button', { name: 'Guardado' })).toHaveCount(0);

  // Quien la creó une "Alberto" con "Beto".
  await page.reload();
  await expect.poll(() => rows(page)).toEqual(['1Ana27', '2Alberto15', '3Beto12', '4Caro11', '4Dani21']);
  await page.getByRole('button', { name: 'Alberto' }).click();
  await page.getByText('Cambiar el nombre o unirlo con otro').click();
  await page.getByLabel('Nombre en la liga').fill('Ana');
  await expect(page.getByText(/no pueden ser la misma persona/)).toBeVisible();
  await page.getByLabel('Nombre en la liga').fill('Beto');
  await page.getByRole('button', { name: 'Unir', exact: true }).click();
  await expect.poll(() => rows(page)).toEqual(['1Ana27', '1Beto27', '3Caro11', '3Dani21']);

  // Puntos fijos por puesto y solo el mejor resultado.
  await page.getByRole('radio', { name: 'Reglas', exact: true }).click();
  await page.getByText('Puntos fijos según el puesto final').click();
  await page.getByRole('button', { name: 'Sumar a Torneos que cuentan' }).click();
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('button', { name: 'Guardado' })).toBeVisible();
  await page.getByRole('radio', { name: 'Tabla', exact: true }).click();
  await expect.poll(() => rows(page)).toEqual(['1Ana210', '1Beto210', '3Caro15', '3Dani25']);

  // Cualquiera la mira por su ID desde el buscador, sin ver el nombre corregido.
  const guest = await phone(browser);
  await guest.goto(`/resultados/${id}`);
  await expect(guest).toHaveURL(new RegExp(`/liga/${id}$`));
  await expect(guest.getByText('Solo lectura')).toBeVisible();
  await expect(guest.getByText('Alberto')).toHaveCount(0);
  await guest.getByRole('button', { name: 'Guardar' }).click();
  await guest.goto('/torneos');
  await expect(guest.getByText('Liga de prueba')).toBeVisible();

  // Oculta: el público ya no la ve; quienes organizan sí.
  await page.getByRole('button', { name: 'Compartir' }).click();
  await page.getByText('Privacidad', { exact: true }).click();
  await page.getByRole('switch').click();
  await expect(page.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  const late = await phone(browser);
  await late.goto(`/liga/${id}`);
  await expect(late.getByText('Quien organiza la liga la ocultó.')).toBeVisible();

  // Un código cambiado deja de servir.
  await page.getByRole('radio', { name: 'Sumar torneos', exact: true }).click();
  await page.getByRole('button', { name: 'Cambiar este código' }).click();
  await page.getByRole('button', { name: 'Cambiar', exact: true }).click();
  await expect(page.getByRole('dialog', { name: /Cambiar el código/ })).toHaveCount(0);
  await expect(async () => {
    await late.goto('/torneos');
    await late.goto(`/liga/${id}#${code.slice(8)}`);
    await expect(late.getByText(/código de la liga ya no sirve|la ocultó/).first()).toBeVisible({ timeout: 2000 });
  }).toPass();

  // Borrarla la quita para todos.
  await page.getByRole('button', { name: 'Borrar la liga' }).click();
  await page.getByRole('button', { name: 'Borrar', exact: true }).click();
  await expect(page).toHaveURL(/\/torneos$/);
  await late.goto(`/liga/${id}`);
  await expect(late.getByText('No encontramos esa liga.')).toBeVisible();
});

test('mesa final jugada como torneo, y se recupera en otro teléfono', async ({ page, browser }) => {
  const id = await createLeague(page, 'Liga con final');
  await page.getByRole('radio', { name: 'Reglas', exact: true }).click();
  await page.getByText('Los mejores juegan una mesa final').click();
  await page.getByRole('button', { name: 'Restar a Jugadores en la final' }).click();
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByRole('button', { name: 'Guardado' })).toBeVisible();
  await playDate(page, 'Única', ['Ana', 'Beto', 'Caro', 'Dani']);
  await expect(page.getByText('Sumado a Liga con final.')).toBeVisible();

  await page.goto(`/liga/${id}`);
  await page.getByRole('button', { name: 'Jugar la mesa final' }).click();
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(3);
  await page.getByRole('button', { name: 'Jugarla con el reloj de Pulso' }).click();
  await expect(page.getByText(/^Mesa final de Liga con final/)).toBeVisible();
  await finish(page, ['Caro', 'Ana', 'Beto']);
  await expect(page.getByText('Final de Liga con final: resultado enviado.')).toBeVisible();
  await page.goto(`/liga/${id}`);
  await expect(page.getByText('Ganó la liga: Caro')).toBeVisible();

  await page.getByRole('button', { name: 'Compartir' }).click();
  await page.getByText('Código privado de la liga').click();
  const secret = (await page.getByText(/^[2-9A-Z]{4}-[2-9A-Z]{4}(-[2-9A-Z]{5}){4}$/).textContent())!;
  const other = await phone(browser);
  await other.goto('/torneos');
  await other.getByRole('button', { name: 'Leer código QR' }).click();
  await other.getByRole('button', { name: 'Escribir el código' }).click();
  await other.getByLabel('Código del torneo o la liga').fill(secret.toLowerCase());
  await other.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(other.getByText('La organizas tú')).toBeVisible();
  await other.getByRole('button', { name: 'Reabrir la liga' }).click();
  await other.getByRole('button', { name: 'Reabrir', exact: true }).click();
  await expect(other.getByText('Ganó la liga')).toHaveCount(0);
  await expect(other.getByRole('button', { name: 'Jugar la mesa final' })).toBeVisible();
});

test('sin conexión, el torneo terminado se envía a la liga al volver', async ({ page, context }) => {
  const id = await createLeague(page, 'Liga sin señal');
  await context.route(`**/l/${id}`, (r) => r.abort());
  await playDate(page, 'Fecha', ['Ana', 'Beto']);
  await expect(page.getByText(/^Enviando a Liga sin señal/)).toBeVisible();
  await context.unroute(`**/l/${id}`);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByText('Sumado a Liga sin señal.')).toBeVisible();

  // Una corrección posterior también llega.
  await page.getByRole('radio', { name: 'Rondas', exact: true }).click();
  await page.getByRole('button', { name: 'Reabrir el torneo' }).click();
  await page.getByRole('button', { name: 'Corregir el resultado de la mesa 1' }).click();
  await places(page, ['Beto', 'Ana']);
  await page.getByRole('button', { name: 'Terminar torneo' }).click();
  await page.getByRole('button', { name: 'Terminar', exact: true }).click();
  await expect(page.getByText('Sumado a Liga sin señal.')).toBeVisible();
  await page.goto(`/liga/${id}`);
  await expect.poll(() => rows(page)).toEqual(['1Beto15', '2Ana12']);
});
