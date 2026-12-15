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
  await page.getByRole('region', { name: 'Jugador 1' }).getByRole('button', { name: 'Contadores y maná' }).click();
  await page.getByRole('button', { name: 'Sumar 1 de veneno a Jugador 1' }).click();
  await page.getByRole('button', { name: 'Sumar 1 de daño de comandante de Jugador 2 a Jugador 1' }).click();
  // La vida del encabezado lleva al lado el cambio reciente ("−1").
  await expect(page.locator('main').getByText(/^(?:[+−]\d+)?30$/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Mesa' }).click();
  await expect(page.getByText('VEN 1').first()).toBeVisible();
  await expect(page.getByText('CMD 1').first()).toBeVisible();

  // Dados.
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.getByRole('button', { name: 'Lanzar d20', exact: true }).click();
  await page.waitForTimeout(1600);
  await page.getByRole('button', { name: 'Lanzar d6', exact: true }).click();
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

test('tocar cualquier parte del cuadro corre o pausa el reloj (teléfono, a los lados)', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  // La vida no es un botón: el toque llega al cuadro.
  await page.getByLabel('Vida de Jugador 1: 40').click();
  await expect(page.getByRole('button', { name: 'Pausar el reloj de Jugador 1' })).toBeVisible();
  await page.getByLabel('Vida de Jugador 1: 40').click();
  await expect(page.getByText('En pausa')).toBeVisible();
  // −/+ y "Contadores y maná" no tocan el reloj.
  await page.getByRole('button', { name: 'Sumar 1 de vida a Jugador 1' }).click();
  await expect(page.getByText('En pausa')).toBeVisible();
});

test('distribución arriba y abajo: tocar la zona de chips corre el reloj', async ({ page }) => {
  await page.getByRole('radio', { name: /Arriba y abajo/ }).click();
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  const tile = page.getByRole('region', { name: 'Jugador 1' });
  const box = (await tile.boundingBox())!;
  // Alto, no ancho: la distribución clásica.
  expect(box.height).toBeGreaterThan(box.width);
  const chipsY = (await tile.getByRole('button', { name: 'Contadores y maná' }).boundingBox())!.y - 14;
  await page.mouse.click(box.x + box.width / 2, chipsY);
  await expect(page.getByRole('button', { name: 'Pausar el reloj de Jugador 1' })).toBeVisible();
});

test('a los lados (por defecto): los cuadros se giran hacia los lados largos', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  // Girado 90°: en pantalla el cuadro es alto, pero el texto corre de arriba abajo.
  const box = (await page.getByRole('region', { name: 'Jugador 1' }).boundingBox())!;
  expect(box.height).toBeGreaterThan(box.width);
  const rot = await page.getByRole('region', { name: 'Jugador 1' }).evaluate((el) => getComputedStyle(el.parentElement!).rotate);
  expect(rot).toBe('90deg');
  // Se puede cambiar en plena partida desde el menú.
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.getByRole('radio', { name: /Arriba y abajo/ }).click();
  await expect(page).toHaveURL(/\/mesa$/);
  const rot2 = await page.getByRole('region', { name: 'Jugador 1' }).evaluate((el) => getComputedStyle(el.parentElement!).rotate);
  expect(rot2).toBe('none');
});

test('al cambiar la vida se ve cuánto cambió y se oculta a los 2 s', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  const tile = page.getByRole('region', { name: 'Jugador 1' });
  const plus = page.getByRole('button', { name: 'Sumar 1 de vida a Jugador 1' });
  await plus.click();
  await plus.click();
  await plus.click();
  await page.getByRole('button', { name: 'Restar 1 de vida a Jugador 1' }).click();
  const delta = tile.getByText('+2', { exact: true });
  await expect(delta).toHaveCSS('opacity', '1');
  await expect(delta).toHaveCSS('opacity', '0', { timeout: 4000 });
  // Una racha nueva empieza de cero.
  await plus.click();
  await expect(tile.getByText('+1', { exact: true })).toHaveCSS('opacity', '1');
});

test('el tiempo se cambia de 1 en 1, y de 5 en 5 al mantener; no hay bono', async ({ page }) => {
  await expect(page.getByText('Bono al recibir turno')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sumar a Por jugador' }).click();
  await expect(page.getByText('21 min')).toBeVisible();
  await page.getByRole('button', { name: 'Restar a Por jugador' }).click();
  await expect(page.getByText('20 min')).toBeVisible();
  await page.getByRole('button', { name: 'Sumar a Por jugador' }).hover();
  await page.mouse.down();
  await page.waitForTimeout(1200); // 500 ms y 1000 ms: dos pasos de 5
  await page.mouse.up();
  await expect(page.getByText('30 min')).toBeVisible();
});

test('el botón para volver a la mesa siempre está visible en el panel', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await page.getByRole('region', { name: 'Jugador 1' }).getByRole('button', { name: 'Contadores y maná' }).click();
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(200);
  const back = page.getByRole('button', { name: 'Mesa' });
  await expect(back).toBeInViewport();
  await back.click();
  await expect(page).toHaveURL(/\/mesa$/);
});

test.describe('tablet', () => {
  test.use({ viewport: { width: 1180, height: 820 } });
  test('tocar la vida o el nombre corre o pausa el reloj', async ({ page }) => {
    await page.getByRole('button', { name: 'Empezar partida' }).click();
    await page.getByLabel('Vida de Jugador 1: 40').click();
    await expect(page.getByRole('button', { name: 'Pausar el reloj de Jugador 1' })).toBeVisible();
    await page.getByRole('region', { name: 'Jugador 1' }).getByText('Jugador 1', { exact: true }).click();
    await expect(page.getByText('En pausa')).toBeVisible();
    await page.getByRole('button', { name: 'Restar 1 de vida a Jugador 1' }).click();
    await expect(page.getByText('En pausa')).toBeVisible();
    await expect(page.getByLabel('Vida de Jugador 1: 39')).toBeVisible();
  });
});

test('la política de privacidad está publicada', async ({ page }) => {
  await page.goto('/privacidad.html');
  await expect(page.getByRole('heading', { name: 'Política de privacidad de Pulso' })).toBeVisible();
  await expect(page.getByText('Pulso no recoge, no envía y no comparte ningún dato personal.')).toBeVisible();
});

test('tocar la mesa de los dados vuelve a lanzar el último', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.getByRole('button', { name: 'Lanzar d6', exact: true }).click();
  await page.waitForTimeout(1600);
  await page.getByRole('button', { name: 'Lanzar d6 otra vez' }).click();
  await page.waitForTimeout(1600);
  await expect(page.getByText(/Antes: d6: \d/)).toBeVisible();
  await expect(page.getByText('Los dados en 3D no están disponibles', { exact: false })).toHaveCount(0);
});

test('sin WebGL avisa y usa los dados planos', async ({ page }) => {
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error: simular un navegador sin WebGL
    HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
      return type.startsWith('webgl') ? null : orig.call(this, type, ...(rest as []));
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await page.getByRole('button', { name: 'Menú' }).click();
  await expect(page.getByText(/Los dados en 3D no están disponibles: este navegador no tiene WebGL/)).toBeVisible();
  await page.getByRole('button', { name: 'Lanzar d20', exact: true }).click();
  await page.waitForTimeout(1600);
  await expect(page.getByText(/^d20 · \d+$/)).toBeVisible();
});
