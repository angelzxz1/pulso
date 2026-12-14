import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackHeader } from '../components/Controls';
import { DieFace } from '../components/DieFace';
import { ChevronRight } from '../components/Icons';
import { LayoutPicker } from '../components/LayoutPicker';
import { hasLayoutChoice } from '../logic/layout';
import { DICE, ROLL_STEPS_MS, rollFace } from '../logic/dice';
import type { DiceStage } from '../dice3d/scene';
import type { DieKind } from '../logic/types';
import { useIsTablet, useReducedMotion } from '../state/hooks';
import { useApp } from '../state/store';
import s from './Menu.module.css';

const POP_MS = 250;

export function Menu() {
  const nav = useNavigate();
  const dice = useApp((st) => st.dice);
  const roll = useApp((st) => st.roll);
  const reduced = useReducedMotion();
  const players = useApp((st) => st.game?.players ?? []);
  const layout = useApp((st) => st.layout);
  const setLayout = useApp((st) => st.setLayout);
  const tablet = useIsTablet();

  const [anim, setAnim] = useState<{ kind: DieKind; face: string; key: number } | null>(null);
  const [pop, setPop] = useState(0);
  const busy = useRef(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Dados en 3D (Three.js se carga solo aquí). Sin WebGL quedan los planos.
  // Con "reducir movimiento" también ruedan, pero con una tirada corta y tranquila.
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<DiceStage | null>(null);
  const [ready, setReady] = useState(false);
  const [rolling, setRolling] = useState<DieKind | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      const m = await import('../dice3d/scene');
      if (!alive || !canvas.current || !m.hasWebGL()) return;
      await document.fonts.load("600 100px 'Space Grotesk'").catch(() => undefined);
      if (!alive || !canvas.current) return;
      const st = new m.DiceStage(canvas.current);
      const d = useApp.getState().dice;
      st.show(d.lastDie, d.lastResult || null);
      stage.current = st;
      setReady(true);
    })().catch(() => undefined);
    return () => {
      alive = false;
      stage.current?.dispose();
      stage.current = null;
      setReady(false);
    };
  }, []);

  const throwDie = (kind: DieKind) => {
    if (busy.current) return;
    const final = rollFace(kind);
    if (stage.current) {
      busy.current = true;
      setRolling(kind);
      void stage.current.roll(kind, final, reduced).then(() => {
        roll(kind, final);
        setRolling(null);
        busy.current = false;
      });
      return;
    }
    // Dados planos (sin WebGL): con "reducir movimiento", el resultado sin animación.
    if (reduced) {
      roll(kind, final);
      return;
    }
    busy.current = true;
    const key = Date.now();
    setAnim({ kind, face: rollFace(kind), key });
    let t = 0;
    for (const step of ROLL_STEPS_MS) {
      t += step;
      timers.current.push(window.setTimeout(() => setAnim((a) => (a ? { ...a, face: rollFace(kind) } : a)), t));
    }
    timers.current.push(
      window.setTimeout(() => {
        roll(kind, final);
        setAnim(null);
        setPop(key);
      }, t),
      window.setTimeout(() => {
        busy.current = false;
        timers.current = [];
      }, t + POP_MS),
    );
  };

  const kind = rolling ?? anim?.kind ?? dice.lastDie;
  const face = anim ? anim.face : dice.lastResult;
  const isCoin = kind === 'Moneda';

  return (
    <main className={`screen ${s.page}`}>
      <BackHeader>
        <h1 className={s.title}>Menú</h1>
      </BackHeader>

      <section className={s.section} aria-labelledby="h-dice">
        <h2 id="h-dice" className="section-label">Lanzar dados</h2>
        <div className={s.result}>
          <span className={s.dieName}>
            {kind}
            {!rolling && !anim && dice.lastResult ? <strong> · {dice.lastResult}</strong> : null}
          </span>
          <div className={s.stage}>
            <canvas ref={canvas} className={`${s.canvas} ${ready ? '' : s.hidden}`} aria-hidden="true" />
            {!ready && (
          <div className={isCoin ? s.coinStage : undefined}>
            <div key={anim?.key ?? 'still'} className={anim ? (isCoin ? s.flip : s.spin) : undefined}>
              <div className={anim && !isCoin ? s.grow : undefined}>
                <DieFace
                  kind={kind}
                  value={face || '–'}
                  color={anim ? 'var(--text-muted)' : 'var(--text-strong)'}
                  textClass={!anim && pop ? s.pop : undefined}
                  key={!anim ? pop : undefined}
                />
              </div>
            </div>
          </div>
            )}
          </div>
          <p className={s.before}>
            {dice.history.length ? `Antes: ${dice.history.join(' · ')}` : ' '}
          </p>
          <p className="sr-only" aria-live="polite">{!anim && !rolling && dice.lastResult ? `${dice.lastDie}: ${dice.lastResult}` : ''}</p>
        </div>

        <div className={s.grid}>
          {DICE.map((d) => (
            <button
              key={d}
              className={s.die}
              aria-pressed={rolling ? d === rolling : anim ? d === anim.kind : d === dice.lastDie && !!dice.lastResult}
              onClick={() => throwDie(d)}
              aria-label={d === 'Moneda' ? 'Lanzar moneda' : `Lanzar ${d}`}
            >
              {d}
            </button>
          ))}
        </div>
        <p className={s.help}>Toca un dado para lanzarlo. Tócalo otra vez para repetir.</p>
      </section>

      {hasLayoutChoice(players.length, tablet) && (
        <section className={s.section} aria-labelledby="h-layout">
          <h2 id="h-layout" className="section-label">Distribución</h2>
          <LayoutPicker
            colors={[...players].sort((a, b) => a.seat - b.seat).map((p) => p.color)}
            value={layout}
            onChange={(v) => {
              setLayout(v);
              nav('/mesa', { replace: true });
            }}
          />
        </section>
      )}

      <section className={s.section} aria-labelledby="h-game">
        <h2 id="h-game" className="section-label">Partida</h2>
        <button className={s.rowBtn} onClick={() => nav('/nueva')}>
          <span>Nueva partida</span>
          <ChevronRight />
        </button>
      </section>
    </main>
  );
}
