import { tintedBackground } from '../logic/color';
import { tableLayout, type LayoutStyle } from '../logic/layout';
import { SeatGrid } from './SeatGrid';
import s from './LayoutPicker.module.css';

const OPTIONS: { value: LayoutStyle; label: string; help: string }[] = [
  { value: 'sides', label: 'A los lados', help: 'Cuadros anchos, hacia los lados largos' },
  { value: 'rows', label: 'Arriba y abajo', help: 'Dos filas enfrentadas' },
];

/** Elegir la distribución de la mesa, con una vista previa de cada una. */
export function LayoutPicker(props: { colors: string[]; value: LayoutStyle; onChange: (v: LayoutStyle) => void }) {
  const n = props.colors.length;
  return (
    <div className={s.options} role="radiogroup" aria-label="Distribución">
      {OPTIONS.map((o) => (
        <button key={o.value} role="radio" aria-checked={o.value === props.value} className={s.option} onClick={() => props.onChange(o.value)}>
          <span className={s.phone} aria-hidden="true">
            <SeatGrid
              className={s.grid}
              layout={tableLayout(n, false, o.value)}
              hub={<span className={s.hub} />}
              renderSeat={(c) => (
                <span className={s.mini} style={{ background: tintedBackground(props.colors[c.seat]), borderColor: props.colors[c.seat] }}>
                  <span className={s.num}>{c.seat + 1}</span>
                </span>
              )}
            />
          </span>
          <span className={s.label}>{o.label}</span>
          <span className={s.help}>{o.help}</span>
        </button>
      ))}
    </div>
  );
}
