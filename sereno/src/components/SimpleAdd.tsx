import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AppState, CategoryId } from '../types';
import { CATEGORIES, catById } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
import { addDays, fmtDuration, fmtShort, minToHm, todayKey, weekday } from '../lib/time';
import { toDraft } from './QuickCapture';
import { CatIcon, Icon, type IconName } from './Icons';
import { DayPicker, TimeSelect } from './ui';

/** Qué tipo de cosa es: lo detecto al escribir y se cambia de un toque */
type Kind = 'una' | 'repite' | 'proyecto';
const KINDS: { id: Kind; icon: IconName; label: string; hint: string }[] = [
  { id: 'una', icon: 'calendar', label: 'Una vez', hint: 'Cita, recado, plan' },
  { id: 'repite', icon: 'flame', label: 'Se repite', hint: 'Clase, deporte, hábito' },
  { id: 'proyecto', icon: 'proyectos', label: 'Proyecto', hint: 'Algo grande, por partes' },
];

const EXAMPLES = ['Médico el jueves a las 10:30', 'Gimnasio lunes y miércoles a las 19', 'Preparar la mudanza 10 horas', 'Comer con mis padres el sábado de 14 a 16', 'Renovar el DNI'];
const DURATIONS = [15, 30, 45, 60, 90, 120];
const DAY_RE: [RegExp, number][] = [
  [/\blunes\b/, 1],
  [/\bmartes\b/, 2],
  [/\bmi[eé]rcoles\b/, 3],
  [/\bjueves\b/, 4],
  [/\bviernes\b/, 5],
  [/\bs[aá]bados?\b/, 6],
  [/\bdomingos?\b/, 0],
];

interface Form {
  title: string;
  category: CategoryId;
  detected?: CategoryId;
  kind: Kind;
  /** una vez: qué día ('semana' = esta semana, sin día fijo) */
  day: 'hoy' | 'manana' | 'fecha' | 'semana';
  date: string;
  /** hora fija (si no, te busco hueco) */
  at: number | null;
  minutes: number;
  /** se repite: días concretos o N veces */
  days: number[];
  times: number;
  perMonth: boolean;
  /** proyecto */
  hours: number;
  deadline: string | null;
  session: number;
}

