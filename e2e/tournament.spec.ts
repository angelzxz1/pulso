import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
  await page.getByRole('button', { name: 'Torneos' }).click();
  await page.getByRole('button', { name: 'Crear torneo' }).click();
  await page.getByLabel('Nombre del torneo').fill('Martes de Commander');
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
});

const NAMES = ['Ana', 'Beto', 'Caro', 'Dani', 'Eva', 'Fede', 'Gabi', 'Hugo', 'Iris', 'Juan'];

async function add(page: Page, n: number) {
  for (const name of NAMES.slice(0, n)) {
    await page.getByLabel(/^Nombre \(o pega/).fill(name);
    await page.getByRole('button', { name: 'Agregar' }).click();
  }
}

/** Anota los puestos 1, 2, 3… en el orden en que aparecen. */
async function result(page: Page, table: number) {
  await page.getByRole('button', { name: `Anotar el resultado de la mesa ${table}` }).click();
  const sheet = page.getByRole('dialog');
  const rows = sheet.getByRole('radiogroup');
  for (let i = 0; i < (await rows.count()); i++) await rows.nth(i).getByRole('radio', { name: String(i + 1), exact: true }).click();
  await sheet.getByRole('button', { name: 'Guardar' }).click();
  await expect(sheet).toBeHidden();
}

test('torneo de 10: mesas de 4, 3 y 3, dos rondas, tabla y exportar', async ({ page }) => {
  await add(page, 10);
  await expect(page.getByText('1 mesa de 4 y 2 de 3.')).toBeVisible();
  await page.getByRole('button', { name: 'Restar a Rondas' }).click();
  await page.getByRole('button', { name: 'Empezar torneo' }).click();

  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(page.getByRole('article', { name: 'Mesa 1' })).toContainText('4 jugadores · 13 min');
  await expect(page.getByRole('article', { name: 'Mesa 2' })).toContainText('3 jugadores · 15 min');
  await page.getByRole('button', { name: 'Empezar la ronda 1' }).click();
  await result(page, 1);
  await page.getByRole('radio', { name: 'Tabla' }).click();
  await expect(page.getByText('Tabla provisional: faltan 2 mesas')).toBeVisible();
  await page.getByRole('radio', { name: 'Rondas' }).click();
  await result(page, 2);
  await result(page, 3);

  // Segunda ronda: los 3 ganadores (5 puntos) van juntos a la primera mesa.
  await page.getByRole('button', { name: 'Preparar la ronda 2' }).click();
  await expect(page.getByRole('article', { name: 'Mesa 1' }).getByText('5 pts')).toHaveCount(3);
  await page.getByRole('button', { name: 'Empezar la ronda 2' }).click();
  for (const i of [1, 2, 3]) await result(page, i);

  await page.reload();
  await page.getByRole('button', { name: 'Terminar torneo' }).click();
  await page.getByRole('button', { name: 'Terminar', exact: true }).click();
  await expect(page.getByText('Resultado final.')).toBeVisible();
  await expect(page.locator('tbody tr').first().getByRole('cell').last()).toHaveText('10');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Tabla general' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^Martes-de-Commander-[2-9A-Z]{4}-[2-9A-Z]{4}-tabla\.csv$/);
  const csv = readFileSync((await file.path())!, 'utf8');
  expect(csv).toContain('Jugador');
  expect(csv.trim().split('\r\n')).toHaveLength(11);
});

test('mover, intercambiar y retirar jugadores; combo; corregir un resultado', async ({ page }) => {
  await add(page, 7);
  await page.getByRole('button', { name: 'Empezar torneo' }).click();
  const one = page.getByRole('article', { name: 'Mesa 1' });
  const two = page.getByRole('article', { name: 'Mesa 2' });
  const who = one.getByRole('button').first();
  const name = (await who.textContent())!;
  await who.click();
  await page.getByRole('button', { name: 'Mover a la mesa 2' }).click();
  await expect(two).toContainText(name);
  await expect(two).toContainText('4 jugadores');

  const other = (await one.getByRole('button').first().textContent())!;
  await two.getByRole('button', { name: `Cambiar a ${name}` }).click();
  await page.getByRole('button', { name: `Cambiar por ${other}` }).click();
  await expect(one).toContainText(name);
  await expect(two).toContainText(other);

  await one.getByRole('button', { name: `Cambiar a ${name}` }).click();
  await page.getByRole('button', { name: 'Retirar del torneo' }).click();
  await expect(one).toContainText('2 jugadores');
  await page.getByRole('button', { name: 'Volver a repartir las mesas' }).click();
  await expect(one).toContainText('3 jugadores');

  await page.getByRole('button', { name: 'Empezar la ronda 1' }).click();
  await page.getByRole('button', { name: 'Anotar el resultado de la mesa 1' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: 'Guardar' })).toBeDisabled();
  await sheet.getByRole('radiogroup').first().getByRole('radio', { name: '1' }).click();
  await sheet.getByRole('button', { name: /eliminó a todos a la vez/ }).click();
  await sheet.getByRole('button', { name: 'Guardar' }).click();
  const played = page.getByRole('article', { name: 'Ronda 1, mesa 1' });
  await expect(played.getByText('5 pts')).toHaveCount(1);
  await expect(played.getByText('2 pts')).toHaveCount(2);

  await page.getByRole('button', { name: 'Corregir el resultado de la mesa 1' }).click();
  await sheet.getByRole('radiogroup').nth(1).getByRole('radio', { name: '3' }).click();
  await sheet.getByRole('button', { name: 'Guardar' }).click();
  await expect(played.getByText('1 pt')).toHaveCount(1);

  await page.getByRole('radio', { name: 'Jugadores' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('Retirado');
});

test('pegar una lista, nombres repetidos y reglas que se recuerdan', async ({ page }) => {
  await page.getByLabel(/^Nombre \(o pega/).evaluate((el) => {
    const data = new DataTransfer();
    data.setData('text', 'Ana\nBeto\r\nana\nCaro\n');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await page.getByLabel(/^Nombre \(o pega/).fill('BETO');
  await expect(page.getByText('Ese nombre ya está en la lista')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Agregar' })).toBeDisabled();
  await page.getByRole('button', { name: 'Sumar a 1.º puesto' }).click();
  await expect(page.getByText('6 pts')).toBeVisible();

  await page.getByRole('button', { name: 'Torneos' }).click();
  await page.getByRole('button', { name: 'Crear torneo' }).click();
  await page.getByLabel('Nombre del torneo').fill('Otro');
  await page.getByRole('button', { name: 'Crear', exact: true }).click();
  await expect(page.getByText('6 pts')).toBeVisible();
});
