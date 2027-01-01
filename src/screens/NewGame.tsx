import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertSwitches } from '../components/ClockAlerts';
import { FinishSheet } from '../components/FinishSheet';
import { BackHeader, Pills, Segmented, Sheet, Stepper, controls as c } from '../components/Controls';
import { ChevronRight, GripIcon } from '../components/Icons';
import { LayoutPicker } from '../components/LayoutPicker';
import { hasLayoutChoice } from '../logic/layout';
import type { SeatConfig } from '../logic/game';
import { COLOR_NAMES, PLAYER_COLORS, type ClockMode, type GameSettings } from '../logic/types';
import { useIsTablet } from '../state/hooks';
import { useApp } from '../state/store';
import s from './NewGame.module.css';

const HELP: Record<ClockMode, string> = {
  bank: 'Cada jugador tiene un total de minutos para toda la partida. Su reloj corre mientras su cuadro está activo: se toca para activarlo o pausarlo.',
  perTurn: 'Cada turno tiene un límite. Al acabarse, el reloj avisa y la mesa decide.',
  none: 'Solo se mide cuánto dura la partida.',
};

export function NewGame() {
  const nav = useNavigate();
  const { settings, seats, game, layout, setSettings, setSeats, setLayout, startGame } = useApp();
  const tablet = useIsTablet();
  const [editing, setEditing] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const n = settings.playerCount;

  const start = () => {
    startGame();
    nav('/mesa', { replace: true });
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= n || from === to) return;
    const next = [...seats];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    setSeats(next);
  };

  return (
    <main className={`screen ${s.page}`}>
      {game && <BackHeader />}
      <h1 className={s.h1}>Nueva partida</h1>

      <section className={s.section}>
        <h2 className="section-label">Jugadores</h2>
        <Pills label="Jugadores" options={[2, 3, 4, 5, 6] as const} value={n} onChange={(v) => setSettings({ playerCount: v })} />
      </section>

      <section className={s.section}>
        <h2 className="section-label">Vida inicial</h2>
        <Pills label="Vida inicial" options={[20, 30, 40] as const} value={settings.startingLife} onChange={(v) => setSettings({ startingLife: v })} />
      </section>

      <section className={s.section}>
        <h2 className="section-label">Reloj</h2>
        <Segmented
          label="Reloj"
          value={settings.clockMode}
          onChange={(v) => setSettings({ clockMode: v })}
          options={[
            { value: 'bank', label: 'Banco de tiempo' },
            { value: 'perTurn', label: 'Por turno' },
            { value: 'none', label: 'Sin reloj' },
          ]}
        />
        <p className={s.help}>{HELP[settings.clockMode]}</p>
        <TimeSteppers settings={settings} set={setSettings} />
        {settings.clockMode !== 'none' && (
          <>
            <p className={s.help}>Avisar al quedar 1 minuto y al llegar a 0:</p>
            <AlertSwitches />
          </>
        )}
      </section>

      {hasLayoutChoice(n, tablet) && (
        <section className={s.section}>
          <h2 className="section-label">Distribución</h2>
          <LayoutPicker colors={seats.slice(0, n).map((x) => x.color)} value={layout} onChange={setLayout} />
        </section>
      )}

      <section className={s.section}>
        <h2 className="section-label">Orden de juego</h2>
        <SeatList seats={seats.slice(0, n)} onMove={move} onEdit={setEditing} />
      </section>

      <button className={s.records} onClick={() => nav('/partidas')}>
        <span>Partidas guardadas</span>
        <ChevronRight />
      </button>
      <button className={s.records} onClick={() => nav('/torneos')}>
        <span>Torneos</span>
        <ChevronRight />
      </button>

      <div className={s.spacer} />
      <div className={s.startBar}>
        <button className={c.primary} onClick={() => (game ? setConfirm(true) : start())}>Empezar partida</button>
      </div>

      {editing != null && (
        <EditSeat
          index={editing}
          seats={seats}
          activeCount={n}
          onClose={() => setEditing(null)}
          onSave={(next) => {
            setSeats(next);
            setEditing(null);
          }}
        />
      )}
      {confirm && game && (
        <FinishSheet
          game={game}
          title="¿Terminar la partida actual?"
          saveLabel="Guardar y empezar otra"
          closeLabel="Cancelar"
          onSaved={start}
          onClose={() => setConfirm(false)}
          discard={{ label: 'Empezar sin guardar', onClick: start }}
        />
      )}
    </main>
  );
}

const clampMin = (v: number) => Math.min(999, Math.max(1, v));

/** Un toque cambia 1 minuto; mantener presionado, 5 cada medio segundo. */
function TimeSteppers({ settings, set }: { settings: GameSettings; set: (p: Partial<GameSettings>) => void }) {
  if (settings.clockMode === 'none') return null;
  const perTurn = settings.clockMode === 'perTurn';
  const value = perTurn ? settings.perTurnMinutes : settings.bankMinutes;
  return (
    <div className={s.steppers1}>
      <Stepper
        label={perTurn ? 'Por turno' : 'Por jugador'}
        display={`${value} min`}
        canDec={value > 1}
        onStep={(d) => {
          const st = useApp.getState().settings;
          if (perTurn) set({ perTurnMinutes: clampMin(st.perTurnMinutes + d) });
          else set({ bankMinutes: clampMin(st.bankMinutes + d) });
        }}
      />
    </div>
  );
}

