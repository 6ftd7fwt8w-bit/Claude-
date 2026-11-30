import { useState, type CSSProperties } from 'react';
import type { AppState } from '../types';
import { CATEGORIES, catById } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
import { addDays, fmtDuration, fmtShort, hmToMin, minToHm, todayKey } from '../lib/time';
import { toDraft, toTask, type Draft, type When } from './QuickCapture';
import { CatIcon, Icon } from './Icons';
import { Sheet } from './ui';

const EXAMPLES = ['Comer con mis padres el sábado de 10 a 2', 'Llamar a mamá mañana a las 20:00', 'Ir al gimnasio 3 veces por semana', 'Renovar el DNI'];
const DAYS: { id: When; label: string }[] = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'manana', label: 'Mañana' },
  { id: 'semana', label: 'Esta semana' },
  { id: 'sinprisa', label: 'Sin prisa' },
];
const DURATIONS = [15, 30, 60, 120];

/**
 * Añadir en una sola pantalla: escribes, ves cómo lo he entendido y pulsas «Añadir».
 * Todo lo demás (día, hora, duración, si se repite) se cambia de un toque.
 */
export function SimpleAdd({
  state,
  initialText,
  defaultDate,
  onAdd,
  onClose,
}: {
  state: AppState;
  initialText?: string;
  defaultDate?: string;
  onAdd: (task: NewTaskInput, learned?: { title: string; category: Draft['category'] }) => string | undefined;
  onClose: () => void;
}) {
  const today = todayKey();
  const [text, setText] = useState(initialText ?? '');
  const [d, setD] = useState<Touchable | null>(() => (initialText ? normal(toDraft(initialText, today, state.learned, state.favorites, defaultDate)) : null));
  const [picking, setPicking] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const write = (t: string) => {
    setText(t);
    if (!t.trim()) return setD(null);
    const next = normal(toDraft(t, today, state.learned, state.favorites, defaultDate));
    // lo que la persona ya ha tocado a mano se respeta
    setD((old) => (old && old.touched ? { ...next, ...pick(old) } : next));
  };
  const set = (patch: Partial<Draft>) => setD((x) => (x ? { ...x, ...patch, touched: true } : x));

  const add = () => {
    if (!d || !d.title.trim()) return;
    const msg = onAdd(toTask(d, today), d.detected !== d.category ? { title: d.title, category: d.category } : undefined);
    setDone(msg?.replace(/ Ojo: .*$/, '').replace(/ Para hacerle sitio.*$/, '') ?? 'Añadido');
  };

  if (done)
    return (
      <Sheet title="" onClose={onClose}>
        <div className="sa-done">
          <span className="sa-done-icon">
            <Icon name="check" size={34} />
          </span>
          <p className="h3">¡Apuntado!</p>
          <p className="muted">{done}</p>
          <button
            className="btn primary wide"
            onClick={() => {
              setDone(null);
              setText('');
              setD(null);
            }}
          >
            Añadir otra cosa
          </button>
          <button className="btn ghost wide" onClick={onClose}>
            Listo
          </button>
        </div>
      </Sheet>
    );

  const cat = d ? catById(d.category) : null;
  const whenLabel = d ? (d.mode === 'fijo' || d.when === 'fecha' ? fmtShort(d.date) : DAYS.find((x) => x.id === d.when)?.label ?? 'Esta semana') : '';
  return (
    <Sheet title="Añadir" onClose={onClose}>
      <input className="sa-input" autoFocus value={text} placeholder="¿Qué quieres hacer?" onChange={(e) => write(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />

      {!d && (
        <div className="sa-examples">
          <span className="muted small">Por ejemplo:</span>
          {EXAMPLES.map((e) => (
            <button key={e} className="sa-example" onClick={() => write(e)}>
              {e}
            </button>
          ))}
        </div>
      )}

      {d && cat && (
        <div className="sa-card" style={{ '--cat': cat.color } as CSSProperties}>
          <button className="sa-head" onClick={() => setPicking((x) => !x)} aria-label="Cambiar tipo">
            <CatIcon cat={d.category} title={d.title} size={44} />
            <span className="grow">
              <strong>{d.title || '…'}</strong>
              <small>
                {cat.label} · <u>cambiar</u>
              </small>
            </span>
          </button>
          {picking && (
            <div className="sa-cats">
              {CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  className={d.category === c.id ? 'on' : ''}
                  onClick={() => {
                    set({ category: c.id });
                    setPicking(false);
                  }}
                >
                  <CatIcon cat={c.id} size={34} />
                  <span>{c.label.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          )}

          <Row icon="calendar" label="Cuándo" value={whenLabel}>
            {DAYS.map((x) => (
              <button
                key={x.id}
                className={`chip ${(d.when ?? 'semana') === x.id && d.mode !== 'fijo' ? 'on' : d.mode === 'fijo' && ((x.id === 'hoy' && d.date === today) || (x.id === 'manana' && d.date === addDays(today, 1))) ? 'on' : ''}`}
                onClick={() => {
                  if (x.id === 'hoy' || x.id === 'manana') set({ when: x.id, date: x.id === 'hoy' ? today : addDays(today, 1) });
                  else set({ when: x.id, mode: 'hueco' });
                }}
              >
                {x.label}
              </button>
            ))}
            <input
              type="date"
              className="sa-date"
              aria-label="Elegir día"
              value={d.date}
              onChange={(e) => e.target.value && set({ date: e.target.value, when: 'fecha' })}
            />
          </Row>

          <Row icon="clock" label="Hora" value={d.mode === 'fijo' ? minToHm(d.start) : 'Me busca hueco'}>
            <button className={`chip ${d.mode === 'hueco' ? 'on' : ''}`} onClick={() => set({ mode: 'hueco' })}>
              Búscame hueco
            </button>
            <input
              type="time"
              className={`sa-time ${d.mode === 'fijo' ? 'on' : ''}`}
              aria-label="A una hora concreta"
              value={minToHm(d.start)}
              onChange={(e) => e.target.value && set({ mode: 'fijo', start: hmToMin(e.target.value), when: d.when === 'semana' || d.when === 'sinprisa' || !d.when ? 'hoy' : d.when })}
            />
          </Row>

          <Row icon="star" label="Dura" value={fmtDuration(d.minutes)}>
            {[...new Set([...DURATIONS, d.minutes])].sort((a, b) => a - b).map((m) => (
              <button key={m} className={`chip ${d.minutes === m ? 'on' : ''}`} onClick={() => set({ minutes: m })}>
                {fmtDuration(m)}
              </button>
            ))}
          </Row>

          <Row icon="calendar" label="Se repite" value={d.repeat === 'no' ? 'No' : d.repeat === 'semana' ? `${d.times}× semana` : `${d.times}× mes`}>
            {(
              [
                ['no', 'No'],
                ['semana', 'Cada semana'],
                ['mes', 'Cada mes'],
              ] as const
            ).map(([v, l]) => (
              <button key={v} className={`chip ${d.repeat === v ? 'on' : ''}`} onClick={() => set({ repeat: v, times: v === 'no' ? d.times : d.times || 1 })}>
                {l}
              </button>
            ))}
            {d.repeat !== 'no' && d.mode === 'hueco' && (
              <span className="sa-times">
                <button onClick={() => set({ times: Math.max(1, d.times - 1) })}>−</button>
                {d.times}×
                <button onClick={() => set({ times: Math.min(7, d.times + 1) })}>+</button>
              </span>
            )}
          </Row>
        </div>
      )}

      <button className="btn primary wide sa-go" disabled={!d?.title.trim()} onClick={add}>
        <Icon name="plus" size={20} /> Añadir
      </button>
    </Sheet>
  );
}

/** Fila desplegable: muestra el valor; al tocarla, enseña las opciones */
function Row({ icon, label, value, children }: { icon: 'calendar' | 'clock' | 'star'; label: string; value: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`sa-row ${open ? 'open' : ''}`}>
      <button className="sa-row-head" onClick={() => setOpen((x) => !x)}>
        <Icon name={icon} size={18} />
        <span className="grow">{label}</span>
        <strong>{value}</strong>
        <span className="sa-chev">›</span>
      </button>
      {open && <div className="sa-row-body">{children}</div>}
    </div>
  );
}

type Touchable = Draft & { touched?: boolean };
/** por defecto, lo que no tiene fecha ni hora va a «esta semana» */
function normal(d: Draft): Touchable {
  return d.mode === 'hueco' && !d.when && d.repeat === 'no' ? { ...d, when: 'semana' } : d;
}
function pick(d: Touchable): Partial<Draft> {
  const { title: _t, detected: _d, big: _b, ...rest } = d;
  return rest;
}
