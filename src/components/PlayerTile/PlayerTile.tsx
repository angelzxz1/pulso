import { useNavigate } from 'react-router-dom';
import type { CSSProperties, MouseEvent } from 'react';
import { ALERT_MS, barFraction, formatClock, playerClockNow, totalClockMs } from '../../logic/clock';
import { tintedBackground } from '../../logic/color';
import { COMMANDER_ALERT, adjustLife, isOut, tableChips } from '../../logic/counters';
import { notStarted } from '../../logic/turns';
import type { TileVariant } from '../../logic/layout';
import type { Game, Player } from '../../logic/types';
import { useLifeDelta } from '../../state/hooks';
import { useApp } from '../../state/store';
import { Chips } from '../Chips';
import { HoldButton } from '../HoldButton';
import { Markers } from '../Markers';
import s from './PlayerTile.module.css';

interface Props {
  game: Game;
  player: Player;
  variant: TileVariant;
  now: number;
  /** Tamaño de vida para cuadros grandes (140 con 2 jugadores, 120 en el ancho de 3). */
  lifeSize?: number;
  /** Tablet: columna lateral a la izquierda, para que mire al centro de la mesa. */
  mirror?: boolean;
  /** Borde encendido por el sorteo de quién empieza. */
  lit?: boolean;
}

