import { expect, test, type Page } from '@playwright/test';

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

  const zoneA = page.getByRole('button', { name: 'Correr el reloj de Azul' });
  await zoneA.click();
  await expect(page.getByRole('button', { name: 'Pausar el reloj de Azul' })).toBeVisible();
  await expect(page.getByText('Partida', { exact: true })).toBeVisible();

  // Pasar a B: A deja de correr.
  await page.getByRole('button', { name: 'Correr el reloj de Ámbar' }).click();
  await expect(page.getByRole('button', { name: /Pausar el reloj/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'Pausar el reloj de Ámbar' }).click();
  await expect(page.getByText('En pausa')).toBeVisible();

  // −/+ no cambian el reloj.
  await page.getByRole('button', { name: 'Sumar 1 de vida a Azul' }).click();
  await expect(page.getByLabel('Vida de Azul: 41')).toBeVisible();
  await expect(page.getByText('En pausa')).toBeVisible();

  // Mantener presionado: ±10.
  const minus = page.getByRole('button', { name: 'Restar 1 de vida a Azul' });
  await minus.hover();
  await page.mouse.down();
  await page.waitForTimeout(650);
  await page.mouse.up();
  await expect(page.getByLabel('Vida de Azul: 31')).toBeVisible();

  // Panel: veneno y chip.
  await page.getByRole('region', { name: 'Azul' }).getByRole('button', { name: 'Contadores y maná' }).click();
  await page.getByRole('button', { name: 'Sumar 1 de veneno a Azul' }).click();
  await page.getByRole('button', { name: 'Sumar 1 de daño de comandante de Ámbar a Azul' }).click();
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
  await page.getByRole('button', { name: 'Correr el reloj de Azul' }).click();
  await page.waitForTimeout(2200);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Pausar el reloj de Azul' })).toBeVisible();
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
  await page.getByLabel('Vida de Azul: 40').click();
  await expect(page.getByRole('button', { name: 'Pausar el reloj de Azul' })).toBeVisible();
  await page.getByLabel('Vida de Azul: 40').click();
  await expect(page.getByText('En pausa')).toBeVisible();
  // −/+ y "Contadores y maná" no tocan el reloj.
  await page.getByRole('button', { name: 'Sumar 1 de vida a Azul' }).click();
  await expect(page.getByText('En pausa')).toBeVisible();
});

test('distribución arriba y abajo: tocar la zona de chips corre el reloj', async ({ page }) => {
  await page.getByRole('radio', { name: /Arriba y abajo/ }).click();
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  const tile = page.getByRole('region', { name: 'Azul' });
  const box = (await tile.boundingBox())!;
  // Alto, no ancho: la distribución clásica.
  expect(box.height).toBeGreaterThan(box.width);
  const chipsY = (await tile.getByRole('button', { name: 'Contadores y maná' }).boundingBox())!.y - 14;
  await page.mouse.click(box.x + box.width / 2, chipsY);
  await expect(page.getByRole('button', { name: 'Pausar el reloj de Azul' })).toBeVisible();
});

test('a los lados (por defecto): los cuadros se giran hacia los lados largos', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  // Girado 90°: en pantalla el cuadro es alto, pero el texto corre de arriba abajo.
  const box = (await page.getByRole('region', { name: 'Azul' }).boundingBox())!;
  expect(box.height).toBeGreaterThan(box.width);
  const rot = await page.getByRole('region', { name: 'Azul' }).evaluate((el) => getComputedStyle(el.parentElement!).rotate);
  expect(rot).toBe('90deg');
  // Se puede cambiar en plena partida desde el menú.
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.getByRole('radio', { name: /Arriba y abajo/ }).click();
  await expect(page).toHaveURL(/\/mesa$/);
  const rot2 = await page.getByRole('region', { name: 'Azul' }).evaluate((el) => getComputedStyle(el.parentElement!).rotate);
  expect(rot2).toBe('none');
});

