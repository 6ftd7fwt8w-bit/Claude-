import { useMemo, useState, type CSSProperties } from 'react';
import { CATEGORIES, DEFAULT_PROFILE, catById, type AppState, type CategoryId, type Profile } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
import { detectCategory, parseQuick } from '../lib/parse';
import { buildPlan, dutyTasks, isWorkDuty, profileWithDuties, type Duty } from '../lib/onboard';
import { addDays, fmtDuration, fmtShort, minToHm, todayKey, weekStart } from '../lib/time';
import { currentCtx } from '../store';
import { CatIcon, Icon, type IconName } from './Icons';
import { DayPicker, TimeInput } from './ui';
import { ColorLegend, WeekGrid } from './WeekGrid';

type Step = 'hola' | 'rocas' | 'rocas-cal' | 'retos' | 'banal' | 'final';
const STEPS: Step[] = ['hola', 'rocas', 'rocas-cal', 'retos', 'banal', 'final'];

const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [6, 0];
const ALL = [1, 2, 3, 4, 5, 6, 0];
const DUTY_PRESETS: { title: string; icon: IconName; days: number[]; start: number; end: number; category: CategoryId }[] = [
  { title: 'Trabajar', icon: 'trabajo', days: WEEKDAYS, start: 9 * 60, end: 18 * 60, category: 'trabajo' },
  { title: 'Llevar a los niños al cole', icon: 'familia', days: WEEKDAYS, start: 8 * 60 + 30, end: 9 * 60, category: 'familia' },
  { title: 'Recoger a los niños', icon: 'familia', days: WEEKDAYS, start: 16 * 60 + 30, end: 17 * 60, category: 'familia' },
  { title: 'Hacer la comida', icon: 'meal', days: ALL, start: 13 * 60 + 15, end: 14 * 60, category: 'hogar' },
  { title: 'Comer', icon: 'meal', days: ALL, start: 14 * 60, end: 15 * 60, category: 'hogar' },
  { title: 'Hacer la cena', icon: 'meal', days: ALL, start: 20 * 60 + 15, end: 21 * 60, category: 'hogar' },
  { title: 'Cenar', icon: 'meal', days: ALL, start: 21 * 60, end: 21 * 60 + 45, category: 'hogar' },
  { title: 'Clases o estudiar', icon: 'book', days: WEEKDAYS, start: 9 * 60, end: 14 * 60, category: 'trabajo' },
  { title: 'Tareas de casa', icon: 'hogar', days: [1, 2, 3, 4, 5, 6], start: 10 * 60, end: 11 * 60, category: 'hogar' },
];
const RETO_EXAMPLES = ['Apuntarme a nadar', 'Crear una app', 'Montar una maqueta con mi hijo', 'Hacer ejercicio 3 días a la semana', 'Abdominales 2 días por semana'];
const BANAL_EXAMPLES = ['Hacer puzles', 'Jugar a videojuegos', 'Ver una serie', 'Leer novelas', 'Tocar la guitarra', 'Pintar', 'Quedar con amigos'];
const DAY_SHORT = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const same = (a: number[], b: number[]) => a.length === b.length && b.every((x) => a.includes(x));
const daysLabel = (d: number[]) =>
  same(d, ALL) ? 'Todos los días' : same(d, WEEKDAYS) ? 'Entre semana' : same(d, WEEKEND) ? 'Fines de semana' : ALL.filter((x) => d.includes(x)).map((x) => DAY_SHORT[x]).join(' ');

type Freq = 'dia' | 'semana' | 'mes' | 'fecha' | 'libre';
interface Reto {
  title: string;
  freq: Freq;
  times: number;
  minutes: number;
  when: 'any' | 'weekdays' | 'weekends';
  hours: number;
  deadline: string;
  category: CategoryId;
}

