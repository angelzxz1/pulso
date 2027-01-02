import { chromium, devices, expect, test, type Page } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { encode } from 'uqr';

/** Cámara simulada de Chromium que enfoca un QR algo girado y descentrado. */
function video(text: string): string {
  const [W, H] = [640, 480];
  const { size, data } = encode(text, { ecc: 'M', border: 3 });
  const y = Buffer.alloc(W * H, 90);
  const [sin, cos] = [Math.sin(0.2), Math.cos(0.2)];
  const px = 260 / size;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const [dx, dy] = [i - 350, j - 230];
    const [col, row] = [Math.floor((dx * cos + dy * sin) / px + size / 2), Math.floor((dy * cos - dx * sin) / px + size / 2)];
    if (row >= 0 && col >= 0 && row < size && col < size) y[j * W + i] = data[row][col] ? 45 : 205;
  }
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc((W * H) / 2, 128)]);
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'pulso-qr-')), 'qr.y4m');
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`), frame, frame]));
  return file;
}
/** Un teléfono cuya cámara ve ese QR, con el lector abierto. */
async function scan(text: string, baseURL: string, run: (page: Page) => Promise<void>) {
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video(text)}`],
  });
  try {
    const page = await browser.newPage({ ...devices['Pixel 7'], baseURL });
    await page.goto('/torneos');
    await page.getByRole('button', { name: 'Leer código QR' }).click();
    await run(page);
  } finally {
    await browser.close();
  }
}

test.describe('lector de QR', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Solo Chromium simula la cámara');

  test('entra al torneo y apaga la cámara', async ({ baseURL }) => {
    await scan('https://pulsotracker.com/entrar/K7MQ2XRD#ABC234', baseURL!, async (page) => {
      await expect(page).toHaveURL(/\/entrar\/K7MQ2XRD$/);
      const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('pulso-torneos')!).state.joined.K7MQ2XRD.key);
      expect(saved).toBe('ABC234');
      await expect(page.locator('video')).toHaveCount(0);
    });
  });

  test('abre una liga', async ({ baseURL }) => {
    await scan('https://pulsotracker.com/liga/K7MQ-2XRD', baseURL!, (page) => expect(page).toHaveURL(/\/liga\/K7MQ2XRD$/));
  });

  test('un QR ajeno no abre nada y lo dice', async ({ baseURL }) => {
    await scan('https://example.com/entrar-gratis', baseURL!, async (page) => {
      await expect(page.getByText('Ese QR no es de Pulso.')).toBeVisible();
      await expect(page).toHaveURL(/\/torneos$/);
    });
  });
});

test('sin cámara ofrece escribir el código', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => Promise.reject(new DOMException('no', 'NotAllowedError')) } });
  });
  await page.goto('/torneos');
  await page.getByRole('button', { name: 'Leer código QR' }).click();
  await expect(page.getByText(/no tiene permiso para usar la cámara/)).toBeVisible();
  await page.getByRole('button', { name: 'Escribir el código' }).click();
  await expect(page.getByLabel('Código del torneo o la liga')).toBeVisible();
});
