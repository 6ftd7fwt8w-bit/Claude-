import { useState, type CSSProperties } from 'react';
import type { CategoryId } from '../types';
import { catById } from '../types';
import { type Interval, type NewTaskInput } from '../lib/scheduler';
import { suggestionsFor } from '../lib/suggest';
import { colorOf } from '../lib/kinds';
import type { AppState } from '../types';
import { detectCategory } from '../lib/parse';
import { fmtDuration, fmtLong, minToHm } from '../lib/time';
import { currentCtx } from '../store';
import { CategoryPicker, DurationPicker, Sheet, TimeSelect } from './ui';
import { CatIcon, CatMark } from './Icons';

/** Tocar una hora de la agenda: añadir algo justo ahí (una cita, un paseo durante una reunión…) */
export function AddAtSheet({
  date,
  start: initialStart,
  learned,
  maxMinutes,
  onAdd,
  onClose,
}: {
  date: string;
  start: number;
  learned?: Record<string, CategoryId>;
  maxMinutes?: number;
  onAdd: (t: NewTaskInput) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [start, setStart] = useState(initialStart);
  const [minutes, setMinutes] = useState(Math.min(maxMinutes ?? 30, 30));
  const [category, setCategory] = useState<CategoryId | null>(null);
  const detected = detectCategory(title, learned) ?? 'gestiones';
  const cat = category ?? detected;
  const add = () => title.trim() && onAdd({ title: title.trim(), category: cat, kind: 'evento', totalMinutes: minutes, date, start });
  return (
    <Sheet title={`Añadir a las ${minToHm(start)}`} onClose={onClose}>
      <p className="muted small cap">{fmtLong(date)}</p>
      <label className="field">
        <span>¿Qué es?</span>
        <input autoFocus value={title} placeholder="Ej.: Dentista, caminar durante la reunión…" onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      </label>
      {title.trim() && (
        <p className="small">
          Lo pongo en <strong><CatMark cat={cat} /> {catById(cat).label}</strong>
        </p>
      )}
      <div className="row2">
        <label className="field">
          <span>Hora</span>
          <TimeSelect value={start} onChange={setStart} label="Hora" />
        </label>
      </div>
      <div className="field">
        <span>Duración</span>
        <DurationPicker value={minutes} onChange={setMinutes} />
      </div>
      <details className="more">
        <summary>Cambiar tipo</summary>
        <CategoryPicker value={cat} onChange={setCategory} />
      </details>
      <button className="btn primary wide" disabled={!title.trim()} onClick={add}>
        Añadir {fmtDuration(minutes)} a las {minToHm(start)}
      </button>
    </Sheet>
  );
}

/** Tocar un hueco libre: adelantar algo pendiente o dedicarlo a una afición */
export function FillGapSheet({
  state,
  gap,
  onPlace,
  onOther,
  onClose,
}: {
  state: AppState;
  date?: string;
  gap: Interval;
  onPlace: (taskId: string) => void;
  onOther: () => void;
  onClose: () => void;
}) {
  const length = gap.end - gap.start;
  const all = suggestionsFor(state, currentCtx().today);
  const top = all.slice(0, 3);
  const rest = all
    .slice(3)
    .sort((a, b) => a.weekPct - b.weekPct)
    .slice(0, 6);
  return (
    <Sheet title={`Libre · ${minToHm(gap.start)}–${minToHm(gap.end)}`} onClose={onClose}>
      <p className="gap-range">{fmtDuration(length)} para ti</p>
      {top.length > 0 && (
        <>
          <p className="gap-h">Sugerido</p>
          <div className="gap-sug">
            {top.map(({ task, reason }) => (
              <button key={task.id} className="gap-sug-item" style={{ '--c': colorOf(state, task, currentCtx().today) } as CSSProperties} onClick={() => onPlace(task.id)}>
                <CatIcon cat={task.category} title={task.title} color={colorOf(state, task, currentCtx().today)} size={38} />
                <span className="grow">
                  <strong>{task.title}</strong>
                  <small>{reason}</small>
                </span>
                <span className="sa-mine-add">+</span>
              </button>
            ))}
          </div>
        </>
      )}
      {rest.length > 0 && (
        <>
          <p className="gap-h">Tus cosas</p>
          <div className="gap-chips">
            {rest.map(({ task }) => (
              <button key={task.id} className="gap-chip" onClick={() => onPlace(task.id)}>
                <CatIcon cat={task.category} title={task.title} color={colorOf(state, task, currentCtx().today)} size={24} />
                {task.title}
              </button>
            ))}
          </div>
        </>
      )}
      <button className="btn soft wide gap-other" onClick={onOther}>
        Otra cosa…
      </button>
    </Sheet>
  );
}