/** Lista de asientos que se reordena arrastrando (o con ↑/↓ desde el teclado). */
function SeatList(props: { seats: SeatConfig[]; onMove: (from: number, to: number) => void; onEdit: (i: number) => void }) {
  const drag = useRef<{ index: number; startY: number; pitch: number; pointerId: number } | null>(null);
  const [dragging, setDragging] = useState<{ index: number; dy: number } | null>(null);

  const onPointerDown = (e: React.PointerEvent<HTMLElement>, index: number) => {
    const row = (e.currentTarget as HTMLElement).closest('li')!;
    const pitch = row.getBoundingClientRect().height + 8;
    drag.current = { index, startY: e.clientY, pitch, pointerId: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setDragging({ index, dy: 0 });
  };
  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    let dy = e.clientY - d.startY;
    const target = Math.min(props.seats.length - 1, Math.max(0, d.index + Math.round(dy / d.pitch)));
    if (target !== d.index) {
      props.onMove(d.index, target);
      d.startY += (target - d.index) * d.pitch;
      dy = e.clientY - d.startY;
      d.index = target;
    }
    setDragging({ index: d.index, dy });
  };
  const end = () => {
    drag.current = null;
    setDragging(null);
  };

  return (
    <ol className={s.seats}>
      {props.seats.map((seat, i) => {
        const isDrag = dragging?.index === i;
        return (
          <li
            key={seat.color}
            className={`${s.seat} ${isDrag ? s.dragging : ''}`}
            style={isDrag ? { transform: `translateY(${dragging!.dy}px)` } : undefined}
          >
            <button
              className={s.handle}
              aria-label={`Mover a ${seat.name}. Posición ${i + 1} de ${props.seats.length}. Usa las flechas arriba y abajo.`}
              onPointerDown={(e) => onPointerDown(e, i)}
              onPointerMove={onPointerMove}
              onPointerUp={end}
              onPointerCancel={end}
              onKeyDown={(e) => {
                if (e.key === 'ArrowUp') { e.preventDefault(); props.onMove(i, i - 1); }
                if (e.key === 'ArrowDown') { e.preventDefault(); props.onMove(i, i + 1); }
              }}
            >
              <span className={`${s.seatNum} num`}>{i + 1}</span>
              <span className={s.seatDot} style={{ background: seat.color }} />
              <span className={s.seatName}>{seat.name}</span>
              <span className={s.grip}><GripIcon /></span>
            </button>
            <button className={s.edit} onClick={() => props.onEdit(i)} aria-label={`Editar a ${seat.name}`}>Editar</button>
          </li>
        );
      })}
    </ol>
  );
}

function EditSeat(props: {
  index: number;
  seats: SeatConfig[];
  activeCount: number;
  onClose: () => void;
  onSave: (seats: SeatConfig[]) => void;
}) {
  const seat = props.seats[props.index];
  const [name, setName] = useState(seat.name);
  const [color, setColor] = useState(seat.color);
  const takenByActive = new Set(props.seats.slice(0, props.activeCount).filter((_, i) => i !== props.index).map((x) => x.color));
  const valid = name.trim().length > 0;

  const save = () => {
    const next = props.seats.map((x) => ({ ...x }));
    // Si el color lo tenía un asiento no usado, se intercambian para que nunca se repitan.
    const other = next.findIndex((x, i) => i !== props.index && x.color === color);
    if (other >= 0) {
      if (next[other].name === COLOR_NAMES[color]) next[other].name = COLOR_NAMES[seat.color];
      next[other].color = seat.color;
    }
    next[props.index] = { name: name.trim(), color };
    props.onSave(next);
  };

  return (
    <Sheet title="Editar" onClose={props.onClose}>
      <form className={s.form} onSubmit={(e) => { e.preventDefault(); if (valid) save(); }}>
        <label className={c.field}>
          <span className={c.fieldLabel}>Nombre</span>
          <input className={c.input} value={name} maxLength={16} onChange={(e) => setName(e.target.value)} autoComplete="off" required />
        </label>
        <div className={c.field}>
          <span className={c.fieldLabel}>Color</span>
          <div className={s.swatches} role="radiogroup" aria-label="Color">
            {PLAYER_COLORS.map((col) => (
              <button
                key={col}
                type="button"
                role="radio"
                aria-checked={col === color}
                aria-label={COLOR_NAMES[col]}
                disabled={takenByActive.has(col)}
                className={s.swatch}
                style={{ background: col }}
                onClick={() => {
                  // Sin nombre propio, el nombre sigue al color.
                  if (name === COLOR_NAMES[color]) setName(COLOR_NAMES[col]);
                  setColor(col);
                }}
              />
            ))}
          </div>
        </div>
        <div className={c.row}>
          <button type="button" className={c.ghost} onClick={props.onClose}>Cancelar</button>
          <button type="submit" className={c.primary} disabled={!valid}>Guardar</button>
        </div>
      </form>
    </Sheet>
  );
}
