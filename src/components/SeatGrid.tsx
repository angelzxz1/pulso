import type { CSSProperties, ReactNode } from 'react';
import type { Cell, TableLayout } from '../logic/layout';
import s from './SeatGrid.module.css';

/**
 * Coloca los asientos en la cuadrícula de la distribución y gira cada uno hacia su lado.
 * Lo usan la mesa y las vistas previas del selector de distribución.
 */
export function SeatGrid(props: {
  layout: TableLayout;
  renderSeat: (cell: Cell) => ReactNode;
  hub: ReactNode;
  className?: string;
}) {
  const { layout } = props;
  const style: CSSProperties = {
    gridTemplateAreas: layout.areas.map((a) => `"${a}"`).join(' '),
    gridTemplateRows: layout.rows.join(' '),
    gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
  };
  return (
    <div className={`${s.grid} ${props.className ?? ''}`} style={style}>
      {layout.cells.map((c) => (
        <div key={c.seat} className={s.cell} data-rot={c.rotation} style={{ gridArea: c.area }}>
          <div className={s.rotor}>{props.renderSeat(c)}</div>
        </div>
      ))}
      <div className={s.hub} style={{ gridArea: 'h' }}>{props.hub}</div>
    </div>
  );
}
