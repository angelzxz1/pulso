import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/');
});

test('flujo principal: nueva partida, reloj, vida, panel y dados', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Nueva partida' })).toBeVisible();
  await page.getByRole('button', { name: 'Empezar partida' }).click();

  // Al empezar no corre ningún reloj.
  await expect(page.getByText('En pausa')).toBeVisible();

  const zoneA = page.getByRole('button', { name: 'Correr el reloj de Jugador 1' });
  await zoneA.click();
  await expect(page.getByRole('button', { name: 'Pausar el reloj de Jugador 1' })).toBeVisible();
  await expect(page.getByText('Partida', { exact: true })).toBeVisible();

  // Pasar a B: A deja de correr.
  await page.getByRole('button', { name: 'Correr el reloj de Jugador 2' }).click();
  await expect(page.getByRole('button', { name: /Pausar el reloj/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Pausar el reloj de Jugador 2' }).click();
  await expect(page.getByText('En pausa')).toBeVisible();

  // −/+ no cambian el reloj.
  await page.getByRole('button', { name: 'Sumar 1 de vida a Jugador 1' }).click();
  await expect(page.getByLabel('Vida de Jugador 1: 41')).toBeVisible();
  await expect(page.getByText('En pausa')).toBeVisible();

  // Mantener presionado: ±10.
  const minus = page.getByRole('button', { name: 'Restar 1 de vida a Jugador 1' });
  await minus.hover();
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect(page.getByLabel('Vida de Jugador 1: 31')).toBeVisible();

  // Panel: veneno y chip.
  await page.getByRole('button', { name: 'Contadores y maná' }).nth(2).click();
  await page.getByRole('button', { name: 'Sumar 1 de veneno a Jugador 1' }).click();
  await page.getByRole('button', { name: 'Sumar 1 de daño de comandante de Jugador 2 a Jugador 1' }).click();
  await expect(page.locator('main').getByText('30', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Mesa' }).click();
  await expect(page.getByText('VEN 1').first()).toBeVisible();
  await expect(page.getByText('CMD 1').first()).toBeVisible();

  // Dados.
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.getByRole('button', { name: 'Lanzar d20' }).click();
  await page.waitForTimeout(1600);
  await page.getByRole('button', { name: 'Lanzar d6' }).click();
  await page.waitForTimeout(1600);
  await expect(page.getByText(/Antes: d20: \d+/)).toBeVisible();
});

test('recargar conserva la partida y el tiempo transcurrido', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await page.getByRole('button', { name: 'Correr el reloj de Jugador 1' }).click();
  await page.waitForTimeout(2200);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Pausar el reloj de Jugador 1' })).toBeVisible();
  await expect(page.getByText(/^0:00:0[2-9]$/)).toBeVisible();
});

test('no existen controles de turno', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  for (const t of ['Pasar turno', 'Pausa', 'Su turno', 'Respondiendo', 'En espera']) {
    await expect(page.getByText(t, { exact: true })).toHaveCount(0);
  }
});