function retoFromText(raw: string, today: string): Reto {
  // «2 días por semana», «3 días a la semana»: lo entiendo y lo quito del título
  const m = /\s*(\d+)\s*d[ií]as?\s*(?:a|por|en)\s*(?:la\s*)?semana/i.exec(raw);
  const text = m ? raw.replace(m[0], ` ${m[1]} veces por semana`) : raw;
  const q = parseQuick(text, today);
  const freq: Freq = q.timesPerMonth ? 'mes' : q.timesPerWeek ? (q.timesPerWeek >= 7 ? 'dia' : 'semana') : q.deadline ? 'fecha' : /aprender|crear|montar|escribir|construir|terminar|preparar/i.test(text) ? 'libre' : 'semana';
  return {
    title: q.title || text.trim(),
    freq,
    times: q.timesPerMonth ?? q.timesPerWeek ?? 2,
    minutes: q.totalMinutes && freq !== 'fecha' && freq !== 'libre' ? q.totalMinutes : 45,
    when: 'any',
    hours: freq === 'fecha' || freq === 'libre' ? Math.round((q.totalMinutes ?? 20 * 60) / 60) : 20,
    deadline: q.deadline ?? addDays(today, 60),
    category: q.category ?? detectCategory(text) ?? 'proyectos',
  };
}

function retoToTask(r: Reto): NewTaskInput {
  const base = { title: r.title, category: r.category, role: 'aspiracion' as const };
  if (r.freq === 'fecha' || r.freq === 'libre')
    return { ...base, kind: 'flexible', totalMinutes: r.hours * 60, sessionMinutes: 60, deadline: r.freq === 'fecha' ? r.deadline : undefined, isProject: true };
  if (r.freq === 'mes') return { ...base, kind: 'habito', totalMinutes: r.minutes, timesPerMonth: r.times, dayType: r.when };
  return { ...base, kind: 'habito', totalMinutes: r.minutes, timesPerWeek: r.freq === 'dia' ? 7 : r.times, dayType: r.when };
}

function describeReto(r: Reto): string {
  if (r.freq === 'fecha') return `${r.hours} h en total · hasta el ${fmtShort(r.deadline)}`;
  if (r.freq === 'libre') return `${r.hours} h en total · sin prisa`;
  const when = r.when === 'weekdays' ? ' · entre semana' : r.when === 'weekends' ? ' · findes' : '';
  if (r.freq === 'dia') return `Cada día · ${fmtDuration(r.minutes)}${when}`;
  if (r.freq === 'mes') return `${r.times}× al mes · ${fmtDuration(r.minutes)}${when}`;
  return `${r.times}× por semana · ${fmtDuration(r.minutes)}${when}`;
}

/**
 * La encuesta inicial: tus rocas, tu calendario, tus retos y tus banalidades.
 * Al final, tu semana montada.
 */
