/** Fuerza (m/s², sin contar la gravedad) que cuenta como sacudón. */
const JOLT = 11;
const JOLTS = 3;
const WINDOW_MS = 900;
const MIN_GAP_MS = 70;
const COOLDOWN_MS = 1500;
const GRAVITY = 9.81;

/** Avisa cuando hay varios sacudones seguidos; un solo golpe en la mesa no cuenta. */
export function shakeDetector(): (x: number, y: number, z: number, now: number) => boolean {
  let jolts: number[] = [];
  let quietUntil = -Infinity;
  return (x, y, z, now) => {
    if (now < quietUntil || Math.abs(Math.hypot(x, y, z) - GRAVITY) < JOLT) return false;
    jolts = jolts.filter((t) => now - t < WINDOW_MS);
    if (jolts.length && now - jolts[jolts.length - 1] < MIN_GAP_MS) return false;
    jolts.push(now);
    if (jolts.length < JOLTS) return false;
    jolts = [];
    quietUntil = now + COOLDOWN_MS;
    return true;
  };
}
