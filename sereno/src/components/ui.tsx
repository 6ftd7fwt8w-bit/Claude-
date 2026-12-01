import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CATEGORIES, type CategoryId } from '../types';
import { minToHm } from '../lib/time';
import { CatMark, Icon } from './Icons';

export function Sheet({ title, onClose, children }: { title?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        {title && (
          <div className="sheet-head">
            <h2>{title}</h2>
            <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
              ✕
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Toast({ text, onDone }: { text: string; onDone: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDone, 4200);
    return () => clearTimeout(t);
  }, [text, onDone]);
  return (
    <div className="toast" role="status" onClick={onDone}>
      {text}
    </div>
  );
}

export function TimeInput({ label, value, onChange, from, nextDay }: { label: string; value: number; onChange: (v: number) => void; from?: number; nextDay?: string }) {
  return (
    <label className="field">
      {label && <span>{label}</span>}
      <TimeSelect value={value} onChange={onChange} label={label || 'Hora'} from={from} nextDay={nextDay} />
    </label>
  );
}

/**
 * Elegir hora como en la alarma del iPhone: tocas la hora y salen dos ruedas
 * (horas y minutos) que giras con el dedo. Las horas dan la vuelta (23 → 00 → 01),
 * así acostarse a la 01:00 está a un gesto.
 */
export function TimeSelect({ value, onChange, label, from = 0, nextDay, placeholder }: { value: number; onChange: (m: number) => void; label: string; from?: number; nextDay?: string; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const late = from > 0 && value < from && value < 8 * 60 && nextDay;
  return (
    <>
      <button
        type="button"
        className="time-select"
        aria-label={`${label}: ${minToHm(value)}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {placeholder ?? minToHm(value)}
        {!placeholder && late && <small className="ts-late"> {nextDay}</small>}
      </button>
      {open &&
        createPortal(
          <TimeWheels
            title={label}
            value={value}
            onClose={() => setOpen(false)}
            onPick={(m) => {
              setOpen(false);
              if (m !== value || placeholder) onChange(m);
            }}
          />,
          document.body,
        )}
    </>
  );
}

const ROW = 44;
const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

function TimeWheels({ title, value, onPick, onClose }: { title: string; value: number; onPick: (m: number) => void; onClose: () => void }) {
  const [h, setH] = useState(Math.floor(value / 60) % 24);
  const [m, setM] = useState(Math.round((value % 60) / 5) * 5 >= 60 ? 55 : Math.round((value % 60) / 5) * 5);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <div className="wheel-overlay" onClick={(e) => (e.stopPropagation(), onClose())} role="dialog" aria-label={title}>
      <div className="wheel-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="wheel-head">
          <button type="button" className="wheel-cancel" onClick={onClose}>
            Cancelar
          </button>
          <strong>{title}</strong>
          <button type="button" className="wheel-ok" onClick={() => onPick(h * 60 + m)}>
            Listo
          </button>
        </div>
        <div className="wheels">
          <span className="wheel-band" aria-hidden="true" />
          <Wheel items={HOURS} value={h} onChange={setH} loop label="Horas" />
          <span className="wheel-colon">:</span>
          <Wheel items={MINUTES} value={m} onChange={setM} loop label="Minutos" />
        </div>
      </div>
    </div>
  );
}

/** Una rueda con imán (scroll-snap). Si `loop`, la lista se repite y se recoloca sola en el centro. */
function Wheel({ items, value, onChange, loop, label }: { items: number[]; value: number; onChange: (v: number) => void; loop?: boolean; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const copies = loop ? 7 : 1;
  const mid = Math.floor(copies / 2) * items.length;
  const list = Array.from({ length: copies * items.length }, (_, i) => items[i % items.length]);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const [active, setActive] = useState(mid + Math.max(0, items.indexOf(value)));

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = (mid + Math.max(0, items.indexOf(value))) * ROW;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    const idx = Math.round(el.scrollTop / ROW);
    setActive(idx);
    onChange(list[Math.max(0, Math.min(list.length - 1, idx))]);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      // al parar, si nos hemos alejado mucho del centro, volvemos a la copia del medio (sin que se note)
      if (!loop || !ref.current) return;
      const i = Math.round(ref.current.scrollTop / ROW);
      const centered = mid + (i % items.length);
      if (Math.abs(centered - i) >= items.length) {
        ref.current.scrollTop = centered * ROW;
        setActive(centered);
      }
    }, 160);
  };

  return (
    <div className="wheel" ref={ref} onScroll={onScroll} role="listbox" aria-label={label}>
      <div style={{ height: ROW * 2 }} />
      {list.map((v, i) => (
        <button
          type="button"
          key={i}
          role="option"
          aria-selected={i === active}
          className={`wheel-item ${i === active ? 'on' : Math.abs(i - active) === 1 ? 'near' : ''}`}
          onClick={() => ref.current?.scrollTo({ top: i * ROW, behavior: 'smooth' })}
        >
          {String(v).padStart(2, '0')}
        </button>
      ))}
      <div style={{ height: ROW * 2 }} />
    </div>
  );
}

export function NumberChips({
  value,
  options,
  onChange,
  fmt,
}: {
  value: number;
  options: number[];
  onChange: (v: number) => void;
  fmt: (v: number) => string;
}) {
  return (
    <div className="chips">
      {options.map((o) => (
        <button key={o} type="button" className={`chip ${o === value ? 'on' : ''}`} onClick={() => onChange(o)}>
          {fmt(o)}
        </button>
      ))}
    </div>
  );
}

export function CategoryPicker({ value, onChange }: { value: CategoryId; onChange: (c: CategoryId) => void }) {
  return (
    <div className="chips">
      {CATEGORIES.map((c) => (
        <button
          key={c.id}
          type="button"
          className={`chip ${c.id === value ? 'on' : ''}`}
          style={{ '--chip': c.color } as CSSProperties}
          onClick={() => onChange(c.id)}
        >
          <CatMark cat={c.id} /> {c.label}
        </button>
      ))}
    </div>
  );
}

/** Confirmación amable (en lugar de window.confirm, que algunos entornos bloquean) */
export function Confirm({
  text,
  yes,
  onYes,
  onClose,
}: {
  text: string;
  yes: string;
  onYes: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet onClose={onClose}>
      <p className="confirm-text">{text}</p>
      <button
        className="btn primary wide"
        onClick={() => {
          onClose();
          onYes();
        }}
      >
        {yes}
      </button>
      <button className="btn ghost wide" onClick={onClose}>
        Mejor no
      </button>
    </Sheet>
  );
}

/** Anillo de progreso */
export function Ring({ value, size = 64, label }: { value: number; size?: number; label?: string }) {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="ring" aria-label={label}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth="7" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--accent)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.min(1, value))}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        style={{ transition: 'stroke-dashoffset .8s ease' }}
      />
      <text x="50%" y="54%" textAnchor="middle" dominantBaseline="middle" className="ring-text">
        {Math.round(value * 100)}%
      </text>
    </svg>
  );
}

/** Celebración al completar algo: hojas que caen y una frase. */
export function Celebration({ text, sub, onDone }: { text: string; sub?: string; onDone: () => void }) {
  useEffect(() => {
    try {
      navigator.vibrate?.(25);
    } catch {
      /* no soportado */
    }
    const t = setTimeout(onDone, 2400);
    return () => clearTimeout(t);
  }, [onDone]);
  const [bits] = useState(() =>
    Array.from({ length: 18 }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 400,
      dur: 1400 + Math.random() * 900,
      color: ['#4FB08A', '#F2B33D', '#E8608A', '#6B8BE6', '#F0875A', '#9C7AE2'][i % 6],
      shape: i % 3,
    })),
  );
  return (
    <div className="celebrate" onClick={onDone} aria-live="polite">
      {bits.map((b, i) => (
        <span key={i} className={`fall shape-${b.shape}`} style={{ left: `${b.left}%`, animationDelay: `${b.delay}ms`, animationDuration: `${b.dur}ms`, background: b.color }}>
        </span>
      ))}
      <div className="celebrate-card">
        <div className="celebrate-icon"><Icon name="spark" size={34} /></div>
        <p className="celebrate-text">{text}</p>
        {sub && <p className="celebrate-sub">{sub}</p>}
      </div>
    </div>
  );
}

const PHASES = [
  { label: 'Inspira', secs: 4, cls: 'in' },
  { label: 'Mantén', secs: 4, cls: 'hold' },
  { label: 'Suelta', secs: 6, cls: 'out' },
];

/** Respiración guiada 4-4-6. Si aguantas `goal` segundos, ganas una gota para el bonsái. */
export function Breathe({ onClose, goal = 300 }: { onClose: (earned: boolean) => void; goal?: number }) {
  const [phase, setPhase] = useState(0);
  const [cycles, setCycles] = useState(0);
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => {
      setPhase((p) => (p + 1) % PHASES.length);
      if (phase === PHASES.length - 1) setCycles((c) => c + 1);
    }, PHASES[phase].secs * 1000);
    return () => clearTimeout(t);
  }, [phase]);
  useEffect(() => {
    const t = setInterval(() => setSecs((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const ph = PHASES[phase];
  const left = Math.max(0, goal - secs);
  const earned = left === 0;
  return (
    <div className="breathe-screen" role="dialog" aria-label="Respira un momento">
      <button className="breathe-x" aria-label="Cerrar" onClick={() => onClose(earned)}>
        ✕
      </button>
      <p className="breathe-kicker">{earned ? '¡Gota ganada!' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} para tu gota`}</p>
      <span className="breathe-progress" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (secs / goal) * 100)}%` }} />
      </span>
      <div className="breathe-stage">
        <span className="breathe-ring r1" />
        <span className="breathe-ring r2" />
        <div className={`breathe-circle ${ph.cls}`} style={{ transitionDuration: `${ph.secs}s` }}>
          <span>{ph.label}</span>
        </div>
      </div>
      <p className="breathe-note">
        {earned ? 'Cinco minutos para ti. Tu bonsái lo nota (y tú también).' : cycles === 0 ? 'Sigue el círculo. Sin prisa.' : `${cycles} ${cycles === 1 ? 'respiración' : 'respiraciones'} · lo estás haciendo genial`}
      </p>
      <button className="btn breathe-done" onClick={() => onClose(earned)}>
        {earned ? 'Recoger mi gota' : 'Terminar'}
      </button>
    </div>
  );
}

const DAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const DAY_VALUES = [1, 2, 3, 4, 5, 6, 0];

/** Selector de días de la semana (valores de Date.getDay) */
/** Días de una tarea como círculos L M X J V S D (lo antiguo «entre semana / findes» se traduce a días) */
export function daysFrom(days?: number[], dayType?: string): number[] {
  if (days?.length) return days;
  if (dayType === 'weekdays') return [1, 2, 3, 4, 5];
  if (dayType === 'weekends') return [6, 0];
  return [];
}

/** Franja preferida: mañanas, tardes, me da igual o «de tal a tal hora» */
export type Pref = 'cualquiera' | 'manana' | 'tarde' | 'franja';
export function PrefPicker({ pref, from, to, onChange }: { pref: Pref; from: number; to: number; onChange: (v: { pref: Pref; from: number; to: number }) => void }) {
  return (
    <div className="pref-picker">
      <div className="chips">
        {(
          [
            ['cualquiera', 'Me da igual'],
            ['manana', 'Mañanas'],
            ['tarde', 'Tardes'],
            ['franja', 'De … a …'],
          ] as [Pref, string][]
        ).map(([v, l]) => (
          <button key={v} type="button" className={`chip ${pref === v ? 'on' : ''}`} onClick={() => onChange({ pref: v, from, to })}>
            {l}
          </button>
        ))}
      </div>
      {pref === 'franja' && (
        <div className="pref-range">
          de <TimeSelect value={from} onChange={(m) => onChange({ pref, from: m, to })} label="Desde" />
          a <TimeSelect value={to} onChange={(m) => onChange({ pref, from, to: m })} label="Hasta" />
        </div>
      )}
    </div>
  );
}
export function prefToTask(pref: Pref, from: number, to: number): { timeOfDay?: 'manana' | 'tarde'; after?: number; before?: number } {
  if (pref === 'manana' || pref === 'tarde') return { timeOfDay: pref };
  if (pref === 'franja') return { after: from, before: to > from ? to : undefined };
  return {};
}

/** Días posibles: en cuáles PUEDE caer (no tiene por qué ser en todos) */
export function PossibleDays({ value, onChange, hint = 'Marca los días que te vienen bien. No tiene por qué caer en todos.' }: { value: number[]; onChange: (v: number[]) => void; hint?: string }) {
  return (
    <div className="possible-days">
      <DayPicker value={value} onChange={onChange} />
      <div className="days-quick">
        {(
          [
            ['Entre semana', [1, 2, 3, 4, 5]],
            ['Findes', [6, 0]],
            ['Cualquier día', []],
          ] as [string, number[]][]
        ).map(([l, v]) => (
          <button key={l} type="button" className={`dq ${value.length === v.length && v.every((d) => value.includes(d)) ? 'on' : ''}`} onClick={() => onChange(v)}>
            {l}
          </button>
        ))}
      </div>
      <small className="days-hint">{hint}</small>
    </div>
  );
}

export function DayPicker({ value, options = DAY_VALUES, onChange }: { value: number[]; options?: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="chips days">
      {DAY_VALUES.filter((d) => options.includes(d)).map((d) => (
        <button
          key={d}
          type="button"
          className={`chip round ${value.includes(d) ? 'on' : ''}`}
          aria-pressed={value.includes(d)}
          onClick={() => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d])}
        >
          {DAY_LABELS[DAY_VALUES.indexOf(d)]}
        </button>
      ))}
    </div>
  );
}



/** Duración con chips y, si no está, un número a mano (en minutos) */
/** Duración con ruedas (horas y minutos), como la alarma del iPhone. Las `options` ya no hacen falta. */
export function DurationPicker({ value, onChange }: { value: number; onChange: (v: number) => void; options?: number[] }) {
  return <DurationSelect value={value} onChange={onChange} label="Duración" />;
}

export function fmtDur(m: number): string {
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
}

/**
 * Tiempo con ruedas: horas y minutos (de 5 en 5). Con `hoursOnly`, solo horas (para totales de proyectos).
 */
export function DurationSelect({
  value,
  onChange,
  label,
  maxHours = 12,
  hoursOnly,
  className = '',
}: {
  value: number;
  onChange: (m: number) => void;
  label: string;
  maxHours?: number;
  hoursOnly?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={`dur-select ${className}`}
        aria-label={`${label}: ${fmtDur(value)}`}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <Icon name="clock" size={15} /> {hoursOnly ? `${Math.round(value / 60)} h` : fmtDur(value)}
      </button>
      {open &&
        createPortal(
          <DurationWheels
            title={label}
            value={value}
            maxHours={maxHours}
            hoursOnly={hoursOnly}
            onClose={() => setOpen(false)}
            onPick={(m) => {
              setOpen(false);
              if (m !== value) onChange(m);
            }}
          />,
          document.body,
        )}
    </>
  );
}

function DurationWheels({ title, value, maxHours, hoursOnly, onPick, onClose }: { title: string; value: number; maxHours: number; hoursOnly?: boolean; onPick: (m: number) => void; onClose: () => void }) {
  const hours = Array.from({ length: maxHours + 1 }, (_, i) => i);
  const [h, setH] = useState(Math.min(maxHours, Math.floor(value / 60)));
  const [m, setM] = useState(hoursOnly ? 0 : Math.min(55, Math.round((value % 60) / 5) * 5));
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  const total = h * 60 + m;
  return (
    <div className="wheel-overlay" onClick={(e) => (e.stopPropagation(), onClose())} role="dialog" aria-label={title}>
      <div className="wheel-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="wheel-head">
          <button type="button" className="wheel-cancel" onClick={onClose}>
            Cancelar
          </button>
          <strong>{title}</strong>
          <button type="button" className="wheel-ok" disabled={total < 5} onClick={() => onPick(Math.max(hoursOnly ? 60 : 5, total))}>
            Listo
          </button>
        </div>
        <div className="wheels">
          <span className="wheel-band" aria-hidden="true" />
          <Wheel items={hours} value={h} onChange={setH} label="Horas" />
          <span className="wheel-unit">h</span>
          {!hoursOnly && (
            <>
              <Wheel items={MINUTES} value={m} onChange={setM} loop label="Minutos" />
              <span className="wheel-unit">min</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** ¿Cuándo? Cuando haya hueco · a una hora fija · a partir de una hora */
export function TimeMode({
  fixed,
  after,
  onChange,
}: {
  fixed?: number;
  after?: number;
  onChange: (v: { fixed?: number; after?: number }) => void;
}) {
  const mode = fixed != null ? 'fija' : after != null ? 'desde' : 'hueco';
  const value = fixed ?? after;
  return (
    <div className="time-mode">
      <div className="chips">
        <button type="button" className={`chip ${mode === 'hueco' ? 'on' : ''}`} onClick={() => onChange({})}>
          Cuando haya hueco
        </button>
        <button type="button" className={`chip ${mode === 'fija' ? 'on' : ''}`} onClick={() => onChange({ fixed: value ?? 20 * 60 })}>
          ◷ A una hora fija
        </button>
        <button type="button" className={`chip ${mode === 'desde' ? 'on' : ''}`} onClick={() => onChange({ after: value ?? 17 * 60 })}>
          → A partir de las…
        </button>
      </div>
      {mode !== 'hueco' && (
        <TimeSelect
          label={mode === 'fija' ? 'Hora fija' : 'A partir de'}
          value={value ?? 0}
          onChange={(m) => onChange(mode === 'fija' ? { fixed: m } : { after: m })}
        />
      )}
    </div>
  );
}
