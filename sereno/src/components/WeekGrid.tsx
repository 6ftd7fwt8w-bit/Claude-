import type { CSSProperties } from 'react';
import type { AppState, Session } from '../types';
import { bedEff, sessionsOn } from '../lib/scheduler';
import { ASPIRATION_COLOR, BANAL_COLOR, ROCK_COLORS, URGENCY_COLOR, WORK_COLOR, colorOf } from '../lib/kinds';
import { addDays, minToHm } from '../lib/time';
import { baseBlocks } from './DayAgenda';

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

/** Semana completa tipo Outlook: 7 columnas, horas a la izquierda y cada cosa con su color */
export function WeekGrid({
  state,
  week,
  today,
  hour = 34,
  onTap,
  onDay,
  only,
}: {
  state: AppState;
  week: string;
  today: string;
  hour?: number;
  onTap?: (s: Session) => void;
  onDay?: (date: string) => void;
  /** mostrar solo obligaciones (para la encuesta) */
  only?: 'obligaciones';
}) {
  const p = state.profile!;
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const from = Math.floor(p.wake / 60) * 60;
  const to = Math.min(1440, Math.ceil(bedEff(p) / 60) * 60);
  const y = (m: number) => ((Math.max(from, Math.min(to, m)) - from) / 60) * hour;
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);
  return (
    <div className="wg">
      <div className="wg-head">
        <span />
        {days.map((d, i) => (
          <button key={d} className={`wg-day ${d === today ? 'today' : ''} ${i >= 5 ? 'weekend' : ''}`} onClick={() => onDay?.(d)}>
            <small>{DAYS[i]}</small>
            <strong>{Number(d.slice(8))}</strong>
          </button>
        ))}
      </div>
      <div className="wg-body" style={{ height: y(to) + 6 }}>
        {hours.map((h) => (
          <div key={h} className="wg-hour" style={{ top: y(h) }}>
            <span>{h % 120 === from % 120 ? minToHm(h).slice(0, 2) : ''}</span>
          </div>
        ))}
        {days.map((d, i) => (
          <div key={d} className={`wg-col ${i >= 5 ? 'weekend' : ''}`} style={{ left: `calc(26px + (100% - 26px) * ${i / 7})`, width: `calc((100% - 26px) / 7)` }}>
            {baseBlocks(state, d)
              .filter((b) => b.kind === 'work' || b.kind === 'meal' || b.kind === 'relax')
              .map((b) => (
                <div
                  key={`${b.kind}${b.start}`}
                  className={`wg-ev ${b.kind === 'relax' ? 'relax' : 'rock'}`}
                  style={{ top: y(b.start), height: Math.max(8, y(b.end) - y(b.start) - 1), '--c': b.kind === 'work' ? WORK_COLOR : b.kind === 'meal' ? ROCK_COLORS[1] : '#8E7AD8' } as CSSProperties}
                  title={`${b.label} ${minToHm(b.start)}–${minToHm(b.end)}`}
                >
                  {y(b.end) - y(b.start) >= 12 && b.kind !== 'relax' && <span style={{ WebkitLineClamp: Math.max(1, Math.floor((y(b.end) - y(b.start) - 3) / 9)) }}>{b.label}</span>}
                </div>
              ))}
            {sessionsOn(state.sessions, d)
              .filter((s) => !only || tasks.get(s.taskId)?.role === 'obligacion')
              .map((s) => {
                const t = tasks.get(s.taskId);
                const h = Math.max(10, y(s.start + s.duration) - y(s.start) - 1);
                return (
                  <button
                    key={s.id}
                    className={`wg-ev ${t?.role === 'obligacion' ? 'rock' : ''} ${s.status === 'done' ? 'done' : ''}`}
                    style={{ top: y(s.start), height: h, '--c': colorOf(state, t, today) } as CSSProperties}
                    onClick={() => onTap?.(s)}
                    title={`${t?.title} ${minToHm(s.start)}–${minToHm(s.start + s.duration)}`}
                  >
                    {s.status === 'done' && <i className="wg-tick" aria-label="Hecha">✓</i>}
                    {h >= 12 && <span style={{ WebkitLineClamp: Math.max(1, Math.floor((h - 3) / 9)) }}>{t?.title}</span>}
                  </button>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Qué significa cada color */
export function ColorLegend({ compact }: { compact?: boolean }) {
  return (
    <div className={`legend2 ${compact ? 'compact' : ''}`}>
      <span>
        <i className="lg2 rock" style={{ '--c': ROCK_COLORS[0] } as CSSProperties} /> Rocas (no se mueven)
      </span>
      <span>
        <i className="lg2" style={{ '--c': ASPIRATION_COLOR } as CSSProperties} /> Tus retos
      </span>
      <span>
        <i className="lg2" style={{ '--c': BANAL_COLOR } as CSSProperties} /> Banalidades
      </span>
      <span>
        <i className="lg2 grad" style={{ background: `linear-gradient(90deg, ${URGENCY_COLOR.verde}, ${URGENCY_COLOR.amarillo}, ${URGENCY_COLOR.rojo})` }} /> Proyectos: verde = hay margen, rojo = ¡ya!
      </span>
    </div>
  );
}
