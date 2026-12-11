import { Capacitor } from '@capacitor/core';
import { Haptics } from '@capacitor/haptics';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { ScreenOrientation } from '@capacitor/screen-orientation';

export const isNative = Capacitor.isNativePlatform();

export function vibrateOnce(): void {
  if (isNative) {
    Haptics.vibrate({ duration: 300 }).catch(() => {});
  } else if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    navigator.vibrate(300);
  }
}

let webLock: WakeLockSentinel | null = null;
let wantAwake = false;

async function requestWebLock() {
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  try {
    webLock = await navigator.wakeLock.request('screen');
    webLock.addEventListener('release', () => (webLock = null));
  } catch {
    /* sin permiso o no soportado */
  }
}

if (typeof document !== 'undefined') {
  // El navegador suelta el wake lock al ocultar la pestaña: se vuelve a pedir al volver.
  document.addEventListener('visibilitychange', () => {
    if (wantAwake && !isNative && !webLock) requestWebLock();
  });
}

export async function keepAwake(on: boolean): Promise<void> {
  wantAwake = on;
  if (isNative) {
    await (on ? KeepAwake.keepAwake() : KeepAwake.allowSleep()).catch(() => {});
    return;
  }
  if (on) {
    if (!webLock) await requestWebLock();
  } else if (webLock) {
    await webLock.release().catch(() => {});
    webLock = null;
  }
}

/** Teléfono: vertical. Tablet (lado corto ≥ 700 px): horizontal. */
export async function lockOrientation(): Promise<void> {
  const shortSide = Math.min(screen.width, screen.height);
  const orientation = shortSide >= 700 ? 'landscape' : 'portrait';
  try {
    if (isNative) await ScreenOrientation.lock({ orientation });
    else await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.(orientation);
  } catch {
    /* en web solo funciona en pantalla completa o instalada */
  }
}