/** «los lunes y miércoles», «cada martes», «todos los días» → días concretos */
function repeatDays(t: string): number[] {
  const s = t.toLowerCase();
  if (/todos los d[ií]as|cada d[ií]a|a diario/.test(s)) return [1, 2, 3, 4, 5, 6, 0];
  if (/entre semana|de lunes a viernes/.test(s)) return [1, 2, 3, 4, 5];
  if (/fines? de semana|findes/.test(s)) return [6, 0];
  const found = DAY_RE.filter(([re]) => re.test(s)).map(([, d]) => d);
  const plural = /\blos (lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados|domingos)\b|\bcada (lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\b/.test(s);
  return found.length >= 2 || plural ? found : [];
}

export function detect(text: string, state: AppState, defaultDate?: string): Form {
  const today = todayKey();
  const d = toDraft(text, today, state.learned, state.favorites, defaultDate);
  const days = repeatDays(text);
  const repeats = days.length > 0 || d.repeat !== 'no';
  const project = !repeats && d.mode !== 'fijo' && (d.asProject || d.big || d.minutes > 150);
  const kind: Kind = repeats ? 'repite' : project ? 'proyecto' : 'una';
  const title = days.length ? d.title.replace(/\s*(los|cada|el)?\s*(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?)(\s*(y|,)\s*(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bados?|domingos?))*/gi, '').replace(/\s+(y|e|,)\s*$/i, '').replace(/\s{2,}/g, ' ').trim() : d.title;
  const fixedAt = d.mode === 'fijo' ? d.start : (d.fixedStart ?? null);
  return {
    title: title || d.title,
    category: d.category,
    detected: d.detected,
    kind,
    day: d.mode === 'fijo' || d.when === 'fecha' ? (d.date === today ? 'hoy' : d.date === addDays(today, 1) ? 'manana' : 'fecha') : d.when === 'hoy' ? 'hoy' : d.when === 'manana' ? 'manana' : 'semana',
    date: d.date,
    at: fixedAt,
    minutes: project ? 60 : d.minutes,
    days,
    times: days.length || d.times || 2,
    perMonth: d.repeat === 'mes',
    hours: project ? Math.max(2, Math.round(d.minutes / 60)) : 10,
    deadline: project && d.when === 'fecha' ? d.date : null,
    session: 60,
  };
}

function sunday(from: string): string {
  return addDays(from, (7 - weekday(from)) % 7);
}

export function toInput(f: Form, today: string): NewTaskInput {
  const base = { title: f.title.trim(), category: f.category };
  if (f.kind === 'una') {
    const date = f.day === 'hoy' ? today : f.day === 'manana' ? addDays(today, 1) : f.date;
    if (f.at != null && f.day !== 'semana') return { ...base, kind: 'evento', totalMinutes: f.minutes, date, start: f.at };
    return { ...base, kind: 'flexible', totalMinutes: f.minutes, sessionMinutes: f.minutes, deadline: f.day === 'semana' ? sunday(today) : date, fixedStart: f.at ?? undefined };
  }
  if (f.kind === 'repite') {
    if (f.perMonth) return { ...base, kind: 'habito', totalMinutes: f.minutes, timesPerMonth: f.times, fixedStart: f.at ?? undefined, role: 'aspiracion' };
    if (f.days.length) return { ...base, kind: 'habito', totalMinutes: f.minutes, timesPerWeek: f.days.length, days: f.days, fixedStart: f.at ?? undefined, role: 'aspiracion' };
    return { ...base, kind: 'habito', totalMinutes: f.minutes, timesPerWeek: f.times, fixedStart: f.at ?? undefined, role: 'aspiracion' };
  }
  return {
    ...base,
    kind: 'flexible',
    totalMinutes: f.hours * 60,
    sessionMinutes: Math.min(f.session, f.hours * 60),
    deadline: f.deadline ?? undefined,
    isProject: true,
    days: f.days.length && f.days.length < 7 ? f.days : undefined,
    role: 'aspiracion',
  };
}

function summary(f: Form): string {
  if (f.kind === 'una') {
    const day = f.day === 'hoy' ? 'Hoy' : f.day === 'manana' ? 'Mañana' : f.day === 'semana' ? 'Esta semana' : fmtShort(f.date);
    const at = f.at != null && f.day !== 'semana' ? ` a las ${hm(f.at)}` : ', te busco hueco';
    return `${day}${at} · ${fmtDuration(f.minutes)}`;
  }
  if (f.kind === 'repite') {
    const when = f.perMonth ? `${f.times}× al mes` : f.days.length === 7 ? 'Cada día' : f.days.length ? dayNames(f.days) : `${f.times}× por semana`;
    return `${when}${f.at != null ? ` a las ${hm(f.at)}` : ''} · ${fmtDuration(f.minutes)}`;
  }
  return `${f.hours} h en total${f.deadline ? ` · hasta el ${fmtShort(f.deadline)}` : ' · sin fecha'} · sesiones de ${fmtDuration(Math.min(f.session, f.hours * 60))}`;
}

const hm = minToHm;
const SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
function dayNames(days: number[]): string {
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map((d) => SHORT[d]).join(', ');
}

/** La pantalla ocupa solo lo que se ve por encima del teclado del iPhone */
function useVisibleHeight(): number | undefined {
  const [h, setH] = useState<number | undefined>(() => window.visualViewport?.height);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const up = () => {
      setH(vv.height);
      window.scrollTo(0, 0);
    };
    vv.addEventListener('resize', up);
    vv.addEventListener('scroll', up);
    return () => {
      vv.removeEventListener('resize', up);
      vv.removeEventListener('scroll', up);
    };
  }, []);
  return h;
}

