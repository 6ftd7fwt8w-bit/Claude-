import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AppState, Session } from '../types';
import { bedEff, sessionsOn } from '../lib/scheduler';
import { URGENCY_COLOR, WORK_COLOR, colorOf, isProjectTask, urgencyOf } from '../lib/kinds';
import { addDays, minToHm } from '../lib/time';
import { baseBlocks, freeGaps, type Block } from './DayAgenda';
import type { Interval } from '../lib/scheduler';
import { catById } from '../types';

const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const isWeekend = (d: string) => [0, 6].includes(new Date(`${d}T12:00`).getDay());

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
  onDrop,
  onTapGap,
}: {
  /** en la vista de un día: tocar un hueco libre para llenarlo */
  onTapGap?: (date: string, gap: Interval) => void;
  /** arrastrar una tarea a otro día u hora (mantén pulsado y arrastra) */
  onDrop?: (s: Session, date: string, start: number) => void;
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

  // ---- arrastrar: con ratón, al moverlo; con el dedo, tras mantener pulsado un momento
  const bodyRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ s: Session; x0: number; y0: number; dx: number; dy: number; active: boolean } | null>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;
  const suppressClick = useRef(false);
  const target = (d: NonNullable<typeof drag>) => {
    const rect = bodyRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const colW = (rect.width - 26) / n;
    const col = Math.max(0, Math.min(n - 1, Math.floor((d.x0 + d.dx - rect.left - 26) / colW)));
    const start = Math.max(0, Math.min(1440 - d.s.duration, Math.round((d.s.start + (d.dy / hour) * 60) / 15) * 15));
    return { date: days[col], start };
  };
  useEffect(() => {
    if (!drag) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!drag.active) timer = setTimeout(() => setDrag((d) => (d ? { ...d, active: true } : d)), 280);
    const move = (x: number, y: number, ev?: Event) => {
      const d = dragRef.current;
      if (!d) return;
      const dx = x - d.x0;
      const dy = y - d.y0;
      if (!d.active && Math.hypot(dx, dy) > 8) {
        // se ha movido antes de tiempo: era un scroll, no un arrastre
        if (ev?.type === 'touchmove') return setDrag(null);
        setDrag({ ...d, dx, dy, active: true });
        return;
      }
      if (d.active) {
        ev?.preventDefault();
        setDrag({ ...d, dx, dy });
      }
    };
    const end = () => {
      const d = dragRef.current;
      setDrag(null);
      if (!d || !d.active || !onDrop) return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 50);
      const t = target(d);
      if (t && (t.date !== d.s.date || t.start !== d.s.start)) onDrop(d.s, t.date, t.start);
    };
    const tm = (e: TouchEvent) => move(e.touches[0].clientX, e.touches[0].clientY, e);
    const mm = (e: MouseEvent) => move(e.clientX, e.clientY);
    window.addEventListener('touchmove', tm, { passive: false });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    window.addEventListener('mousemove', mm);
    window.addEventListener('mouseup', end);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('touchmove', tm);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
      window.removeEventListener('mousemove', mm);
      window.removeEventListener('mouseup', end);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.s.id, drag?.active]);
  const dropAt = drag?.active ? target(drag) : null;

  return (
    <div className={`wg ${single ? 'single' : ''}`}>
      <div className="wg-head" style={{ gridTemplateColumns: `26px repeat(${n}, 1fr)` }}>
        <span />
        {days.map((d) => (
          <button key={d} className={`wg-day ${d === today ? 'today' : ''} ${!single && isWeekend(d) ? 'weekend' : ''}`} onClick={() => onDay?.(d)}>
            <small>{DAYS[(new Date(`${d}T12:00`).getDay() + 6) % 7]}</small>
            <strong>{Number(d.slice(8))}</strong>
          </button>
        ))}
      </div>
      <div className="wg-body" ref={bodyRef} style={{ height: y(to) + 6 }}>
        {hours.map((h) => (
          <div key={h} className="wg-hour" style={{ top: y(h) }}>
            <span>{h % 120 === from % 120 ? minToHm(h).slice(0, 2) : ''}</span>
          </div>
        ))}
        {days.map((d, i) => (
          <div key={d} className={`wg-col ${!single && isWeekend(d) ? 'weekend' : ''}`} style={{ left: `calc(26px + (100% - 26px) * ${i / n})`, width: `calc((100% - 26px) / ${n})` }}>
            {baseBlocks(state, d)
              .filter((b) => b.kind === 'work' || b.kind === 'meal' || b.kind === 'relax')
              .map((b) => (
                <button
                  type="button"
                  key={`${b.kind}${b.start}`}
                  className={`wg-ev ${b.kind === 'relax' ? 'relax' : 'rock'}`}
                  style={{ top: y(b.start), height: Math.max(8, y(b.end) - y(b.start) - 1), '--c': b.kind === 'work' ? WORK_COLOR : b.kind === 'meal' ? catById('basicos').color : '#8E7AD8' } as CSSProperties}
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
                const h = Math.max(13, y(s.start + s.duration) - y(s.start) - 1);
                const dragging = drag?.active && drag.s.id === s.id;
                const proj = !!t && isProjectTask(t);
                const canDrag = !!onDrop && s.status !== 'done';
                return (
                  <button
                    key={s.id}
                    className={`wg-ev ${t?.role === 'obligacion' ? 'rock' : ''} ${proj ? 'is-proj' : ''} ${s.status === 'done' ? 'done' : ''} ${dragging ? 'dragging' : ''}`}
                    style={{ top: y(s.start), height: h, '--c': colorOf(state, t, today), transform: dragging ? `translate(${drag!.dx}px, ${drag!.dy}px)` : undefined } as CSSProperties}
                    onTouchStart={canDrag ? (e) => setDrag({ s, x0: e.touches[0].clientX, y0: e.touches[0].clientY, dx: 0, dy: 0, active: false }) : undefined}
                    onMouseDown={canDrag ? (e) => setDrag({ s, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, active: false }) : undefined}
                    onContextMenu={(e) => canDrag && e.preventDefault()}
                    onClick={() => !suppressClick.current && onTap?.(s)}
                    title={`${t?.title} ${minToHm(s.start)}–${minToHm(s.start + s.duration)}`}
                  >
                    {s.status === 'done' && <i className="wg-tick" aria-label="Hecha">✓</i>}
                    {proj && <i className="wg-prog" style={{ width: `${Math.round(urgencyOf(state, t!, today).pct * 100)}%` }} aria-hidden="true" />}
                    {proj && <i className="wg-urg" style={{ background: URGENCY_COLOR[urgencyOf(state, t!, today).level] }} aria-label="Urgencia" />}
                    {(
                      <span style={single ? { WebkitLineClamp: Math.max(1, Math.floor((h - 4) / 16)) } : { WebkitLineClamp: Math.max(1, Math.floor((h - 3) / 9)) }}>
                        {t?.title}
                        {single && <small> {minToHm(s.start)}–{minToHm(s.start + s.duration)}</small>}
                      </span>
                    )}
                  </button>
                );
              })}
            {single &&
              onTapGap &&
              d >= today &&
              freeGaps(state, d, d === today && now != null ? Math.ceil(now / 15) * 15 : 0).map((g) => (
                <button key={`g${g.start}`} type="button" className="wg-free" style={{ top: y(g.start) + 2, height: Math.max(14, y(g.end) - y(g.start) - 4) }} onClick={() => onTapGap(d, g)}>
                  Libre · {minToHm(g.start)}–{minToHm(g.end)} <b>+</b>
                </button>
              ))}
            {now != null && d === today && now >= from && now <= to && <span className="wg-now" style={{ top: y(now) }} aria-hidden="true" />}
            {dropAt && dropAt.date === d && drag && (
              <span className="wg-drop" style={{ top: y(dropAt.start), height: Math.max(13, y(dropAt.start + drag.s.duration) - y(dropAt.start)) }}>
                {minToHm(dropAt.start)}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Leyenda mínima: lo rayado no se mueve y los proyectos cambian de color según vas */
export function ColorLegend({ compact }: { compact?: boolean; state?: AppState }) {
  return (
    <div className={`legend2 ${compact ? 'compact' : ''}`}>
      <span>
        <i className="lg2 rock" style={{ '--c': '#8797AD' } as CSSProperties} /> No se mueve
      </span>
      <span>
        <i className="lg2 proj-mark" style={{ '--c': '#5B7FD6' } as CSSProperties} /> Proyecto <i className="lg-dots" /> urgencia
      </span>
    </div>
  );
}
