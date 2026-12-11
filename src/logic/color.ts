/** Color del jugador al 16 % sobre #17191C (§4). */
export function tintedBackground(hex: string): string {
  const base = [23, 25, 28];
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const mix = c.map((v, i) => Math.round(v * 0.16 + base[i] * 0.84));
  return `rgb(${mix[0]}, ${mix[1]}, ${mix[2]})`;
}