export function PlayerTile({ game, player, variant, now, lifeSize, mirror, lit }: Props) {
  const tap = useApp((st) => st.tap);
  const updatePlayer = useApp((st) => st.updatePlayer);
  const lifeMode = useApp((st) => st.lifeSize);
  const nav = useNavigate();

  const hasClock = game.settings.clockMode !== 'none';
  const out = isOut(player);
  const running = game.runningPlayerId === player.id;
  const ms = playerClockNow(game, player, now);
  const alert = ms < ALERT_MS;
  const frac = barFraction(ms, totalClockMs(game.settings));

  const style = {
    '--pc': player.color,
    '--tint': tintedBackground(player.color),
    ...(lifeSize ? { '--life': `${lifeSize}px` } : {}),
  } as CSSProperties;

  const clockCls = `${s.clock} ${alert ? s.clockAlert : running ? s.clockRun : ''}`;
  const barCls = `${s.barFill} ${alert ? s.barAlert : running ? s.barRun : ''}`;
  const clockText = out ? (
    <span className={s.outTag}>Eliminado</span>
  ) : hasClock ? (
    <span className={clockCls} aria-hidden="true">{formatClock(ms)}</span>
  ) : null;
  const bar = (
    <div className={s.bar} aria-hidden="true">
      <div className={barCls} style={{ width: `${frac * 100}%` }} />
    </div>
  );
  const zoneLabel = out ? `${player.name} está eliminado` : `${running ? 'Pausar' : 'Correr'} el reloj de ${player.name}`;
  const delta = useLifeDelta(player.life);
  const life = (
    <div
      className={s.life}
      data-size={lifeMode}
      style={{ '--chars': Math.max(2, String(player.life).length) } as CSSProperties}
      aria-label={`Vida de ${player.name}: ${player.life}`}
    >
      <span className={s.lifeNum}>
        {player.life}
        <LifeDelta {...delta} />
      </span>
    </div>
  );

  const step = (d: number) => updatePlayer(player.id, (p) => adjustLife(p, d));
  const minus = (cls: string) => (
    <HoldButton sign={-1} onStep={step} className={cls} aria-label={`Restar 1 de vida a ${player.name}`}>−</HoldButton>
  );
  const plus = (cls: string) => (
    <HoldButton sign={1} onStep={step} className={cls} aria-label={`Sumar 1 de vida a ${player.name}`}>+</HoldButton>
  );
  const openPanel = () => nav(`/jugador/${player.id}`);
  const chips = tableChips(player);
  if (notStarted(game) && game.starterId === player.id) chips.unshift('EMPIEZA');
  const tileCls = `${s.tile} ${running || lit ? s.active : ''} ${out ? s.out : ''} ${hasClock && !out ? s.tappable : ''}`;

  /**
   * Tocar cualquier parte del cuadro corre o pausa su reloj, salvo los botones
   * (−/+ y "Contadores y maná") y la fila de −/+, para no activarlo por error.
   * La zona de reloj sigue siendo un <button> para el teclado y los lectores de pantalla.
   */
  const onTileClick = (e: MouseEvent<HTMLElement>) => {
    if (!hasClock || out) return;
    const target = e.target as HTMLElement;
    if (target.closest(`button, .${s.pm}`)) return;
    tap(player.id);
  };

  if (variant === 'tablet') {
    const rivals = game.players.filter((p) => p.id !== player.id);
    const rightContent = (
      <>
        {hasClock && (
          <div>
            <p className={s.rightLabel}>Reloj · toca para usarlo</p>
            {clockText}
            {bar}
          </div>
        )}
        <div>
          <p className={s.rightLabel}>Daño de comandante</p>
          <ul className={s.cmdList}>
            {rivals.map((r) => {
              const v = player.commanderDamage[r.id] ?? 0;
              return (
                <li key={r.id} className={s.cmdItem}>
                  <span className={s.dot} style={{ background: r.color }} />
                  <span className={s.cmdName}>{r.name}</span>
                  <span className={`${s.cmdVal} ${v === 0 ? s.zero : v >= COMMANDER_ALERT ? s.alert : ''}`}>
                    {v} <small>/ 21</small>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <p className={s.rightLabel}>Contadores</p>
          <Chips chips={chips} />
        </div>
      </>
    );
    return (
      <section className={tileCls} data-variant="tablet" data-mirror={mirror || undefined} style={style} aria-label={player.name} onClick={onTileClick}>
        <div className={s.left}>
          <div className={s.nameRow}>
            <span className={s.name}>{player.name}</span>
            {!hasClock && clockText}
            <Markers game={game} player={player} />
          </div>
          <div className={s.tabletLifeRow}>
            {minus(s.tabletBtn)}
            {life}
            {plus(s.tabletBtn)}
          </div>
          <button className={s.link} onClick={openPanel}>
            <span className={s.linkLong}>Contadores y maná</span>
            <span className={s.linkShort} aria-hidden="true">Detalles</span>
          </button>
        </div>
        {hasClock ? (
          <button className={s.right} disabled={out} onClick={() => tap(player.id)} aria-label={zoneLabel} aria-pressed={running}>
            {rightContent}
          </button>
        ) : (
          <div className={s.right}>{rightContent}</div>
        )}
      </section>
    );
  }

  const meta = (
    <div className={s.meta}>
      <Markers game={game} player={player} />
      <Chips chips={chips} />
    </div>
  );

  if (variant === 'wide') {
    const head = (
      <>
        <span className={s.name}>{player.name}</span>
        {clockText}
      </>
    );
    return (
      <section className={tileCls} data-variant="wide" style={style} aria-label={player.name} onClick={onTileClick}>
        {hasClock ? (
          <button className={s.head} disabled={out} onClick={() => tap(player.id)} aria-label={zoneLabel} aria-pressed={running}>
            {head}
          </button>
        ) : (
          <div className={s.head}>{head}</div>
        )}
        {hasClock && bar}
        <div className={s.wideMain}>
          {minus(s.wideBtn)}
          {life}
          {plus(s.wideBtn)}
        </div>
        <div className={s.footer}>
          {meta}
          <button className={s.link} onClick={openPanel}>
            <span className={s.linkLong}>Contadores y maná</span>
            <span className={s.linkShort} aria-hidden="true">Detalles</span>
          </button>
        </div>
      </section>
    );
  }

  const zoneInner = (
    <>
      <div className={s.head}>
        <span className={s.name}>{player.name}</span>
        {clockText}
      </div>
      {hasClock && bar}
      {life}
    </>
  );

  const link = (
    <button className={s.link} onClick={openPanel}>
      {variant === 'compact' ? 'Detalles' : 'Contadores y maná'}
    </button>
  );

  return (
    <section className={tileCls} data-variant={variant} style={style} aria-label={player.name} onClick={onTileClick}>
      {hasClock ? (
        <button className={s.zone} disabled={out} onClick={() => tap(player.id)} aria-label={zoneLabel} aria-pressed={running}>
          {zoneInner}
        </button>
      ) : (
        <div className={s.zone}>{zoneInner}</div>
      )}
      <div className={s.pm}>
        {minus(s.pmBtn)}
        {plus(s.pmBtn)}
      </div>
      {variant === 'large' ? (
        <div className={s.footer}>
          {meta}
          {link}
        </div>
      ) : (
        <>
          {meta}
          {link}
        </>
      )}
    </section>
  );
}

/** "+3" / "−5" junto a la vida; se desvanece unos segundos después del último cambio. */
function LifeDelta({ value, visible }: { value: number; visible: boolean }) {
  const show = visible && value !== 0;
  const text = value > 0 ? `+${value}` : `−${Math.abs(value)}`;
  return (
    <span className={`${s.delta} ${value > 0 ? s.deltaUp : s.deltaDown} ${show ? s.deltaOn : ''}`} aria-hidden="true">
      {value !== 0 ? text : ''}
    </span>
  );
}
