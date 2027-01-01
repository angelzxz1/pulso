let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null; // sin Web Audio
  }
}

/** Los navegadores solo dejan sonar después de un toque: se prepara el audio en cada uno. */
export function unlockSound(): void {
  audio();
}

/** Un tono corto al quedar 1 minuto; tres más graves al llegar a 0. */
export function playAlert(kind: 'minute' | 'zero'): void {
  const a = audio();
  if (!a) return;
  const notes = kind === 'minute' ? [880, 1175] : [660, 660, 440];
  notes.forEach((hz, i) => {
    const t = a.currentTime + i * 0.22;
    const osc = a.createOscillator();
    const gain = a.createGain();
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    osc.connect(gain).connect(a.destination);
    osc.start(t);
    osc.stop(t + 0.21);
  });
}
