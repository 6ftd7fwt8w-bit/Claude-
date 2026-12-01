import { useEffect, useState } from 'react';
import type { AppState, Session } from '../types';
import { catById } from '../types';
import { dayLoad, energyFor, sessionsOn, type Interval } from '../lib/scheduler';
import { LEVEL_TEXT } from '../lib/tips';
import { addDays, fmtDuration, fmtLong, fmtMonth, fmtShort, fromKey, monthKey, nowMinutes, pad, weekStart } from '../lib/time';
import type { Block } from './DayAgenda';
import { Icon } from './Icons';
import { ColorLegend, WeekGrid } from './WeekGrid';

const WEEK = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export function CalendarView({
  state,
  today,
  onTap,
  onTapBlock,
  onAddDay,
  onDrop,
  onTapGap,
}: {
  onDrop: (s: Session, date: string, start: number) => void;
  onTapGap: (date: string, gap: Interval) => void;
  state: AppState;
  today: string;
  onTap: (s: Session) => void;
  onTapBlock: (date: string, b: Block, minute: number) => void;
  onAddDay: (date: string) => void;
}) {
  const [month, setMonth] = useState(monthKey(today));
  const [selected, setSelected] = useState(today);
  const [mode, setMode] = useState<'dia' | 'semana' | 'mes'>('semana');
  const [week, setWeek] = useState(weekStart(today));
  // en el día de hoy, llevar la vista a la hora actual
  useEffect(() => {
    if (mode !== 'dia' || selected !== today) return;
    const t = setTimeout(() => document.querySelector('.wg.single .wg-now')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 200);
    return () => clearTimeout(t);
  }, [mode, selected, today]);

  const first = `${month}-01`;
  const gridStart = weekStart(first);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const lastRowNeeded = cells.findIndex((d, i) => i % 7 === 0 && monthKey(d) > month);
  const visible = lastRowNeeded > 0 ? cells.slice(0, lastRowNeeded) : cells;

  const shift = (n: number) => {
    const d = fromKey(first);
    d.setMonth(d.getMonth() + n);
    setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
  };

  const taskCat = new Map(state.tasks.map((t) => [t.id, t.category]));
  const sel = dayLoad(state, selected);
  const selSessions = sessionsOn(state.sessions, selected);

  const detail = (
    <section className="card day-detail">
      <p className="eyebrow cap">{fmtLong(selected)}</p>
      <p className={`level-chip ${sel.level}`}>
        {LEVEL_TEXT[sel.level]} · {fmtDuration(sel.planned)} de {fmtDuration(sel.capacity)} disponibles
        {selected <= today && state.energy[selected] != null ? ` · energía ${energyFor(state, selected)}%` : ''}
      </p>
      {selSessions.length === 0 && <p className="muted">Nada por aquí. Día libre (o para liarla).</p>}
      {selected >= today && (
        <button className="add-day" onClick={() => onAddDay(selected)}>
          <Icon name="plus" size={18} /> Añadir tarea {selected === today ? 'hoy' : `el ${fmtShort(selected).toLowerCase()}`}
        </button>
      )}
      <WeekGrid state={state} week={selected} days={[selected]} today={today} hour={48} now={selected === today ? nowMinutes() : undefined} onTap={onTap} onTapBlock={onTapBlock} />
    </section>
  );

  return (
    <div className="view">
      <div className="segmented three">
        {(
          [
            ['dia', 'Día'],
            ['semana', 'Semana'],
            ['mes', 'Mes'],
          ] as const
        ).map(([m, l]) => (
          <button key={m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
            {l}
          </button>
        ))}
      </div>

      {mode === 'semana' && (
        <>
          <header className="cal-head">
            <button className="icon-btn" onClick={() => setWeek(addDays(week, -7))} aria-label="Semana anterior">
              ‹
            </button>
            <h1 className="cap week-title">
              {fmtShort(week).replace(/^\S+ /, '')} – {fmtShort(addDays(week, 6)).replace(/^\S+ /, '')}
            </h1>
            <button className="icon-btn" onClick={() => setWeek(addDays(week, 7))} aria-label="Semana siguiente">
              ›
            </button>
          </header>
          <div className="card wg-card">
            <WeekGrid
              state={state}
              week={week}
              today={today}
              onTap={onTap}
              onTapBlock={onTapBlock}
              onDrop={onDrop}
              onDay={(d) => {
                setSelected(d);
                setMode('dia');
              }}
            />
          </div>
          <ColorLegend state={state} />
        </>
      )}

      {mode === 'dia' && (
        <>
          <header className="cal-head">
            <button className="icon-btn" onClick={() => setSelected(addDays(selected, -1))} aria-label="Día anterior">
              ‹
            </button>
            <h1 className="cap week-title">{selected === today ? 'Hoy' : fmtShort(selected)}</h1>
            <button className="icon-btn" onClick={() => setSelected(addDays(selected, 1))} aria-label="Día siguiente">
              ›
            </button>
          </header>
          {selected >= today && (
            <button className="add-day" onClick={() => onAddDay(selected)}>
              <Icon name="plus" size={18} /> Añadir tarea {selected === today ? 'hoy' : `el ${fmtShort(selected).toLowerCase()}`}
            </button>
          )}
          <div className="card wg-card">
            <WeekGrid
              state={state}
              week={week}
              days={[selected]}
              today={today}
              hour={60}
              now={selected === today ? nowMinutes() : undefined}
              onTap={onTap}
              onTapBlock={onTapBlock}
              onDrop={onDrop}
              onTapGap={onTapGap}
            />
          </div>
          <ColorLegend state={state} />
        </>
      )}

      {mode === 'mes' && (
        <>
          <header className="cal-head">
            <button className="icon-btn" onClick={() => shift(-1)} aria-label="Mes anterior">
              ‹
            </button>
            <h1 className="cap">{fmtMonth(month)}</h1>
            <button className="icon-btn" onClick={() => shift(1)} aria-label="Mes siguiente">
              ›
            </button>
          </header>
          <div className="cal-grid">
            {WEEK.map((w) => (
              <div key={w} className="cal-wd">
                {w}
              </div>
            ))}
            {visible.map((d) => {
              const inMonth = monthKey(d) === month;
              const load = dayLoad(state, d);
              const cats = [...new Set(sessionsOn(state.sessions, d).map((s) => taskCat.get(s.taskId)))].slice(0, 4);
              return (
                <button
                  key={d}
                  className={`cal-day ${load.level} ${inMonth ? '' : 'out'} ${d === today ? 'today' : ''} ${d === selected ? 'sel' : ''} ${d < today ? 'past' : ''}`}
                  onClick={() => setSelected(d)}
                  aria-label={`${fmtLong(d)}: ${LEVEL_TEXT[load.level]}`}
                >
                  <span className="num">{Number(d.slice(8))}</span>
                  <span className="dots">{cats.map((c) => c && <i key={c} style={{ background: catById(c).color }} />)}</span>
                </button>
              );
            })}
          </div>
          {detail}
        </>
      )}
    </div>
  );
}

