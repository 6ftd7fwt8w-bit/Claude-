import type { CSSProperties } from 'react';
import type { AppState, Session } from '../types';
import { bedEff, sessionsOn } from '../lib/scheduler';
import { ASPIRATION_COLOR, BANAL_COLOR, ROCK_COLORS, URGENCY_COLOR, WORK_COLOR, colorOf } from '../lib/kinds';
import { addDays, minToHm } from '../lib/time';
import { baseBlocks, type Block } from './DayAgenda';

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
  days: daysProp,
  now,
  onTapBlock,
}: {
  /** días a mostrar (por defecto, la semana entera). Con uno solo se ve como un día grande */
  days?: string[];
  /** minutos actuales (línea roja de «ahora» en el día de hoy) */
  now?: number;
  /** tocar una roca (trabajo, comida…) para cambiarla */
  onTapBlock?: (date: string, b: Block, minute: number) => void;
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
  const days = daysProp ?? Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const n = days.length;
  const single = n === 1;
  const from = Math.floor(p.wake / 60) * 60;
  const to = Math.min(1440, Math.ceil(bedEff(p) / 60) * 60);
  const y = (m: number) => ((Math.max(from, Math.min(to, m)) - from) / 60) * hour;
  const hours = Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60);
  return (
    <div className={`wg ${single ? 'single' : ''}`}>
      <div className="wg-head" style={{ gridTemplateColumns: `26px repeat(${n}, 1fr)` }}>
        <span />
        {days.map((d, i) => (
          <button key={d} className={`wg-day ${d === today ? 'today' : ''} ${!single && i >= 5 ? 'weekend' : ''}`} onClick={() => onDay?.(d)}>
            <small>{DAYS[(new Date(`${d}T12:00`).getDay() + 6) % 7]}</small>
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
          <div key={d} className={`wg-col ${!single && i >= 5 ? 'weekend' : ''}`} style={{ left: `calc(26px + (100% - 26px) * ${i / n})`, width: `calc((100% - 26px) / ${n})` }}>
            {baseBlocks(state, d)
              .filter((b) => b.kind === 'work' || b.kind === 'meal' || b.kind === 'relax')
              .map((b) => (
                <button
                  type="button"
                  key={`${b.kind}${b.start}`}
                  className={`wg-ev ${b.kind === 'relax' ? 'relax' : 'rock'}`}
                  style={{ top: y(b.start), height: Math.max(8, y(b.end) - y(b.start) - 1), '--c': b.kind === 'work' ? WORK_COLOR : b.kind === 'meal' ? ROCK_COLORS[1] : '#8E7AD8' } as CSSProperties}
                  title={`${b.label} ${minToHm(b.start)}–${minToHm(b.end)}`}
                  onClick={() => onTapBlock?.(d, b, b.start)}
                  aria-label={`${b.label} ${minToHm(b.start)}–${minToHm(b.end)}`}
                >
                  {y(b.end) - y(b.start) >= 12 && (single || b.kind !== 'relax') && (
                    <span style={single ? undefined : { WebkitLineClamp: Math.max(1, Math.floor((y(b.end) - y(b.start) - 3) / 9)) }}>
                      {b.label}
                      {single && <small> {minToHm(b.start)}–{minToHm(b.end)}</small>}
                    </span>
                  )}
                </button>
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
                    {h >= 12 && (
                      <span style={single ? { WebkitLineClamp: Math.max(1, Math.floor((h - 4) / 16)) } : { WebkitLineClamp: Math.max(1, Math.floor((h - 3) / 9)) }}>
                        {t?.title}
                        {single && <small> {minToHm(s.start)}–{minToHm(s.start + s.duration)}</small>}
                      </span>
                    )}
                  </button>
                );
              })}
            {now != null && d === today && now >= from && now <= to && <span className="wg-now" style={{ top: y(now) }} aria-hidden="true" />}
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
