import { useEffect, useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import s from './Controls.module.css';
import { ChevronLeft } from './Icons';

export function Pills<T extends string | number>(props: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className={s.pills} role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={String(o)} role="radio" aria-checked={o === props.value} className={s.pill} onClick={() => props.onChange(o)}>
          {o}
        </button>
      ))}
    </div>
  );
}

export function Segmented<T extends string>(props: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className={s.segmented} role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.value} role="radio" aria-checked={o.value === props.value} className={s.segment} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper(props: {
  label: string;
  display: string;
  onDec: () => void;
  onInc: () => void;
  canDec: boolean;
}) {
  return (
    <div className={s.stepper}>
      <p className={s.stepperLabel}>{props.label}</p>
      <div className={s.stepperRow}>
        <button className={s.square} onClick={props.onDec} disabled={!props.canDec} aria-label={`Restar a ${props.label}`}>−</button>
        <span className={s.stepperValue} aria-live="polite">{props.display}</span>
        <button className={s.square} onClick={props.onInc} aria-label={`Sumar a ${props.label}`}>+</button>
      </div>
    </div>
  );
}

export function BackHeader({ children }: { children?: ReactNode }) {
  const nav = useNavigate();
  return (
    <header className={s.header}>
      <button className={s.back} onClick={() => nav('/mesa')}>
        <ChevronLeft /> Mesa
      </button>
      {children}
    </header>
  );
}

export function Sheet(props: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input, button');
    first?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={s.backdrop} onPointerDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div ref={ref} className={s.sheet} role="dialog" aria-modal="true" aria-label={props.title}>
        <h2 className={s.sheetTitle}>{props.title}</h2>
        {props.children}
      </div>
    </div>
  );
}

export function ConfirmSheet(props: { title: string; confirmLabel: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet title={props.title} onClose={props.onClose}>
      <div className={s.row}>
        <button className={s.ghost} onClick={props.onClose}>Cancelar</button>
        <button className={s.danger} onClick={props.onConfirm}>{props.confirmLabel}</button>
      </div>
    </Sheet>
  );
}

export function Switch(props: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={props.checked} className={s.switch} onClick={() => props.onChange(!props.checked)}>
      <span className={s.switchTrack} aria-hidden="true" />
      {props.label}
    </button>
  );
}

export { s as controls };