/**
 * Añadir: escribes como hablas, te digo qué he entendido (una vez, se repite o proyecto)
 * y lo ajustas de un toque. Todo arriba, para que el teclado no tape nada.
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
  onAdd: (task: NewTaskInput, learned?: { title: string; category: CategoryId }) => string | undefined;
  onClose: () => void;
}) {
  const today = todayKey();
  const [text, setText] = useState(initialText ?? '');
  const [f, setF] = useState<Form | null>(() => (initialText ? detect(initialText, state, defaultDate) : null));
  const [touched, setTouched] = useState<Partial<Form>>({});
  const [picking, setPicking] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const height = useVisibleHeight();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const write = (t: string) => {
    setText(t);
    if (!t.trim()) return setF(null);
    // lo que la persona ya ha tocado a mano se respeta
    setF({ ...detect(t, state, defaultDate), ...touched });
  };
  const set = (patch: Partial<Form>) => {
    setTouched((x) => ({ ...x, ...patch }));
    setF((x) => (x ? { ...x, ...patch } : x));
  };

  const add = () => {
    if (!f || !f.title.trim()) return;
    const msg = onAdd(toInput(f, today), f.detected !== f.category ? { title: f.title, category: f.category } : undefined);
    setDone(msg?.replace(/ Ojo: .*$/, '').replace(/ Para hacerle sitio.*$/, '') ?? 'Añadido');
  };

  const style = height ? ({ height } as CSSProperties) : undefined;

  if (done)
    return (
      <div className="add-screen" style={style} role="dialog" aria-label="Apuntado">
        <div className="add-body">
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
                setF(null);
                setTouched({});
                setTimeout(() => inputRef.current?.focus(), 50);
              }}
            >
              Añadir otra cosa
            </button>
            <button className="btn ghost wide" onClick={onClose}>
              Listo
            </button>
          </div>
        </div>
      </div>
    );

  const cat = f ? catById(f.category) : null;
  return (
    <div className="add-screen" style={style} role="dialog" aria-label="Añadir">
      <div className="add-top">
        <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
          ✕
        </button>
        <strong>Añadir</strong>
        <button className="add-top-go" disabled={!f?.title.trim()} onClick={add}>
          Añadir
        </button>
      </div>

      <div className="add-body">
        <input
          ref={inputRef}
          className="sa-input"
          autoFocus
          enterKeyHint="done"
          value={text}
          placeholder="¿Qué quieres apuntar?"
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />

        {!f && (
          <div className="sa-examples">
            <span className="muted small">Escríbelo como lo dirías. Por ejemplo:</span>
            {EXAMPLES.map((e) => (
              <button key={e} className="sa-example" onClick={() => write(e)}>
                {e}
              </button>
            ))}
          </div>
        )}

        {f && cat && (
          <>
            <p className="add-q">¿Qué es?</p>
            <div className="kind-pick">
              {KINDS.map((k) => (
                <button key={k.id} className={`kind-card ${f.kind === k.id ? 'on' : ''}`} onClick={() => set({ kind: k.id })}>
                  <Icon name={k.icon} size={22} />
                  <strong>{k.label}</strong>
                  <small>{k.hint}</small>
                </button>
              ))}
            </div>

            <div className="sa-card" style={{ '--cat': cat.color } as CSSProperties}>
              <button className="sa-head" onClick={() => setPicking((x) => !x)} aria-label="Cambiar categoría">
                <CatIcon cat={f.category} title={f.title} size={42} />
                <span className="grow">
                  <strong>{f.title || '…'}</strong>
                  <small>{summary(f)}</small>
                </span>
                <span className="sa-cat-chip">
                  {cat.label.split(' ')[0]} <u>cambiar</u>
                </span>
              </button>
              {picking && (
                <div className="sa-cats">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      className={f.category === c.id ? 'on' : ''}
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

              {f.kind === 'una' && (
                <>
                  <p className="add-q">¿Qué día?</p>
                  <div className="chips">
                    {(
                      [
                        ['hoy', 'Hoy'],
                        ['manana', 'Mañana'],
                        ['semana', 'Esta semana'],
                      ] as const
                    ).map(([v, l]) => (
                      <button key={v} className={`chip ${f.day === v ? 'on' : ''}`} onClick={() => set({ day: v })}>
                        {l}
                      </button>
                    ))}
                    <label className={`chip date-chip ${f.day === 'fecha' ? 'on' : ''}`}>
                      {f.day === 'fecha' ? fmtShort(f.date) : 'Otro día'}
                      <input type="date" aria-label="Elegir día" min={today} value={f.date} onChange={(e) => e.target.value && set({ date: e.target.value, day: 'fecha' })} />
                    </label>
                  </div>
                  {f.day !== 'semana' && <AtRow at={f.at} onChange={(at) => set({ at })} />}
                  <Durations value={f.minutes} onChange={(minutes) => set({ minutes })} />
                </>
              )}

              {f.kind === 'repite' && (
                <>
                  <p className="add-q">¿Qué días?</p>
                  <DayPicker value={f.days} onChange={(days) => set({ days, perMonth: false })} />
                  {f.days.length === 0 && (
                    <>
                      <p className="add-hint">¿No importa el día? Dime cuántas veces y elijo yo los mejores huecos:</p>
                      <div className="chips">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button key={n} className={`chip ${!f.perMonth && f.times === n ? 'on' : ''}`} onClick={() => set({ times: n, perMonth: false })}>
                            {n}× semana
                          </button>
                        ))}
                        {[1, 2].map((n) => (
                          <button key={`m${n}`} className={`chip ${f.perMonth && f.times === n ? 'on' : ''}`} onClick={() => set({ times: n, perMonth: true })}>
                            {n}× mes
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <AtRow at={f.at} onChange={(at) => set({ at })} />
                  <Durations value={f.minutes} onChange={(minutes) => set({ minutes })} label="¿Cuánto rato cada vez?" />
                </>
              )}

              {f.kind === 'proyecto' && (
                <>
                  <p className="add-q">¿Cuántas horas le echas en total? (a ojo)</p>
                  <div className="chips">
                    {[...new Set([2, 5, 10, 20, 40, f.hours])]
                      .sort((a, b) => a - b)
                      .map((h) => (
                        <button key={h} className={`chip ${f.hours === h ? 'on' : ''}`} onClick={() => set({ hours: h })}>
                          {h} h
                        </button>
                      ))}
                  </div>
                  <p className="add-q">¿Para cuándo?</p>
                  <div className="chips">
                    <button className={`chip ${!f.deadline ? 'on' : ''}`} onClick={() => set({ deadline: null })}>
                      Sin fecha
                    </button>
                    <button className={`chip ${f.deadline === sunday(addDays(today, 7)) ? 'on' : ''}`} onClick={() => set({ deadline: sunday(addDays(today, 7)) })}>
                      En 2 semanas
                    </button>
                    <button className={`chip ${f.deadline === addDays(today, 30) ? 'on' : ''}`} onClick={() => set({ deadline: addDays(today, 30) })}>
                      En un mes
                    </button>
                    <label className={`chip date-chip ${f.deadline && f.deadline !== addDays(today, 30) && f.deadline !== sunday(addDays(today, 7)) ? 'on' : ''}`}>
                      {f.deadline && f.deadline !== addDays(today, 30) && f.deadline !== sunday(addDays(today, 7)) ? fmtShort(f.deadline) : 'Fecha'}
                      <input type="date" aria-label="Fecha límite" min={today} value={f.deadline ?? addDays(today, 30)} onChange={(e) => e.target.value && set({ deadline: e.target.value })} />
                    </label>
                  </div>
                  <p className="add-q">Sesiones de</p>
                  <div className="chips">
                    {[30, 60, 90, 120].map((m) => (
                      <button key={m} className={`chip ${f.session === m ? 'on' : ''}`} onClick={() => set({ session: m })}>
                        {fmtDuration(m)}
                      </button>
                    ))}
                  </div>
                  <p className="add-q">
                    ¿Qué días? <small className="muted">(ninguno = cualquiera)</small>
                  </p>
                  <DayPicker value={f.days} onChange={(days) => set({ days })} />
                </>
              )}
            </div>

            <button className="btn primary wide sa-go" disabled={!f.title.trim()} onClick={add}>
              <Icon name="plus" size={20} /> Añadir
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function AtRow({ at, onChange }: { at: number | null; onChange: (m: number | null) => void }) {
  return (
    <>
      <p className="add-q">¿A qué hora?</p>
      <div className="chips">
        <button className={`chip ${at == null ? 'on' : ''}`} onClick={() => onChange(null)}>
          Búscame hueco
        </button>
        <span className={`chip time-chip ${at != null ? 'on' : ''}`}>
          {at == null && <span onClick={() => onChange(19 * 60)}>A una hora</span>}
          {at != null && <TimeSelect value={at} onChange={onChange} label="Hora" />}
        </span>
      </div>
    </>
  );
}

function Durations({ value, onChange, label = '¿Cuánto dura?' }: { value: number; onChange: (m: number) => void; label?: string }) {
  return (
    <>
      <p className="add-q">{label}</p>
      <div className="chips">
        {[...new Set([...DURATIONS, value])]
          .sort((a, b) => a - b)
          .map((m) => (
            <button key={m} className={`chip ${value === m ? 'on' : ''}`} onClick={() => onChange(m)}>
              {fmtDuration(m)}
            </button>
          ))}
      </div>
    </>
  );
}
