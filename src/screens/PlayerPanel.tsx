import { useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { MARKER_ICONS, MARKERS } from '../components/Markers';
import { UndoButton } from '../components/UndoButton';
import { BackHeader, Sheet, Switch, controls as c } from '../components/Controls';
import {
  COMMANDER_ALERT, COMMANDER_DAMAGE_MAX, POISON_ALERT, POISON_MAX, addToken, adjustCommanderDamage, adjustCounter,
  adjustMana, adjustToken, clearMana, editToken, isOut, manaTotal, removeToken, setLinkCommanderDamage, setOut, tokensTotal,
  type CounterKind,
} from '../logic/counters';
import { formatDuration } from '../logic/clock';
import { signed } from '../logic/history';
import { tintedBackground } from '../logic/color';
import { MANA_COLORS, type LifeChange, type ManaColor, type Marker, type Player, type TokenType } from '../logic/types';
import { useLifeDelta } from '../state/hooks';
import { useApp, usePlayer } from '../state/store';
import s from './PlayerPanel.module.css';

const MANA_STYLE: Record<ManaColor, { bg: string; fg: string; name: string }> = {
  W: { bg: '#F3E9C6', fg: '#1A1A1A', name: 'blanco' },
  U: { bg: '#5AA0E6', fg: '#0E0F11', name: 'azul' },
  B: { bg: '#5E5664', fg: '#FFFFFF', name: 'negro' },
  R: { bg: '#E2614B', fg: '#0E0F11', name: 'rojo' },
  G: { bg: '#4CAF6A', fg: '#0E0F11', name: 'verde' },
  C: { bg: '#B9B4AE', fg: '#0E0F11', name: 'incoloro' },
};

const COUNTERS: { kind: CounterKind; label: string }[] = [
  { kind: 'poison', label: 'Veneno' },
  { kind: 'energy', label: 'Energía' },
  { kind: 'experience', label: 'Experiencia' },
  { kind: 'commanderTax', label: 'Impuesto de comandante' },
];

function MiniBtn(props: { label: string; onClick: () => void; children: string; disabled?: boolean }) {
  return (
    <button className={s.mini} onClick={props.onClick} aria-label={props.label} disabled={props.disabled}>
      {props.children}
    </button>
  );
}

type TokenSheet = { mode: 'add' } | { mode: 'edit'; token: TokenType } | null;

export function PlayerPanel() {
  const { id } = useParams();
  const player = usePlayer(id);
  const players = useApp((st) => st.game?.players ?? []);
  const holder: Record<Marker, string | null> = {
    monarch: useApp((st) => st.game?.monarch ?? null),
    initiative: useApp((st) => st.game?.initiative ?? null),
  };
  const setMarker = useApp((st) => st.setMarker);
  const update = useApp((st) => st.updatePlayer);
  const [sheet, setSheet] = useState<TokenSheet>(null);
  const delta = useLifeDelta(player?.life ?? 0);

  if (!player) return <Navigate to="/mesa" replace />;
  const up = (fn: (p: Player) => Player) => update(player.id, fn);
  const name = player.name;
  const rivals = players.filter((p) => p.id !== player.id);
  const mana = manaTotal(player);
  const tokens = tokensTotal(player);

  return (
    <main className={`screen ${s.panel}`}>
      <BackHeader>
        <span className={s.who}>
          <span className={s.dot} style={{ background: player.color }} />
          <span className={s.whoName}>{name}</span>
        </span>
        <span className={s.lifeBox}>
          <span className={s.lifeLabel}>Vida</span>
          <span className={`${s.lifeVal} num`}>
            <span className={`${s.delta} ${delta.value > 0 ? s.deltaUp : s.deltaDown} ${delta.visible && delta.value !== 0 ? s.deltaOn : ''}`} aria-hidden="true">
              {delta.value > 0 ? `+${delta.value}` : delta.value < 0 ? `−${-delta.value}` : ''}
            </span>
            {player.life}
          </span>
        </span>
        <UndoButton align="right" />
      </BackHeader>

      <section className={s.section} aria-labelledby="h-cmd">
        <h2 id="h-cmd" className="section-label">Daño de comandante recibido</h2>
        <div className={s.list}>
          {rivals.map((r) => {
            const v = player.commanderDamage[r.id] ?? 0;
            const alert = v >= COMMANDER_ALERT;
            return (
              <div
                key={r.id}
                className={s.cmdRow}
                style={{ background: tintedBackground(r.color), borderColor: `color-mix(in srgb, ${r.color} 45%, transparent)` }}
              >
                <div className={s.cmdInfo}>
                  <div className={s.cmdTop}>
                    <span className={s.dot} style={{ background: r.color }} />
                    <span className={s.cmdName}>{r.name}</span>
                    <span className={`${s.cmdVal} num ${v === 0 ? s.zero : alert ? s.alert : ''}`}>
                      {v}<small> / 21</small>
                    </span>
                  </div>
                  <div className={s.track}>
                    <div className={s.trackFill} style={{ width: `${(v / COMMANDER_DAMAGE_MAX) * 100}%`, background: alert ? 'var(--alert)' : r.color }} />
                  </div>
                </div>
                <MiniBtn label={`Restar 1 de daño de comandante de ${r.name} a ${name}`} onClick={() => up((p) => adjustCommanderDamage(p, r.id, -1))} disabled={v === 0}>−</MiniBtn>
                <MiniBtn label={`Sumar 1 de daño de comandante de ${r.name} a ${name}`} onClick={() => up((p) => adjustCommanderDamage(p, r.id, 1))} disabled={v >= COMMANDER_DAMAGE_MAX}>+</MiniBtn>
              </div>
            );
          })}
        </div>
        <Switch
          label="Restar también de la vida"
          checked={player.linkCommanderDamageToLife}
          onChange={(on) => up((p) => setLinkCommanderDamage(p, on))}
        />
      </section>

      <section className={s.section} aria-labelledby="h-cont">
        <h2 id="h-cont" className="section-label">Contadores</h2>
        <div className={s.grid2}>
          {COUNTERS.map(({ kind, label }) => {
            const v = player[kind];
            const alert = kind === 'poison' && v >= POISON_ALERT;
            const shown = kind === 'commanderTax' ? `+${v}` : String(v);
            const stepTxt = kind === 'commanderTax' ? '2' : '1';
            return (
              <div key={kind} className={s.card}>
                <span className={s.cardLabel}>{label}</span>
                <div className={s.stepRow}>
                  <MiniBtn label={`Restar ${stepTxt} de ${label.toLowerCase()} a ${name}`} onClick={() => up((p) => adjustCounter(p, kind, -1))} disabled={v === 0}>−</MiniBtn>
                  <span className={`${s.value} num ${v === 0 ? s.zero : alert ? s.alert : ''}`}>{shown}</span>
                  <MiniBtn label={`Sumar ${stepTxt} de ${label.toLowerCase()} a ${name}`} onClick={() => up((p) => adjustCounter(p, kind, 1))} disabled={kind === 'poison' && v >= POISON_MAX}>+</MiniBtn>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className={s.section} aria-labelledby="h-mana">
        <div className={s.sectionHead}>
          <h2 id="h-mana" className="section-label">Maná flotante · {mana}</h2>
          <button className={c.secondary} onClick={() => up(clearMana)} disabled={mana === 0}>Vaciar</button>
        </div>
        <div className={s.grid3}>
          {MANA_COLORS.map((m) => {
            const v = player.mana[m];
            const st = MANA_STYLE[m];
            return (
              <div key={m} className={s.manaCard}>
                <div className={s.manaTop}>
                  <span className={s.manaDot} style={{ background: st.bg, color: st.fg }} aria-hidden="true">{m}</span>
                  <span className={`${s.manaVal} num ${v === 0 ? s.zero : ''}`} aria-label={`Maná ${st.name}: ${v}`}>{v}</span>
                </div>
                <div className={s.manaBtns}>
                  <MiniBtn label={`Restar 1 de maná ${st.name}`} onClick={() => up((p) => adjustMana(p, m, -1))} disabled={v === 0}>−</MiniBtn>
                  <MiniBtn label={`Sumar 1 de maná ${st.name}`} onClick={() => up((p) => adjustMana(p, m, 1))}>+</MiniBtn>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className={s.section} aria-labelledby="h-tok">
        <div className={s.sectionHead}>
          <h2 id="h-tok" className="section-label">Tokens · {tokens}</h2>
          <button className={c.secondary} onClick={() => setSheet({ mode: 'add' })}>Agregar token</button>
        </div>
        <div className={s.list}>
          {player.tokens.map((t) => (
            <div key={t.id} className={s.tokenRow}>
              <button className={s.tokenInfo} onClick={() => setSheet({ mode: 'edit', token: t })} aria-label={`Editar token ${t.name}`}>
                <span className={s.tokenName}>{t.name}</span>
                {t.description && <span className={s.tokenDesc}>{t.description}</span>}
              </button>
              <span className={`${s.tokenCount} num ${t.count === 0 ? s.zero : ''}`}>{t.count}</span>
              <MiniBtn label={`Restar 1 ${t.name}`} onClick={() => up((p) => adjustToken(p, t.id, -1))} disabled={t.count === 0}>−</MiniBtn>
              <MiniBtn label={`Sumar 1 ${t.name}`} onClick={() => up((p) => adjustToken(p, t.id, 1))}>+</MiniBtn>
            </div>
          ))}
        </div>
      </section>

      <section className={s.section} aria-labelledby="h-state">
        <h2 id="h-state" className="section-label">Estado</h2>
        <div className={s.grid2}>
          {MARKERS.map((m) => {
            const Icon = MARKER_ICONS[m];
            const has = holder[m] === player.id;
            return (
              <button key={m} className={s.markBtn} aria-pressed={has} onClick={() => setMarker(m, has ? null : player.id)}>
                <Icon /> {m === 'monarch' ? 'Monarca' : 'Iniciativa'}
              </button>
            );
          })}
        </div>
        <Switch label="Eliminado de la partida" checked={isOut(player)} onChange={(out) => up((p) => setOut(p, out))} />
      </section>

      <LifeLog log={player.log} players={players} />

      {sheet && (
        <TokenEditor
          initial={sheet.mode === 'edit' ? sheet.token : undefined}
          onClose={() => setSheet(null)}
          onSave={(n, d, count) => {
            if (sheet.mode === 'edit') up((p) => editToken(p, sheet.token.id, n, d));
            else up((p) => addToken(p, n, d, count));
            setSheet(null);
          }}
          onDelete={sheet.mode === 'edit' ? () => { up((p) => removeToken(p, sheet.token.id)); setSheet(null); } : undefined}
        />
      )}
    </main>
  );
}

const LOG_SHORT = 6;

/** Historial de vida, del cambio más reciente al más viejo. */
function LifeLog({ log, players }: { log: LifeChange[]; players: Player[] }) {
  const [all, setAll] = useState(false);
  const rows = [...log].reverse();
  const shown = all ? rows : rows.slice(0, LOG_SHORT);
  return (
    <section className={s.section} aria-labelledby="h-log">
      <h2 id="h-log" className="section-label">Historial de vida</h2>
      {rows.length === 0 && <p className={s.logEmpty}>La vida no ha cambiado todavía.</p>}
      {rows.length > 0 && (
        <ol className={s.log}>
          {shown.map((e) => {
            const by = players.find((p) => p.id === e.by);
            return (
              <li key={`${e.at}-${e.from}`} className={s.logRow}>
                <span className={`${s.logLife} num`}>{e.from} → {e.to}</span>
                <span className={`${s.logDelta} num ${e.to > e.from ? s.deltaUp : s.deltaDown}`}>{signed(e.to - e.from)}</span>
                <span className={s.logBy}>
                  {by && <><span className={s.dot} style={{ background: by.color }} /> <span className={s.cmdName}>{by.name}</span></>}
                </span>
                <span className={`${s.logWhen} num`}>R{e.round} · {formatDuration(e.elapsedMs)}</span>
              </li>
            );
          })}
        </ol>
      )}
      {rows.length > LOG_SHORT && (
        <button className={c.secondary} onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver los ${rows.length} cambios`}</button>
      )}
    </section>
  );
}

function TokenEditor(props: {
  initial?: TokenType;
  onClose: () => void;
  onSave: (name: string, description: string, count: number) => void;
  onDelete?: () => void;
}) {
  const [name, setName] = useState(props.initial?.name ?? '');
  const [desc, setDesc] = useState(props.initial?.description ?? '');
  const [count, setCount] = useState(1);
  const editing = !!props.initial;
  const valid = name.trim().length > 0;

  return (
    <Sheet title={editing ? 'Editar token' : 'Agregar token'} onClose={props.onClose}>
      <form
        className={s.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) props.onSave(name, desc, count);
        }}
      >
        <label className={c.field}>
          <span className={c.fieldLabel}>Nombre</span>
          <input className={c.input} value={name} onChange={(e) => setName(e.target.value)} maxLength={32} required autoComplete="off" />
        </label>
        <label className={c.field}>
          <span className={c.fieldLabel}>Descripción (opcional)</span>
          <input className={c.input} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="1/1 · Vuela" maxLength={48} autoComplete="off" />
        </label>
        {!editing && (
          <div className={c.field}>
            <span className={c.fieldLabel}>Cantidad inicial</span>
            <div className={s.stepRow}>
              <button type="button" className={c.square} onClick={() => setCount((v) => Math.max(0, v - 1))} aria-label="Restar 1 a la cantidad inicial">−</button>
              <span className={`${s.value} num`}>{count}</span>
              <button type="button" className={c.square} onClick={() => setCount((v) => v + 1)} aria-label="Sumar 1 a la cantidad inicial">+</button>
            </div>
          </div>
        )}
        <div className={c.row}>
          {props.onDelete ? (
            <button type="button" className={c.danger} onClick={props.onDelete}>Eliminar</button>
          ) : (
            <button type="button" className={c.ghost} onClick={props.onClose}>Cancelar</button>
          )}
          <button type="submit" className={c.primary} disabled={!valid}>Guardar</button>
        </div>
      </form>
    </Sheet>
  );
}
