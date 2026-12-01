import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { AppState, CategoryId } from '../types';
import { CATEGORIES, catById } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
import { addDays, fmtDuration, fmtShort, minToHm, monthEnd, todayKey, weekday } from '../lib/time';
import { toDraft } from './QuickCapture';
import { CatIcon, Icon, type IconName } from './Icons';
import { DurationSelect, PossibleDays, PrefPicker, TimeSelect, prefToTask, type Pref } from './ui';

/** Qué tipo de cosa es: lo detecto al escribir y se cambia de un toque */
type Kind = 'una' | 'repite' | 'proyecto';
export type Role = 'aspiracion' | 'banalidad' | 'obligacion';
type PresetKey = 'libre' | 'banalidad' | 'obligacion' | 'proyecto' | 'reto';
const presetKey = (p?: { kind: Kind; role?: Role }): PresetKey =>
  !p ? 'libre' : p.role === 'banalidad' ? 'banalidad' : p.role === 'obligacion' ? 'obligacion' : p.kind === 'proyecto' ? 'proyecto' : 'reto';
const PLACEHOLDER: Record<PresetKey, string> = {
  libre: '¿Qué quieres apuntar?',
  banalidad: '¿Qué te apetece hacer porque sí?',
  obligacion: '¿Qué obligación tienes?',
  proyecto: '¿Qué proyecto quieres sacar adelante?',
  reto: '¿Qué reto quieres hacer?',
};
const EXAMPLES_BY: Partial<Record<PresetKey, string[]>> = {
  banalidad: ['Jugar a la Play los findes', 'Ver una serie por las noches', 'Hacer puzles 2 veces por semana'],
  obligacion: ['Llevar a los niños al cole de lunes a viernes a las 8:30', 'Clase de inglés los martes a las 19'],
  proyecto: ['Montar la web de mi negocio 20 horas', 'Preparar el examen 40 horas'],
  reto: ['Nadar 2 veces por semana', 'Correr lunes, miércoles y viernes', 'Leer 20 min cada día'],
};
const BANAL_RE = /videojuego|consola|play|serie|netflix|hbo|pel[ií]cula|cine|tele\b|youtube|redes|tiktok|instagram|puzle|puzzle|novela|c[oó]mic|jugar|siesta|tumbarme|no hacer nada/i;
const DUTY_RE = /llevar|recoger|cole|colegio|guarder|turno|clase de|reuni[oó]n semanal|cuidar a/i;
const KINDS: { id: Kind; icon: IconName; label: string; hint: string }[] = [
  { id: 'una', icon: 'calendar', label: 'Una vez', hint: 'Cita, recado, plan' },
  { id: 'repite', icon: 'flame', label: 'Se repite', hint: 'Clase, deporte, hábito' },
  { id: 'proyecto', icon: 'proyectos', label: 'Proyecto', hint: 'Algo grande, por partes' },
];

const EXAMPLES = ['Médico el jueves a las 10:30', 'Gimnasio lunes y miércoles a las 19', 'Preparar la mudanza 10 horas', 'Comer con mis padres el sábado de 14 a 16', 'Renovar el DNI'];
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
  /** para qué es: reto (te mejora), banalidad (porque sí) u obligación */
  role: Role;
  /** proyecto: cuándo empieza (null = ya) y ritmo si no tiene fecha */
  startDate: string | null;
  perWeek: number;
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
  /** franja preferida (si no hay hora fija) */
  pref: Pref;
  from: number;
  to: number;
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
    minutes: project ? 60 : BANAL_RE.test(text) && !d.fixedStart && d.mode !== 'fijo' ? 30 : d.minutes,
    days,
    times: days.length || d.times || 2,
    perMonth: d.repeat === 'mes',
    hours: project ? Math.max(2, Math.round(d.minutes / 60)) : 10,
    deadline: project && d.when === 'fecha' ? d.date : null,
    session: 60,
    role: BANAL_RE.test(text) ? 'banalidad' : DUTY_RE.test(text) ? 'obligacion' : 'aspiracion',
    startDate: null,
    perWeek: 3,
    pref: 'cualquiera',
    from: 17 * 60,
    to: 20 * 60,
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
  // las banalidades, si no dices nada, mejor por la tarde
  const when = f.at == null ? prefToTask(f.pref, f.from, f.to) : {};
  if (f.kind === 'repite') {
    const days = f.days.length && f.days.length < 7 ? f.days : undefined;
    if (f.perMonth) return { ...base, kind: 'habito', totalMinutes: f.minutes, timesPerMonth: f.times, fixedStart: f.at ?? undefined, role: f.role, ...when };
    // veces por semana + días en los que puede caer (si son tantos días como veces, son fijos)
    const times = days ? Math.min(f.times, days.length) : f.times;
    return { ...base, kind: 'habito', totalMinutes: f.minutes, timesPerWeek: f.days.length === 7 && !days ? Math.min(7, f.times) : times, days, fixedStart: f.at ?? undefined, role: f.role, routine: f.role === 'obligacion' || undefined, ...when };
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
    startDate: f.startDate ?? undefined,
    perWeek: f.deadline ? undefined : f.perWeek,
    ...when,
  };
}

