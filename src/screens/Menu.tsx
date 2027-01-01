import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertSwitches } from '../components/ClockAlerts';
import { FinishSheet } from '../components/FinishSheet';
import { BackHeader, Segmented, Switch, controls as c } from '../components/Controls';
import { DieFace } from '../components/DieFace';
import { ChevronRight } from '../components/Icons';
import { LayoutPicker } from '../components/LayoutPicker';
import { hasLayoutChoice } from '../logic/layout';
import { DICE, MAX_DICE, ROLL_STEPS_MS, rollDetail, rollFaces, rollLabel } from '../logic/dice';
import type { DiceStage } from '../dice3d/scene';
import { notStarted } from '../logic/turns';
import type { DieKind } from '../logic/types';
import { pauseGame } from '../logic/clock';
import { useLive } from '../state/live';
import { useIsTablet, useReducedMotion } from '../state/hooks';
import { askMotion, canShake, useShake } from '../state/shake';
import { useApp } from '../state/store';
import s from './Menu.module.css';

const POP_MS = 250;

export function Menu() {
  const nav = useNavigate();
  const dice = useApp((st) => st.dice);
  const roll = useApp((st) => st.roll);
  const reduced = useReducedMotion();
  const game = useApp((st) => st.game);
  const players = game?.players ?? [];
  const stepRound = useApp((st) => st.stepRound);
  const setDiceCount = useApp((st) => st.setDiceCount);
  const shake = useApp((st) => st.shake);
  const setShake = useApp((st) => st.setShake);
  const [finishing, setFinishing] = useState(false);
  const pause = useApp((st) => st.pause);
  const send = useLive((st) => st.send);
  const online = useLive((st) => st.status === 'on');
  const handOver = () => {
    const tableId = game?.tournament?.tableId;
    // Solo se suelta la mesa si el respaldo salió.
    if (!game || !tableId || !send({ type: 'save', tableId, game: pauseGame(game, Date.now()) })) return;
    pause();
    send({ type: 'phone', tableId, on: false });
  };
  const [noMotion, setNoMotion] = useState(false);
  const layout = useApp((st) => st.layout);
  const setLayout = useApp((st) => st.setLayout);
  const lifeSize = useApp((st) => st.lifeSize);
  const setLifeSize = useApp((st) => st.setLifeSize);
  const tablet = useIsTablet();

  const [anim, setAnim] = useState<{ kind: DieKind; faces: string[]; key: number } | null>(null);
  const [pop, setPop] = useState(0);
  const busy = useRef(false);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // Dados en 3D (Three.js se carga solo aquí). Sin WebGL quedan los planos.
  // Con "reducir movimiento" también ruedan, pero con una tirada corta y tranquila.
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<DiceStage | null>(null);
  const [ready, setReady] = useState(false);
  const [rolling, setRolling] = useState<{ kind: DieKind; count: number } | null>(null);
  /** Por qué no arrancaron los dados en 3D (se avisa debajo de los dados). */
  const [fail, setFail] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      let m: typeof import('../dice3d/scene');
      try {
        m = await import('../dice3d/scene');
      } catch (e) {
        console.warn('Dados 3D: no se pudo cargar', e);
        if (alive) setFail('no se pudieron cargar');
        return;
      }
      if (!alive || !canvas.current) return;
      if (!m.hasWebGL()) {
        setFail('este navegador no tiene WebGL (¿está apagada la aceleración gráfica?)');
        return;
      }
      await document.fonts.load("600 100px 'Space Grotesk'").catch(() => undefined);
      if (!alive || !canvas.current) return;
      try {
        const st = new m.DiceStage(canvas.current);
        const d = useApp.getState().dice;
        st.show(d.lastDie, d.lastFaces);
        stage.current = st;
        setReady(true);
      } catch (e) {
        console.warn('Dados 3D: no se pudieron iniciar', e);
        setFail(`no se pudieron iniciar (${e instanceof Error ? e.message : String(e)})`);
      }
    })();
    return () => {
      alive = false;
      stage.current?.dispose();
      stage.current = null;
      setReady(false);
    };
  }, []);

  const throwDie = (kind: DieKind) => {
    if (busy.current) return;
    const { count } = useApp.getState().dice;
    const final = rollFaces(kind, count);
    if (stage.current) {
      busy.current = true;
      setRolling({ kind, count });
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
    setAnim({ kind, faces: rollFaces(kind, count), key });
    let t = 0;
    for (const step of ROLL_STEPS_MS) {
      t += step;
      timers.current.push(window.setTimeout(() => setAnim((a) => (a ? { ...a, faces: rollFaces(kind, count) } : a)), t));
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

  useShake(shake, () => throwDie(dice.lastDie));

  const kind = rolling?.kind ?? anim?.kind ?? dice.lastDie;
  const faces = anim?.faces ?? (dice.lastFaces.length ? dice.lastFaces : ['']);
  const shownCount = rolling?.count ?? faces.length;
  const isCoin = kind === 'Moneda';

  return (
    <main className={`screen ${s.page}`}>
      <BackHeader>
        <h1 className={s.title}>Menú</h1>
      </BackHeader>

      <section className={s.section} aria-labelledby="h-dice">
        <h2 id="h-dice" className="section-label">Lanzar dados</h2>
        {/* Tocar la mesa vuelve a lanzar el último dado. */}
        <div
          className={s.result}
          role="button"
          tabIndex={0}
          aria-label={`Lanzar ${rollLabel(dice.lastDie, dice.count).toLowerCase()} otra vez`}
          onClick={() => throwDie(dice.lastDie)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              throwDie(dice.lastDie);
            }
          }}
        >
          <span className={s.dieName}>
            {rollLabel(kind, shownCount)}
            {!rolling && !anim && dice.lastResult ? <strong> · {rollDetail(kind, faces)}</strong> : null}
          </span>
          <div className={s.stage}>
            <canvas ref={canvas} className={`${s.canvas} ${ready ? '' : s.hidden}`} aria-hidden="true" />
            {!ready && (
              <div className={s.flat}>
                {faces.map((face, i) => (
                  <div key={i} className={isCoin ? s.coinStage : undefined}>
                    <div key={anim?.key ?? 'still'} className={anim ? (isCoin ? s.flip : s.spin) : undefined}>
                      <div className={anim && !isCoin ? s.grow : undefined}>
                        <DieFace
                          kind={kind}
                          value={face || '–'}
                          size={faces.length === 1 ? 120 : faces.length <= 3 ? 90 : 64}
                          color={anim ? 'var(--text-muted)' : 'var(--text-strong)'}
                          textClass={!anim && pop ? s.pop : undefined}
                          key={!anim ? pop : undefined}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <p className={s.before}>
            {dice.history.length ? `Antes: ${dice.history.join(' · ')}` : ' '}
          </p>
        </div>
        <p className="sr-only" aria-live="polite">{!anim && !rolling && dice.lastResult ? `${rollLabel(dice.lastDie, dice.lastFaces.length)}: ${dice.lastResult}` : ''}</p>

        <div className={s.countRow}>
          <span>Cuántos a la vez</span>
          <button className={c.square} disabled={dice.count <= 1} onClick={() => setDiceCount(dice.count - 1)} aria-label="Un dado menos">−</button>
          <span className={`${s.count} num`} aria-live="polite">{dice.count}</span>
          <button className={c.square} disabled={dice.count >= MAX_DICE} onClick={() => setDiceCount(dice.count + 1)} aria-label="Un dado más">+</button>
        </div>
        <div className={s.grid}>
          {DICE.map((d) => (
            <button
              key={d}
              className={s.die}
              aria-pressed={rolling ? d === rolling.kind : anim ? d === anim.kind : d === dice.lastDie && !!dice.lastResult}
              onClick={() => throwDie(d)}
              aria-label={`Lanzar ${rollLabel(d, dice.count).toLowerCase()}`}
            >
              {dice.count > 1 && d !== 'Moneda' ? rollLabel(d, dice.count) : d}
            </button>
          ))}
        </div>
        <p className={s.help}>Toca un dado para lanzarlo. Para repetir, tócalo otra vez o toca la mesa.</p>
        {canShake() && (
          <Switch
            label="Sacudir el teléfono para lanzar"
            checked={shake}
            onChange={async (on) => {
              const ok = !on || (await askMotion());
              setNoMotion(!ok);
              setShake(on && ok);
            }}
          />
        )}
        {noMotion && <p className={s.fail} role="status">El teléfono no dio permiso para usar el sensor de movimiento.</p>}
        {fail && (
          <p className={s.fail} role="status">
            Los dados en 3D no están disponibles: {fail}. Se usan los dados planos.
          </p>
        )}
      </section>

      {game && (
        <section className={s.section} aria-labelledby="h-turns">
          <h2 id="h-turns" className="section-label">Turnos</h2>
          <div className={s.countRow}>
            <span>Ronda{game.turn > 0 && <small> · turno {game.turn}</small>}</span>
            <button className={c.square} disabled={game.round <= 1} onClick={() => stepRound(-1)} aria-label="Una ronda menos">−</button>
            <span className={`${s.count} num`} aria-live="polite">{game.round}</span>
            <button className={c.square} onClick={() => stepRound(1)} aria-label="Una ronda más">+</button>
          </div>
          {game.settings.clockMode !== 'none' && (
            <p className={s.help}>El turno se cuenta cuando el reloj pasa al siguiente jugador de la mesa. Si algo no cuadra, corrige aquí la ronda.</p>
          )}
          {notStarted(game) && (
            <button className={s.rowBtn} onClick={() => nav('/mesa', { replace: true, state: { draw: true } })}>
              <span>Sortear quién empieza</span>
              <ChevronRight />
            </button>
          )}
        </section>
      )}

      {game && game.settings.clockMode !== 'none' && (
        <section className={s.section} aria-labelledby="h-alerts">
          <h2 id="h-alerts" className="section-label">Avisos del reloj</h2>
          <p className={s.help}>Al quedar 1 minuto y al llegar a 0.</p>
          <AlertSwitches />
        </section>
      )}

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

      {game && (
        <section className={s.section} aria-labelledby="h-life">
          <h2 id="h-life" className="section-label">Tamaño de la vida</h2>
          <Segmented
            label="Tamaño de la vida"
            value={lifeSize}
            onChange={(v) => {
              setLifeSize(v);
              nav('/mesa', { replace: true });
            }}
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'large', label: 'Grande' },
              { value: 'max', label: 'Máxima' },
            ]}
          />
        </section>
      )}

      <section className={s.section} aria-labelledby="h-game">
        <h2 id="h-game" className="section-label">Partida</h2>
        {game?.tournament && (
          <>
            <p className={s.help}>
              Mesa {game.tournament.table}, ronda {game.tournament.round} del torneo. {online ? 'La partida se respalda sola.' : 'Sin conexión: el respaldo se hará al volver.'}
            </p>
            <button className={s.rowBtn} disabled={!online} onClick={handOver}>
              <span>Pasar a otro teléfono</span>
              <ChevronRight />
            </button>
          </>
        )}
        <button className={s.rowBtn} onClick={() => setFinishing(true)}>
          <span>Terminar partida</span>
          <ChevronRight />
        </button>
        <button className={s.rowBtn} onClick={() => nav('/partidas')}>
          <span>Partidas guardadas</span>
          <ChevronRight />
        </button>
        <button className={s.rowBtn} onClick={() => nav('/torneos')}>
          <span>Torneos</span>
          <ChevronRight />
        </button>
        <button className={s.rowBtn} onClick={() => nav('/nueva')}>
          <span>Nueva partida</span>
          <ChevronRight />
        </button>
      </section>
      {finishing && game && (
        <FinishSheet
          game={game}
          title="Terminar partida"
          saveLabel="Guardar y terminar"
          closeLabel="Cancelar"
          onClose={() => setFinishing(false)}
        />
      )}
    </main>
  );
}
