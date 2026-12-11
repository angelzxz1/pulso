import { useLayoutEffect, useRef, useState } from 'react';
import s from './PlayerTile/PlayerTile.module.css';

const GAP = 6;

/** Una sola línea de alto fijo; si no caben, el último chip es "+N" (§7.2). */
export function Chips({ chips, className }: { chips: string[]; className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(chips.length);
  const key = chips.join('|');

  useLayoutEffect(() => {
    const el = wrap.current;
    const m = measure.current;
    if (!el || !m) return;
    const compute = () => {
      const avail = el.clientWidth;
      const widths = Array.from(m.children).map((c) => (c as HTMLElement).offsetWidth);
      const plusW = widths.pop() ?? 0;
      const total = widths.reduce((a, w) => a + w, 0) + GAP * Math.max(0, widths.length - 1);
      if (total <= avail) return setVisible(widths.length);
      let used = plusW;
      let k = 0;
      while (k < widths.length && used + GAP + widths[k] <= avail) {
        used += GAP + widths[k];
        k++;
      }
      setVisible(k);
    };
    compute();
    const ro = new ResizeObserver(compute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [key]);

  const shown = chips.slice(0, visible);
  const hidden = chips.length - shown.length;

  return (
    <div ref={wrap} className={`${s.chips} ${className ?? ''}`} aria-label={chips.length ? chips.join(', ') : undefined}>
      {shown.map((c) => (
        <span key={c} className={s.chip} aria-hidden="true">{c}</span>
      ))}
      {hidden > 0 && <span className={s.chip} aria-hidden="true">+{hidden}</span>}
      <div ref={measure} className={s.chipMeasure} aria-hidden="true">
        {chips.map((c) => <span key={c} className={s.chip}>{c}</span>)}
        <span className={s.chip}>+{chips.length}</span>
      </div>
    </div>
  );
}