function summary(f: Form): string {
  if (f.kind === 'una') {
    const day = f.day === 'hoy' ? 'Hoy' : f.day === 'manana' ? 'Mañana' : f.day === 'semana' ? 'Esta semana' : fmtShort(f.date);
    const at = f.at != null && f.day !== 'semana' ? ` a las ${hm(f.at)}` : ', te busco hueco';
    return `${day}${at} · ${fmtDuration(f.minutes)}`;
  }
  if (f.kind === 'repite') {
    const n = f.days.length ? Math.min(f.times, f.days.length) : f.times;
    const when = f.perMonth ? `${f.times}× al mes` : n >= 7 ? 'Cada día' : f.days.length && n >= f.days.length ? dayNames(f.days) : `${n}× por semana${f.days.length ? ` (${dayNames(f.days)})` : ''}`;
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
  preset,
  onQuick,
  onAdd,
  onClose,
}: {
  state: AppState;
  initialText?: string;
  defaultDate?: string;
  /** apuntar algo que ya tienes (un proyecto, una afición…) a ese día */
  onQuick?: (taskId: string, date: string) => string | undefined;
  /** desde Proyectos: ya sabemos qué es (reto, banalidad, proyecto…) */
  preset?: { kind: Kind; role?: Role };
  onAdd: (task: NewTaskInput, learned?: { title: string; category: CategoryId }) => string | undefined;
  onClose: () => void;
}) {
  const today = todayKey();
  const [text, setText] = useState(initialText ?? '');
  const fixed: Partial<Form> = preset ? { kind: preset.kind, ...(preset.role ? { role: preset.role } : {}) } : {};
  const [f, setF] = useState<Form | null>(() => (initialText ? { ...detect(initialText, state, defaultDate), ...fixed } : null));
  const [touched, setTouched] = useState<Partial<Form>>(fixed);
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
  // tus proyectos, retos y aficiones: primero lo que menos has hecho esta semana
  const ws = addDays(today, -((weekday(today) + 6) % 7));
  const mine = state.tasks
    .filter((t) => !t.archived && !t.coach && !t.valueBlock && t.kind !== 'evento' && t.role !== 'obligacion' && !t.routine)
    .map((t) => {
      const target = t.kind === 'flexible' ? Math.max(1, t.perWeek ?? 3) : t.timesPerMonth ? Math.max(1, Math.round(t.timesPerMonth / 4)) : (t.timesPerWeek ?? 1);
      const done = state.sessions.filter((x) => x.taskId === t.id && x.status === 'done' && x.date >= ws && x.date <= addDays(ws, 6)).length;
      return { t, pct: Math.min(1, done / target) };
    })
    .sort((a, b) => a.pct - b.pct)
    .slice(0, 6);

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
                setTouched(fixed);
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
        <strong>{preset?.role === 'banalidad' ? 'Añadir banalidad' : preset?.role === 'obligacion' ? 'Añadir roca' : preset?.kind === 'proyecto' ? 'Añadir proyecto' : preset?.kind === 'repite' ? 'Añadir reto' : 'Añadir'}</strong>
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
          placeholder={PLACEHOLDER[presetKey(preset)]}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />

        {!f && !preset && onQuick && mine.length > 0 && (
          <div className="sa-mine">
            <span className="muted small">Lo tuyo, primero lo que menos has hecho {defaultDate ? `· para el ${fmtShort(defaultDate)}` : 'hoy'}:</span>
            {mine.map(({ t, pct }) => (
              <button
                key={t.id}
                className="sa-mine-item"
                onClick={() => {
                  const msg = onQuick(t.id, defaultDate ?? today);
                  setDone(msg ?? 'Apuntado');
                }}
              >
                <CatIcon cat={t.category} title={t.title} size={34} />
                <span className="grow">
                  <strong>{t.title}</strong>
                  <small>{pct === 0 ? 'Aún nada esta semana' : `Esta semana: ${Math.round(pct * 100)} %`}</small>
                </span>
                <span className="sa-mine-add">+</span>
              </button>
            ))}
          </div>
        )}
        {!f && (
          <div className="sa-examples">
            <span className="muted small">Escríbelo como lo dirías. Por ejemplo:</span>
            {(EXAMPLES_BY[presetKey(preset)] ?? EXAMPLES).map((e) => (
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
                  <p className="add-q">¿Qué es para ti?</p>
                  <div className="role-pick">
                    {(
                      [
                        ['aspiracion', 'Un reto', 'Para mejorar'],
                        ['banalidad', 'Una banalidad', 'Porque sí, sin culpa'],
                        ['obligacion', 'Una obligación', 'Toca sí o sí'],
                      ] as [Role, string, string][]
                    ).map(([v, l, h]) => (
                      <button key={v} className={`role-opt ${v} ${f.role === v ? 'on' : ''}`} onClick={() => set({ role: v })}>
                        <strong>{l}</strong>
                        <small>{h}</small>
                      </button>
                    ))}
                  </div>
                  <p className="add-q">¿Cuántas veces?</p>
                  <div className="chips">
                    {[1, 2, 3, 4, 5, 7].map((n) => (
                      <button key={n} className={`chip ${!f.perMonth && f.times === n ? 'on' : ''}`} onClick={() => set({ times: n, perMonth: false })}>
                        {n === 7 ? 'Cada día' : `${n}× semana`}
                      </button>
                    ))}
                    {[1, 2].map((n) => (
                      <button key={`m${n}`} className={`chip ${f.perMonth && f.times === n ? 'on' : ''}`} onClick={() => set({ times: n, perMonth: true })}>
                        {n}× mes
                      </button>
                    ))}
                  </div>
                  {!f.perMonth && f.times < 7 && (
                    <>
                      <p className="add-q">¿Qué días puede caer?</p>
                      <PossibleDays
                        value={f.days}
                        onChange={(days) => set({ days })}
                        hint={
                          f.days.length && f.days.length <= f.times
                            ? 'Con tantos días como veces, serán siempre esos días.'
                            : 'Los días que te vienen bien. Elijo yo cuáles, no tiene por qué ser todos.'
                        }
                      />
                    </>
                  )}
                  <AtRow at={f.at} onChange={(at) => set({ at })} />
                  {f.at == null && (
                    <>
                      <p className="add-q">¿Cuándo prefieres?</p>
                      <PrefPicker pref={f.pref} from={f.from} to={f.to} onChange={(v) => set(v)} />
                    </>
                  )}
                  <Durations value={f.minutes} onChange={(minutes) => set({ minutes })} label={f.role === 'banalidad' ? '¿Cuánto es lo mínimo que le dedicarías?' : '¿Cuánto rato cada vez?'} />
                </>
              )}

              {f.kind === 'proyecto' && (
                <>
                  <p className="add-q">¿Cuántas horas le echas en total? (a ojo)</p>
                  <DurationSelect value={f.hours * 60} onChange={(m) => set({ hours: Math.max(1, Math.round(m / 60)) })} label="Horas en total" maxHours={300} hoursOnly />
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
                  {!f.deadline && (
                    <>
                      <p className="add-q">¿A qué ritmo?</p>
                      <div className="chips">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button key={n} className={`chip ${f.perWeek === n ? 'on' : ''}`} onClick={() => set({ perWeek: n })}>
                            {n} {n === 1 ? 'sesión' : 'sesiones'}/semana
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                  <p className="add-q">¿Cuándo empiezas?</p>
                  <div className="chips">
                    <button className={`chip ${!f.startDate ? 'on' : ''}`} onClick={() => set({ startDate: null })}>
                      Ya
                    </button>
                    <button className={`chip ${f.startDate === addDays(sunday(today), 1) ? 'on' : ''}`} onClick={() => set({ startDate: addDays(sunday(today), 1) })}>
                      La semana que viene
                    </button>
                    <button className={`chip ${f.startDate === addDays(monthEnd(today), 1) ? 'on' : ''}`} onClick={() => set({ startDate: addDays(monthEnd(today), 1) })}>
                      El mes que viene
                    </button>
                  </div>
                  <p className="add-q">Sesiones de</p>
                  <DurationSelect value={f.session} onChange={(session) => set({ session })} label="Cada sesión" />
                  <p className="add-q">¿Qué días puede caer?</p>
                  <PossibleDays value={f.days} onChange={(days) => set({ days })} hint="Los días en los que le puedes dar caña. Ninguno marcado: cualquiera." />
                  <p className="add-q">¿Cuándo prefieres?</p>
                  <PrefPicker pref={f.pref} from={f.from} to={f.to} onChange={(v) => set(v)} />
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
          <Icon name="clock" size={15} />
          <TimeSelect value={at ?? 19 * 60} onChange={onChange} label="A qué hora" placeholder={at == null ? 'A una hora…' : undefined} />
          {at != null && <small className="tap-change">cambiar</small>}
        </span>
      </div>
    </>
  );
}

function Durations({ value, onChange, label = '¿Cuánto dura?' }: { value: number; onChange: (m: number) => void; label?: string }) {
  return (
    <>
      <p className="add-q">{label}</p>
      <DurationSelect value={value} onChange={onChange} label={label.replace(/[¿?]/g, '')} />
    </>
  );
}
