import { parseTarget, targetPath } from '../logic/league';

/** Ruta de la app para un enlace de pulsotracker.com; null si no es uno que la app abra. */
export function linkPath(url: string): string | null {
  let host: string;
  try {
    host = new URL(url).host;
  } catch {
    return null;
  }
  if (host !== 'pulsotracker.com') return null;
  const target = parseTarget(url);
  return target && targetPath(target);
}