export function Welcome({ onDone }: { onDone: (state: AppState) => void }) {
  const today = todayKey();
  const [step, setStep] = useState<Step>('hola');
  const [p, setP] = useState<Profile>({ ...DEFAULT_PROFILE, works: false, commute: 0 });
  const [duties, setDuties] = useState<Duty[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [custom, setCustom] = useState('');
  const [retos, setRetos] = useState<Reto[]>([]);
  const [banal, setBanal] = useState<string[]>([]);
  const i = STEPS.indexOf(step);
  const go = (s: Step) => {
    setStep(s);
    window.scrollTo({ top: 0 });
  };
  const name = p.name.trim();

  const addDuty = (d: Duty) => {
    setDuties((x) => [...x, d]);
    setOpen(duties.length);
  };
  const setDuty = (k: number, patch: Partial<Duty>) => setDuties((x) => x.map((d, j) => (j === k ? { ...d, ...patch } : d)));

  const profile = useMemo(() => profileWithDuties(p, duties), [p, duties]);
  const tasks = useMemo<NewTaskInput[]>(
    () => [
      ...dutyTasks(duties),
      ...retos.map(retoToTask),
      ...banal.map((b) => ({ title: b, category: 'aficiones' as CategoryId, kind: 'habito' as const, totalMinutes: 60, timesPerWeek: 1, role: 'banalidad' as const })),
    ],
    [duties, retos, banal],
  );
  const rocksState = useMemo(() => (step === 'rocas-cal' ? buildPlan(null, profile, dutyTasks(duties), currentCtx()) : null), [step, profile, duties]);
  const finalState = useMemo(() => (step === 'final' ? buildPlan(null, profile, tasks, currentCtx()) : null), [step, profile, tasks]);

  return (
    <div className="quiz">
      {i > 0 && (
        <div className="quiz-top">
          <button className="quiz-back" aria-label="Atrás" onClick={() => go(STEPS[i - 1])}>
            ‹
          </button>
          <span className="quiz-bar">
            <span style={{ width: `${(i / (STEPS.length - 1)) * 100}%` }} />
          </span>
          <span className="quiz-count">
            {i}/{STEPS.length - 1}
          </span>
        </div>
      )}

      <div className="quiz-body" key={step}>
        {step === 'hola' && (
          <div className="hello quiz-hello">
            <div className="hello-art small" aria-hidden="true">
              <div className="hello-sun">
                <Icon name="spark" size={44} />
              </div>
              {(['bienestar', 'pareja', 'proyectos', 'social', 'aficiones', 'familia'] as const).map((c, k) => (
                <span key={c} className={`hello-orbit o${k}`}>
                  <CatIcon cat={c} size={34} />
                </span>
              ))}
            </div>
            <h1>Hola, soy Sereno</h1>
            <p className="lead">Tu agenda con cerebro. Te ayudo a sacar tu máximo potencial: rendir más, llegar a todo y no dejarte nada en el tintero.</p>
            <div className="trick">
              <p className="trick-k">
                <Icon name="run" size={18} /> El truco
              </p>
              <p>
                ¿Sabías que moverte un rato antes de ponerte con algo importante te deja la cabeza más despierta? Yo monto tu día así:
                <strong> combino tus cosas para que rindas al máximo</strong>, sin estrés y sin culpa.
              </p>
            </div>
            <input className="quiz-input center-input" value={p.name} placeholder="¿Cómo te llamo?" onChange={(e) => setP({ ...p, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && go('rocas')} />
          </div>
        )}

        {step === 'rocas' && (
          <div className="quiz-card">
            <h2 className="quiz-title">{name ? `${name}, empecemos` : 'Empecemos'} por lo que no se negocia</h2>
            <p className="muted">
              Tus <strong>rocas</strong>: obligaciones que no se mueven ni con agua caliente. Toca las tuyas y ajusta días y horas.
            </p>
            <div className="day-range">
              <Icon name="sunrise" size={20} />
              <span>Tu día va de</span>
              <TimeInput label="" value={p.wake} onChange={(wake) => setP({ ...p, wake })} />
              <span>a</span>
              <TimeInput label="" value={p.bed} onChange={(bed) => setP({ ...p, bed })} />
            </div>
            <div className="duty-presets">
              {DUTY_PRESETS.filter((x) => !duties.some((d) => d.title === x.title)).map((x) => (
                <button key={x.title} className="duty-preset" onClick={() => addDuty({ title: x.title, days: x.days, start: x.start, end: x.end, category: x.category })}>
                  <Icon name={x.icon} size={20} />
                  {x.title}
                  <span className="dp-plus">+</span>
                </button>
              ))}
            </div>
            <div className="mine">
              <input
                className="quiz-input"
                value={custom}
                placeholder="Otra: «Visitar a mi madre»"
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && custom.trim()) {
                    addDuty({ title: custom.trim(), days: WEEKDAYS, start: 17 * 60, end: 18 * 60, category: detectCategory(custom) ?? 'hogar' });
                    setCustom('');
                  }
                }}
              />
              {custom.trim() && (
                <button
                  className="mine-add"
                  aria-label="Añadir"
                  onClick={() => {
                    addDuty({ title: custom.trim(), days: WEEKDAYS, start: 17 * 60, end: 18 * 60, category: detectCategory(custom) ?? 'hogar' });
                    setCustom('');
                  }}
                >
                  <Icon name="plus" size={18} />
                </button>
              )}
            </div>
            {duties.length > 0 && (
              <div className="duties">
                {duties.map((d, k) => {
                  const cat = isWorkDuty(d.title) ? 'trabajo' : d.category;
                  return (
                    <div key={k} className={`duty ${open === k ? 'open' : ''}`} style={{ '--cat': catById(cat).color } as CSSProperties}>
                      <button className="duty-head" onClick={() => setOpen(open === k ? null : k)}>
                        <CatIcon cat={cat} title={d.title} size={40} />
                        <span className="grow">
                          <strong>{d.title}</strong>
                          <small>
                            {daysLabel(d.days)} · {minToHm(d.start)}–{minToHm(d.end)}
                          </small>
                        </span>
                        <span className="duty-edit">{open === k ? 'Listo' : 'Cambiar'}</span>
                      </button>
                      {open === k && (
                        <div className="duty-body">
                          <div className="chips">
                            {(
                              [
                                ['Entre semana', WEEKDAYS],
                                ['Fines de semana', WEEKEND],
                                ['Todos los días', ALL],
                              ] as [string, number[]][]
                            ).map(([l, v]) => (
                              <button key={l} className={`chip ${same(d.days, v) ? 'on' : ''}`} onClick={() => setDuty(k, { days: v })}>
                                {l}
                              </button>
                            ))}
                          </div>
                          <DayPicker value={d.days} onChange={(days) => setDuty(k, { days })} />
                          <div className="row2">
                            <TimeInput label="De" value={d.start} onChange={(start) => setDuty(k, { start })} />
                            <TimeInput label="A" value={d.end} onChange={(end) => setDuty(k, { end })} />
                          </div>
                          <span className="muted small">Lo he puesto en {catById(cat).label}. ¿Es otra cosa?</span>
                          <div className="cat-row">
                            {CATEGORIES.map((c) => (
                              <button key={c.id} className={d.category === c.id ? 'on' : ''} aria-label={c.label} title={c.label} onClick={() => setDuty(k, { category: c.id })}>
                                <CatIcon cat={c.id} size={30} />
                              </button>
                            ))}
                          </div>
                          <button className="link danger-link" onClick={() => (setDuties((x) => x.filter((_, j) => j !== k)), setOpen(null))}>
                            Quitar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {step === 'rocas-cal' && rocksState && (
          <div className="quiz-card">
            <h2 className="quiz-title">Este es tu calendario de rocas</h2>
            <p className="muted">
              Estas horas son sagradas: <strong>ahí no te pongo nada, palabra</strong>. Lo blanco es tuyo para conquistar.
            </p>
            <div className="card wg-card">
              <WeekGrid state={rocksState} week={weekStart(today)} today={today} hour={26} only="obligaciones" />
            </div>
            <p className="next-hint">
              <Icon name="spark" size={18} /> Ahora lo divertido: vamos a hablar de tus proyectos y tus sueños.
            </p>
          </div>
        )}

        {step === 'retos' && <Retos retos={retos} setRetos={setRetos} />}

        {step === 'banal' && (
          <div className="quiz-card">
            <h2 className="quiz-title">Y ahora, tus banalidades</h2>
            <p className="muted">
              Lo que haces <strong>porque sí</strong>: sin sacar nada a cambio y sin remordimientos. Puzles, videojuegos, una serie, la guitarra… Tu tiempo libre de verdad.
            </p>
            <div className="study-note">
              <Icon name="book" size={18} />
              <span>
                <strong>No es perder el tiempo.</strong> Mientras la gente hacía algo de ocio que le gustaba, su estrés bajaba un 34 % (Zawadzki et al., 2015). Y quien
                dedica tiempo a sus aficiones se siente más satisfecho y con mejor salud (Pressman et al., 2009).
              </span>
            </div>
            <div className="chips banal-chips">
              {BANAL_EXAMPLES.filter((b) => !banal.includes(b)).map((b) => (
                <button key={b} className="chip example" onClick={() => setBanal((x) => [...x, b])}>
                  + {b}
                </button>
              ))}
            </div>
            <BanalInput onAdd={(b) => setBanal((x) => (x.includes(b) ? x : [...x, b]))} />
            {banal.length > 0 && (
              <div className="ready-list">
                {banal.map((b) => (
                  <span key={b} className="added-item">
                    <span className="added-check">
                      <Icon name="check" size={14} />
                    </span>
                    <CatIcon cat="aficiones" title={b} size={34} color="#9C6ADE" />
                    <span className="grow">
                      <strong>{b}</strong>
                      <small>Te lo meto en tus ratos libres</small>
                    </span>
                    <button className="icon-btn" aria-label={`Quitar ${b}`} onClick={() => setBanal((x) => x.filter((y) => y !== b))}>
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 'final' && finalState && (
          <div className="quiz-card">
            <h2 className="quiz-title">¡Tachán! Esta es tu semana{name ? `, ${name}` : ''}</h2>
            <p className="muted">Rocas en su sitio, tus retos en tus mejores huecos y hueco para tus banalidades. ¿A que mola?</p>
            <div className="card wg-card">
              <WeekGrid state={finalState} week={weekStart(today)} today={today} hour={26} />
            </div>
            <ColorLegend compact />
          </div>
        )}
      </div>

      <div className="quiz-actions">
        {step === 'hola' && (
          <button className="btn primary wide" onClick={() => go('rocas')}>
            Vamos a organizar tus cosas
          </button>
        )}
        {step === 'rocas' && (
          <button className="btn primary wide" onClick={() => go('rocas-cal')}>
            {duties.length ? 'Ver mi calendario' : 'No tengo obligaciones fijas'}
          </button>
        )}
        {step === 'rocas-cal' && (
          <button className="btn primary wide" onClick={() => go('retos')}>
            Vamos a por lo bueno
          </button>
        )}
        {step === 'retos' && (
          <button className="btn primary wide" onClick={() => go('banal')}>
            {retos.length ? 'Siguiente' : 'Ahora no, gracias'}
          </button>
        )}
        {step === 'banal' && (
          <button className="btn primary wide" onClick={() => go('final')}>
            Montar mi semana
          </button>
        )}
        {step === 'final' && finalState && (
          <button className="btn primary wide" onClick={() => onDone(finalState)}>
            ¡Al lío!
          </button>
        )}
      </div>
    </div>
  );
}

function BanalInput({ onAdd }: { onAdd: (t: string) => void }) {
  const [t, setT] = useState('');
  const add = () => {
    if (!t.trim()) return;
    onAdd(t.trim().charAt(0).toUpperCase() + t.trim().slice(1));
    setT('');
  };
  return (
    <div className="mine">
      <input className="quiz-input" value={t} placeholder="Otra: «Hacer maquetas»" onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      {t.trim() && (
        <button className="mine-add" aria-label="Añadir" onClick={add}>
          <Icon name="plus" size={18} />
        </button>
      )}
    </div>
  );
}

const FREQS: { id: Freq; label: string; hint: string }[] = [
  { id: 'dia', label: 'Cada día', hint: 'Un ratito diario' },
  { id: 'semana', label: 'Cada semana', hint: 'Unas veces por semana' },
  { id: 'mes', label: 'Cada mes', hint: 'Unas veces al mes' },
  { id: 'fecha', label: 'Hasta una fecha', hint: 'Un proyecto con fin' },
  { id: 'libre', label: 'Sin fecha', hint: 'Un proyecto, a tu ritmo' },
];

/** Proyectos y aspiraciones: escribes, eliges cada cuánto y listo */
function Retos({ retos, setRetos }: { retos: Reto[]; setRetos: (f: (r: Reto[]) => Reto[]) => void }) {
  const today = todayKey();
  const [d, setD] = useState<Reto | null>(null);
  const [text, setText] = useState('');
  const write = (t: string) => {
    setText(t);
    setD(t.trim() ? (old) => (old ? { ...retoFromText(t, today), freq: old.freq, times: old.times, minutes: old.minutes, when: old.when, hours: old.hours, deadline: old.deadline } : retoFromText(t, today)) : null);
  };
  const pickExample = (t: string) => {
    setText(t);
    setD(retoFromText(t, today));
  };
  const set = (patch: Partial<Reto>) => setD((x) => (x ? { ...x, ...patch } : x));
  const add = () => {
    if (!d?.title.trim()) return;
    setRetos((x) => [...x, d]);
    setD(null);
    setText('');
  };
  return (
    <div className="quiz-card">
      <h2 className="quiz-title">¿Qué quieres conseguir?</h2>
      <p className="muted">Tus proyectos y retos: eso que llevas meses diciendo «el lunes empiezo». Escríbelo y dime cada cuánto.</p>
      <input className="sa-input" value={text} placeholder="Ej.: Apuntarme a nadar" onChange={(e) => write(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      {!d && (
        <div className="chips banal-chips">
          {RETO_EXAMPLES.map((e) => (
            <button key={e} className="chip example" onClick={() => pickExample(e)}>
              {e}
            </button>
          ))}
        </div>
      )}
      {d && (
        <div className="sa-card reto-card" style={{ '--cat': catById(d.category).color } as CSSProperties}>
          <div className="sa-head">
            <CatIcon cat={d.category} title={d.title} size={44} />
            <span className="grow">
              <strong>{d.title}</strong>
              <small>{describeReto(d)}</small>
            </span>
          </div>
          <p className="reto-q">¿Cada cuánto?</p>
          <div className="freq-grid">
            {FREQS.map((f) => (
              <button key={f.id} className={`freq ${d.freq === f.id ? 'on' : ''}`} onClick={() => set({ freq: f.id, times: f.id === 'mes' ? Math.min(d.times, 4) : d.times })}>
                <strong>{f.label}</strong>
                <small>{f.hint}</small>
              </button>
            ))}
          </div>
          {(d.freq === 'semana' || d.freq === 'mes') && (
            <>
              <p className="reto-q">¿Cuántas veces?</p>
              <div className="chips">
                {(d.freq === 'semana' ? [1, 2, 3, 4, 5] : [1, 2, 3, 4]).map((n) => (
                  <button key={n} className={`chip ${d.times === n ? 'on' : ''}`} onClick={() => set({ times: n })}>
                    {n}×
                  </button>
                ))}
              </div>
            </>
          )}
          {(d.freq === 'dia' || d.freq === 'semana' || d.freq === 'mes') && (
            <>
              <p className="reto-q">¿Cuánto rato cada vez?</p>
              <div className="chips">
                {[15, 30, 45, 60, 90, 120].map((m) => (
                  <button key={m} className={`chip ${d.minutes === m ? 'on' : ''}`} onClick={() => set({ minutes: m })}>
                    {fmtDuration(m)}
                  </button>
                ))}
              </div>
              <p className="reto-q">¿Qué días?</p>
              <div className="chips">
                {(
                  [
                    ['any', 'Me da igual'],
                    ['weekdays', 'Entre semana'],
                    ['weekends', 'Findes'],
                  ] as const
                ).map(([v, l]) => (
                  <button key={v} className={`chip ${d.when === v ? 'on' : ''}`} onClick={() => set({ when: v })}>
                    {l}
                  </button>
                ))}
              </div>
            </>
          )}
          {(d.freq === 'fecha' || d.freq === 'libre') && (
            <>
              <p className="reto-q">¿Cuántas horas le echas en total? (a ojo)</p>
              <div className="chips">
                {[5, 10, 20, 40, 80].map((h) => (
                  <button key={h} className={`chip ${d.hours === h ? 'on' : ''}`} onClick={() => set({ hours: h })}>
                    {h} h
                  </button>
                ))}
              </div>
            </>
          )}
          {d.freq === 'fecha' && (
            <>
              <p className="reto-q">¿Para cuándo?</p>
              <input type="date" className="sa-date" value={d.deadline} min={today} onChange={(e) => e.target.value && set({ deadline: e.target.value })} />
            </>
          )}
          <button className="btn primary wide sa-go" onClick={add}>
            <Icon name="plus" size={20} /> Añadir reto
          </button>
        </div>
      )}
      {retos.length > 0 && (
        <div className="ready-list">
          {retos.map((r, k) => (
            <span key={r.title + k} className="added-item">
              <span className="added-check">
                <Icon name="check" size={14} />
              </span>
              <CatIcon cat={r.category} title={r.title} size={34} />
              <span className="grow">
                <strong>{r.title}</strong>
                <small>{describeReto(r)}</small>
              </span>
              <button className="icon-btn" aria-label={`Quitar ${r.title}`} onClick={() => setRetos((x) => x.filter((_, j) => j !== k))}>
                ✕
              </button>
            </span>
          ))}
          <p className="muted small">¡Así me gusta! ¿Otro? Escríbelo arriba.</p>
        </div>
      )}
    </div>
  );
}
