import { regularPolygon } from '../logic/dice';
import type { DieKind } from '../logic/types';

const SHAPES: Record<DieKind, string | null> = {
  Moneda: null,
  d4: '50,8 93,84 7,84',
  d6: '14,14 86,14 86,86 14,86',
  d8: '50,4 94,50 50,96 6,50',
  d10: '50,4 93,42 50,96 7,42',
  d100: '50,4 93,42 50,96 7,42',
  d12: regularPolygon(5, 47),
  d20: regularPolygon(6, 47),
};

/** Posición vertical del número (fracción del alto). */
const TEXT_Y: Partial<Record<DieKind, number>> = { d4: 0.6, d10: 0.46, d100: 0.46 };

export function DieFace({ kind, value, color, textClass, size = 120 }: { size?: number; kind: DieKind; value: string; color: string; textClass?: string }) {
  const shape = SHAPES[kind];
  const fontPx = kind === 'Moneda' ? 26 : kind === 'd100' ? 34 : 42;
  // El SVG mide 120 px y su viewBox 100: se convierte el tamaño en px a unidades del viewBox.
  const fontUnits = (fontPx * 100) / 120;
  const y = (TEXT_Y[kind] ?? 0.5) * 100;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
      {shape ? (
        <polygon points={shape} fill="#22262E" stroke="#C9CDD4" strokeWidth="3" strokeLinejoin="round" />
      ) : (
        <circle cx="50" cy="50" r="46" fill="#22262E" stroke="#C9CDD4" strokeWidth="3" />
      )}
      <text
        x="50"
        y={y}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily="'Space Grotesk', sans-serif"
        fontWeight="600"
        fontSize={fontUnits}
        fill={color}
        className={textClass}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {value}
      </text>
    </svg>
  );
}