test('al cambiar la vida se ve cuánto cambió y se oculta a los 2 s', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  const tile = page.getByRole('region', { name: 'Azul' });
  const plus = page.getByRole('button', { name: 'Sumar 1 de vida a Azul' });
  await plus.click();
  await plus.click();
  await plus.click();
  await page.getByRole('button', { name: 'Restar 1 de vida a Azul' }).click();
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
  await page.getByRole('region', { name: 'Azul' }).getByRole('button', { name: 'Contadores y maná' }).click();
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
    await page.getByLabel('Vida de Azul: 40').click();
    await expect(page.getByRole('button', { name: 'Pausar el reloj de Azul' })).toBeVisible();
    await page.getByRole('region', { name: 'Azul' }).getByText('Azul', { exact: true }).click();
    await expect(page.getByText('En pausa')).toBeVisible();
    await page.getByRole('button', { name: 'Restar 1 de vida a Azul' }).click();
    await expect(page.getByText('En pausa')).toBeVisible();
    await expect(page.getByLabel('Vida de Azul: 39')).toBeVisible();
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

const life = (page: Page, name: string, v: number) => page.getByLabel(`Vida de ${name}: ${v}`, { exact: true });

/** Deja a un jugador en 0 manteniendo presionado (−10 cada medio segundo). */
async function kill(page: Page, name: string) {
  await page.getByRole('button', { name: `Restar 1 de vida a ${name}` }).hover();
  await page.mouse.down();
  await expect(life(page, name, 0)).toBeVisible({ timeout: 10_000 });
  await page.mouse.up();
}

test('deshacer revierte la última racha y dice cuál fue', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  const minus = page.getByRole('button', { name: 'Restar 1 de vida a Azul' });
  await minus.click();
  await minus.click();
  await page.getByRole('button', { name: 'Sumar 1 de vida a Ámbar' }).click();
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect(page.getByText('Deshecho: Ámbar, +1 de vida')).toBeVisible();
  await expect(life(page, 'Ámbar', 40)).toBeVisible();
  await page.getByRole('button', { name: /^Deshacer/ }).click();
  await expect(life(page, 'Azul', 40)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Deshacer' })).toBeDisabled();
});

test('historial de vida y monarca', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await page.getByRole('region', { name: 'Azul' }).getByRole('button', { name: 'Contadores y maná' }).click();
  await expect(page.getByText('La vida no ha cambiado todavía.')).toBeVisible();
  await page.getByRole('button', { name: 'Sumar 1 de daño de comandante de Ámbar a Azul' }).click();
  await expect(page.getByRole('region', { name: 'Historial de vida' }).getByRole('listitem')).toHaveText(/40 → 39−1.*Ámbar.*R1/);
  await page.getByRole('button', { name: 'Monarca' }).click();
  await page.getByRole('button', { name: 'Mesa' }).click();
  // Un toque se lleva la corona, sin tocar el reloj.
  await page.getByRole('button', { name: 'Dar monarca a Ámbar' }).click();
  await expect(page.getByRole('button', { name: 'Ámbar tiene el monarca' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dar monarca a Azul' })).toBeVisible();
  await expect(page.getByText('En pausa')).toBeVisible();
});

test('eliminado: su reloj no corre; al quedar uno se guarda la partida', async ({ page }) => {
  await page.getByRole('radio', { name: '2', exact: true }).click();
  await page.getByRole('radio', { name: '20', exact: true }).click();
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await page.getByRole('button', { name: 'Correr el reloj de Azul' }).click();
  await kill(page, 'Ámbar');
  await expect(page.getByText('Eliminado')).toBeVisible();
  await expect(page.getByText('En pausa')).toBeVisible();
  const sheet = page.getByRole('dialog', { name: 'Ganó Azul' });
  await sheet.getByRole('button', { name: 'Seguir jugando' }).click();
  await life(page, 'Ámbar', 0).click({ force: true });
  await expect(page.getByText('En pausa')).toBeVisible();
  // Se propone de nuevo si revive y vuelve a caer.
  await page.getByRole('button', { name: 'Sumar 1 de vida a Ámbar' }).click();
  await expect(page.getByText('Eliminado')).toHaveCount(0);
  await page.getByRole('button', { name: 'Restar 1 de vida a Ámbar' }).click();
  await sheet.getByRole('button', { name: 'Guardar y terminar' }).click();
  await page.getByRole('button', { name: 'Partidas guardadas' }).click();
  await expect(page.getByRole('heading', { name: 'Ganó Azul' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ganó Azul' })).toBeVisible();
  await page.getByRole('button', { name: /^Borrar la partida/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByText(/Todavía no hay ninguna/)).toBeVisible();
});

test('sorteo de quién empieza, turnos y rondas', async ({ page }) => {
  await page.getByRole('radio', { name: '2', exact: true }).click();
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await page.getByRole('button', { name: '¿Quién empieza?' }).click();
  await expect(page.getByLabel(/^EMPIEZA/)).toHaveCount(1, { timeout: 6000 });
  await page.getByRole('button', { name: 'Correr el reloj de Azul' }).click();
  await expect(page.getByLabel(/^EMPIEZA/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Correr el reloj de Ámbar' }).click();
  await expect(page.getByText('Turno 2')).toBeVisible();
  await expect(page.getByText('Ronda 1')).toBeVisible();
  await page.getByRole('button', { name: 'Correr el reloj de Azul' }).click();
  await expect(page.getByText('Turno 3')).toBeVisible();
  await expect(page.getByText('Ronda 2')).toBeVisible();
});

test('varios dados a la vez muestran la suma', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.getByRole('button', { name: 'Un dado más' }).click();
  await page.getByRole('button', { name: 'Un dado más' }).click();
  await page.getByRole('button', { name: 'Lanzar 3d6', exact: true }).click();
  const label = page.getByText(/^3d6 · \d \+ \d \+ \d = \d+$/);
  await expect(label).toBeVisible({ timeout: 6000 });
  const nums = (await label.textContent())!.split('·')[1].match(/\d+/g)!.map(Number);
  expect(nums[0] + nums[1] + nums[2]).toBe(nums[3]);
});

test('sacudir el teléfono lanza los dados', async ({ page }) => {
  await page.getByRole('button', { name: 'Empezar partida' }).click();
  await page.getByRole('button', { name: 'Menú' }).click();
  await page.getByRole('switch', { name: 'Sacudir el teléfono para lanzar' }).click();
  await page.evaluate(async () => {
    for (let i = 0; i < 4; i++) {
      window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 30, y: 0, z: 0 } }));
      await new Promise((r) => setTimeout(r, 120));
    }
  });
  await expect(page.getByText(/^d20 · \d+$/)).toBeVisible({ timeout: 6000 });
});

test('una partida de la versión anterior sigue, con los nombres nuevos', async ({ page }) => {
  await page.evaluate(() => {
    const p = (id: string, seat: number, name: string, color: string, other: string) => ({
      id, seat, name, color, life: 33, poison: 0, energy: 0, experience: 0, commanderTax: 0,
      mana: { W: 0, U: 0, B: 0, R: 0, G: 0, C: 0 }, commanderDamage: { [other]: 0 }, linkCommanderDamageToLife: true, tokens: [], clockMs: 600000,
    });
    const settings = { playerCount: 2, startingLife: 40, clockMode: 'bank', bankMinutes: 20, perTurnMinutes: 3 };
    localStorage.setItem('pulso', JSON.stringify({
      version: 1,
      state: {
        game: { id: 'g', settings, players: [p('a', 0, 'Jugador 1', '#5B8CFF', 'b'), p('b', 1, 'Ana', '#F0A23B', 'a')], runningPlayerId: null, runningSince: null, lastRunningPlayerId: 'a', elapsedMs: 5000, startedAt: 0 },
        settings, seats: [{ name: 'Jugador 1', color: '#5B8CFF' }, { name: 'Ana', color: '#F0A23B' }],
        dice: { lastDie: 'd6', lastResult: '4', history: [] }, layout: 'sides',
      },
    }));
  });
  await page.goto('/');
  await expect(life(page, 'Azul', 33)).toBeVisible();
  await expect(life(page, 'Ana', 33)).toBeVisible();
  await page.getByRole('button', { name: 'Restar 1 de vida a Ana' }).click();
  await expect(life(page, 'Ana', 32)).toBeVisible();
  await page.getByRole('button', { name: 'Menú' }).click();
  await expect(page.getByText(/^d6 · 4$/)).toBeVisible();
});

test('más colores y tamaño de la vida', async ({ page }) => {
  await page.getByRole('button', { name: 'Editar a Azul' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Color' }).getByRole('radio')).toHaveCount(12);
  await page.getByRole('radio', { name: 'Celeste' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByRole('button', { name: 'Empezar partida' }).click();

  const num = life(page, 'Celeste', 40).locator('span').first();
  const size = () => num.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const pick = async (label: string) => {
    await page.getByRole('button', { name: 'Menú' }).click();
    await page.getByRole('radio', { name: label, exact: true }).click();
    await expect(num).toBeVisible();
    return size();
  };
  const normal = await size();
  const large = await pick('Grande');
  const max = await pick('Máxima');
  expect(large).toBeGreaterThan(normal);
  expect(max).toBeGreaterThan(large);
  await page.reload();
  expect(await size()).toBe(max);
  expect(await pick('Normal')).toBe(normal);
});
