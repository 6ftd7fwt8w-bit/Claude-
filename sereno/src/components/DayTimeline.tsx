import type { CSSProperties } from 'react';
import type { AppState, Session } from '../types';
import { catById } from '../types';
import { colorOf } from '../lib/kinds';
import { todayKey } from '../lib/time';
import { sessionsOn, type Interval } from '../lib/scheduler';
import type { CoachRuleId } from '../lib/coach';
import { fmtDuration, minToHm } from '../lib/time';
import { baseBlocks, freeGaps, type Block } from './DayAgenda';
import { CatIcon, Icon, type IconName } from './Icons';
import { sessionLabel } from './TodayView';

const BLOCK_COLOR: Record<Block['kind'], string> = {
  routine: '#F2A74B',
  commute: '#8F9BAE',
  work: '#5B6676',
  pause: '#C2834F',
  meal: '#F0875A',
  relax: '#8E7AD8',
};

const COMBO_TEXT: Record<CoachRuleId, string> = {
  mover: 'Combinación: te activas y luego te concentras',
  respirar: 'Combinación: calma antes del foco',
  paseo: 'Combinación: foco y después naturaleza',
  crear: 'Combinación: caminar suelta las ideas',
  siesta: '',
  pausas: '',
  movil: '',
};

type Row =
  | { kind: 'block'; start: number; end: number; block: Block }
  | { kind: 'session'; start: number; end: number; session: Session }
  | { kind: 'free'; start: number; end: number }
  | { kind: 'now'; start: number; end: number };

/** Altura de la cápsula según lo que dura (así se ve de un vistazo qué ocupa más) */
const capsule = (min: number) => Math.round(Math.max(44, Math.min(150, min * 0.75)));

/**
 * El día como una línea: cada cosa es una cápsula de color con su icono,
 * más alta cuanto más dura, y entre medias tus huecos libres.
 */
export function DayTimeline({
  state,
  date,
  now,
  links,
  onTap,
  onToggle,
  onTapGap,
  onTapBlock,
  simple,
}: {
  /** solo tus cosas (sin comidas, trayectos ni rutina; el trabajo, en pequeño) */
  simple?: boolean;
  state: AppState;
  date: string;
  now?: number;
  links?: Map<string, CoachRuleId>;
  onTap: (s: Session) => void;
  onToggle: (s: Session) => void;
  onTapGap?: (gap: Interval) => void;
  onTapBlock?: (b: Block, minute: number) => void;
}) {
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  const sessions = sessionsOn(state.sessions, date);
  const rows: Row[] = [
    ...baseBlocks(state, date)
      .filter((b) => !simple || b.kind === 'work')
      .map((b): Row => ({ kind: 'block', start: b.start, end: b.end, block: b })),
    ...sessions.map((s): Row => ({ kind: 'session', start: s.start, end: s.start + s.duration, session: s })),
    ...freeGaps(state, date, now != null ? Math.ceil(now / 15) * 15 : 0).map((g): Row => ({ kind: 'free', start: g.start, end: g.end })),
  ].sort((a, b) => a.start - b.start || order(a) - order(b));
  if (now != null) {
    const k = rows.findIndex((r) => r.start > now);
    rows.splice(k < 0 ? rows.length : k, 0, { kind: 'now', start: now, end: now });
  }

  return (
    <div className="timeline">
      <span className="tl-rail" aria-hidden="true" />
      {rows.map((r, k) => {
        if (r.kind === 'now')
          return (
            <div key={`now${k}`} className="tl-now">
              <span className="tl-time">{minToHm(r.start)}</span>
              <span className="tl-now-dot" />
              <span className="tl-now-line" />
              <span className="tl-now-label">Ahora</span>
            </div>
          );
        if (r.kind === 'free')
          return (
            <button key={`f${r.start}`} className="tl-free" onClick={() => onTapGap?.({ start: r.start, end: r.end })}>
              <span className="tl-time" />
              <span className="tl-free-dots" aria-hidden="true" />
              <span className="tl-free-text">
                <Icon name="leaf" size={15} /> {fmtDuration(r.end - r.start)} libres
                {onTapGap && <strong> · Añadir algo</strong>}
              </span>
            </button>
          );
        if (r.kind === 'block') {
          const b = r.block;
          const small = b.kind === 'commute' || b.kind === 'pause';
          return (
            <button
              key={`b${b.start}${b.kind}`}
              className={`tl-row tl-block ${b.kind} ${small ? 'small' : ''} ${b.kind === 'work' ? 'rock' : ''}`}
              style={{ '--c': BLOCK_COLOR[b.kind] } as CSSProperties}
              onClick={() => onTapBlock?.(b, b.start)}
            >
              <span className="tl-time">{minToHm(b.start)}</span>
              <span className="tl-cap" style={{ height: small ? 30 : Math.min(capsule(b.end - b.start), 64) }}>
                <Icon name={(b.icon ?? 'clock') as IconName} size={small ? 15 : 20} />
              </span>
              <span className="tl-body">
                <strong>{b.label}</strong>
                <small>
                  {minToHm(b.start)}–{minToHm(b.end)} · {fmtDuration(b.end - b.start)}
                </small>
              </span>
            </button>
          );
        }
        const s = r.session;
        const t = tasks.get(s.taskId);
        const c = catById(t?.category ?? 'bienestar');
        const done = s.status === 'done';
        const color = colorOf(state, t, todayKey());
        const combo = links?.get(s.id);
        return (
          <div key={s.id} className="tl-group">
            {combo && COMBO_TEXT[combo] && (
              <div className="tl-combo" style={{ '--c': color } as CSSProperties}>
                <span className="tl-time" />
                <span className="tl-combo-chip">
                  <Icon name="spark" size={13} /> {COMBO_TEXT[combo]}
                </span>
              </div>
            )}
            <div className={`tl-row tl-session ${done ? 'done' : ''} ${t?.role === 'obligacion' ? 'rock' : ''}`} style={{ '--c': color } as CSSProperties}>
              <span className="tl-time">{minToHm(s.start)}</span>
              <button className="tl-cap" style={{ height: capsule(s.duration) }} onClick={() => onTap(s)} aria-label={`Abrir ${t?.title ?? ''}`}>
                <CatIcon cat={c.id} title={t?.title} color={color} size={32} />
              </button>
              <button className="tl-body" onClick={() => onTap(s)}>
                <strong>{t?.title}</strong>
                <small>
                  {minToHm(s.start)}–{minToHm(s.start + s.duration)} · {fmtDuration(s.duration)}
                  {t ? ` · ${sessionLabel(state, s)}` : ''}
                </small>
                {s.note && <small className="tl-note">{s.note}</small>}
              </button>
              <button className={`tl-check ${done ? 'on' : ''}`} aria-label={done ? 'Marcar como pendiente' : 'Marcar como hecho'} onClick={() => onToggle(s)}>
                {done && <Icon name="check" size={16} />}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function order(r: Row): number {
  return r.kind === 'block' ? 0 : r.kind === 'session' ? 1 : 2;
}
