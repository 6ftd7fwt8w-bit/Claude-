import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { DEFAULT_PROFILE, catById, type AppState, type CategoryId, type Profile } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
import { detectCategory, parseQuick } from '../lib/parse';
import { buildPlan, dutyTasks, isWorkDuty, profileWithDuties, type Duty } from '../lib/onboard';
import { addDays, fmtDuration, fmtShort, minToHm, nowMinutes, todayKey } from '../lib/time';
import { currentCtx } from '../store';
import { CatIcon, Icon } from './Icons';
import { DayPicker, DurationSelect, PossibleDays, PrefPicker, TimeSelect, prefToTask, type Pref } from './ui';
import { ColorLegend, WeekGrid } from './WeekGrid';
import { DayTimeline } from './DayTimeline';

type Step = 'hola' | 'rocas' | 'rocas-cal' | 'retos' | 'banal' | 'final';
const STEPS: Step[] = ['hola', 'rocas', 'rocas-cal', 'retos', 'banal', 'final'];

const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [6, 0];
const ALL = [1, 2, 3, 4, 5, 6, 0];
const DUTY_SUGGESTIONS: Duty[] = [
  { title: 'Trabajar', days: [1, 2, 3, 4, 5], start: 9 * 60, end: 18 * 60, category: 'trabajo' },
  { title: 'Ducha', days: [1, 2, 3, 4, 5, 6, 0], start: 7 * 60 + 30, end: 7 * 60 + 45, category: 'basicos' },
  { title: 'Comida', days: [1, 2, 3, 4, 5, 6, 0], start: 14 * 60, end: 15 * 60, category: 'basicos' },
  { title: 'Cena', days: [1, 2, 3, 4, 5, 6, 0], start: 21 * 60, end: 22 * 60, category: 'basicos' },
];
const RETO_EXAMPLES = ['Apuntarme a nadar', 'Crear una app', 'Montar una maqueta con mi hijo', 'Hacer ejercicio 3 días a la semana', 'Abdominales 2 días por semana'];
const BANAL_EXAMPLES = ['Hacer puzles', 'Jugar a videojuegos', 'Ver una serie', 'Leer novelas', 'Tocar la guitarra', 'Pintar', 'Quedar con amigos'];

/** «Trabajar de 9 a 18», «Gimnasio los findes a las 10»… → obligación con días y horas */
function dutyFromText(raw: string): Duty {
  const today = todayKey();
  const q = parseQuick(raw, today);
  const t = raw.toLowerCase();
  const days = /fin(es)? de semana|findes|s[aá]bados? y domingos?/.test(t) ? WEEKEND : /todos los d[ií]as|cada d[ií]a|diario/.test(t) ? ALL : WEEKDAYS;
  const title = (q.title || raw.trim()).replace(/\s*(los )?(fines de semana|findes|todos los d[ií]as|cada d[ií]a|entre semana)\s*/i, ' ').trim();
  const work = isWorkDuty(title);
  const start = q.start ?? (work ? 9 * 60 : 18 * 60);
  const minutes = q.totalMinutes ?? (work ? 9 * 60 : 60);
  return { title: title.charAt(0).toUpperCase() + title.slice(1), days, start, end: Math.min(23 * 60 + 59, start + minutes), category: work ? 'trabajo' : q.category ?? detectCategory(raw) ?? 'hogar' };
}

type Freq = 'dia' | 'semana' | 'mes' | 'fecha' | 'libre';
interface Reto {
  title: string;
  freq: Freq;
  times: number;
  minutes: number;
  when: 'any' | 'weekdays' | 'weekends';
  /** días en los que PUEDE caer (0 = domingo … 6 = sábado). Vacío: cualquiera */
  days: number[];
  pref: Pref;
  from: number;
  to: number;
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
    days: [],
    pref: 'cualquiera',
    from: 17 * 60,
    to: 20 * 60,
    hours: freq === 'fecha' || freq === 'libre' ? Math.round((q.totalMinutes ?? 20 * 60) / 60) : 20,
    deadline: q.deadline ?? addDays(today, 60),
    category: q.category ?? detectCategory(text) ?? 'proyectos',
  };
}

export function retoToTask(r: Reto): NewTaskInput {
  const base = { title: r.title, category: r.category, role: 'aspiracion' as const, ...prefToTask(r.pref ?? 'cualquiera', r.from ?? 17 * 60, r.to ?? 20 * 60) };
  const days = r.days.length && r.days.length < 7 ? r.days : undefined;
  if (r.freq === 'fecha' || r.freq === 'libre')
    return { ...base, kind: 'flexible', totalMinutes: r.hours * 60, sessionMinutes: 60, deadline: r.freq === 'fecha' ? r.deadline : undefined, isProject: true, days };
  if (r.freq === 'mes') return { ...base, kind: 'habito', totalMinutes: r.minutes, timesPerMonth: r.times };
  // las veces mandan; los días son solo en los que puede caer
  const times = r.freq === 'dia' ? 7 : r.times;
  return { ...base, kind: 'habito', totalMinutes: r.minutes, timesPerWeek: days ? Math.min(times, days.length) : times, days: r.freq === 'dia' ? undefined : days };
}

const DAY_SHORT = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
function daysLabel(days: number[]): string {
  return [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d)).map((d) => DAY_SHORT[d]).join(' ');
}

function describeReto(r: Reto): string {
  const pd = r.days.length && r.days.length < 7 ? ` · puede caer ${daysLabel(r.days)}` : '';
  if (r.freq === 'fecha') return `${r.hours} h en total · hasta el ${fmtShort(r.deadline)}${pd}`;
  if (r.freq === 'libre') return `${r.hours} h en total · sin prisa${pd}`;
  const when = r.days.length && r.freq === 'semana' ? ` · puede caer ${daysLabel(r.days)}` : '';
  if (r.freq === 'dia') return `Cada día · ${fmtDuration(r.minutes)}${when}`;
  if (r.freq === 'mes') return `${r.times}× al mes · ${fmtDuration(r.minutes)}${when}`;
  return `${r.days.length ? Math.min(r.times, r.days.length) : r.times}× por semana · ${fmtDuration(r.minutes)}${when}`;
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
  const [custom, setCustom] = useState('');
  const [retos, setRetos] = useState<Reto[]>([]);
  const [banal, setBanalRaw] = useState<Banal[]>([]);
  const [openBanal, setOpenBanal] = useState<string | null>(null);
  const banalTitles = banal.map((b) => b.title);
  const addBanal = (title: string) => setBanalRaw((x) => (x.some((y) => y.title === title) ? x : [...x, newBanal(title)]));
  const setBanal = (title: string, patch: Partial<Banal>) => setBanalRaw((x) => x.map((y) => (y.title === title ? { ...y, ...patch } : y)));
  const [finalView, setFinalView] = useState<'semana' | 'dia'>('semana');
  useEffect(() => {
    if (finalView !== 'dia') return;
    const t = setTimeout(() => document.querySelector('.final-day .tl-now')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
    return () => clearTimeout(t);
  }, [finalView]);
  const i = STEPS.indexOf(step);
  const go = (s: Step) => {
    setStep(s);
    window.scrollTo({ top: 0 });
  };
  const name = p.name.trim();

  const addDuty = (d: Duty) => {
    setDuties((x) => [...x, d]);
  };
  const setDuty = (k: number, patch: Partial<Duty>) => setDuties((x) => x.map((d, j) => (j === k ? { ...d, ...patch } : d)));

  const profile = useMemo(() => profileWithDuties(p, duties), [p, duties]);
  const tasks = useMemo<NewTaskInput[]>(
    () => [
      ...dutyTasks(duties),
      ...retos.map(retoToTask),
      ...banal.map(banalToTask),
    ],
    [duties, retos, banal],
  );
  // los próximos 7 días desde hoy (así no salen días ya pasados vacíos)
  const next7 = useMemo(() => Array.from({ length: 7 }, (_, k) => addDays(today, k)), [today]);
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
          <div className="hola">
            <div className="hola-demo" aria-hidden="true">
              <span className="hd-row r1">
                <i style={{ '--c': '#3E8FC0' } as CSSProperties}>
                  <Icon name="run" size={22} />
                </i>
                <b>Moverte 20 min</b>
                <em>+ foco</em>
              </span>
              <span className="hd-arrow">↓</span>
              <span className="hd-row r2">
                <i style={{ '--c': '#3FAE7E' } as CSSProperties}>
                  <Icon name="proyectos" size={22} />
                </i>
                <b>Tu proyecto</b>
                <em>rindes el doble</em>
              </span>
              <span className="hd-arrow">↓</span>
              <span className="hd-row r3">
                <i style={{ '--c': '#9C6ADE' } as CSSProperties}>
                  <Icon name="game" size={22} />
                </i>
                <b>Tu rato libre</b>
                <em>sin culpa</em>
              </span>
            </div>
            <h1>Sereno</h1>
            <p className="hola-claim">
              Rinde más.<br />
              Llega a todo.<br />
              <span>Sin estrés.</span>
            </p>
            <input className="quiz-input center-input" value={p.name} placeholder="¿Cómo te llamas?" onChange={(e) => setP({ ...p, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && go('rocas')} />
          </div>
        )}

        {step === 'rocas' && (
          <div className="quiz-card rocas">
            <div className="wake-bed">
              <label>
                <Icon name="sunrise" size={22} />
                <span>Me levanto a las</span>
                <TimeSelect value={p.wake} onChange={(wake) => setP({ ...p, wake })} label="Me levanto" from={3 * 60} />
              </label>
              <label>
                <Icon name="moon" size={22} />
                <span>Me acuesto a las</span>
                <TimeSelect value={p.bed} onChange={(bed) => setP({ ...p, bed })} label="Me acuesto" from={18 * 60} nextDay="(madrugada)" />
              </label>
            </div>
            <div className="relax-row">
              <Icon name="moon" size={18} />
              <span className="grow">Antes de dormir, sin tareas (para desconectar)</span>
              <DurationSelect value={p.relaxMinutes} onChange={(relaxMinutes) => setP({ ...p, relaxMinutes })} label="Desconectar antes de dormir" maxHours={4} />
            </div>
            <h2 className="quiz-title">¿Qué obligaciones tienes?</h2>
            <p className="muted small">Lo que haces sí o sí. Por ejemplo: trabajar, llevar a los niños al cole, ir al gimnasio…</p>
            <div className="mine">
              <input
                className="quiz-input"
                value={custom}
                placeholder="Escribe una y pulsa +"
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && custom.trim()) {
                    addDuty(dutyFromText(custom));
                    setCustom('');
                  }
                }}
              />
              <button
                className="mine-add"
                aria-label="Añadir"
                disabled={!custom.trim()}
                onClick={() => {
                  addDuty(dutyFromText(custom));
                  setCustom('');
                }}
              >
                <Icon name="plus" size={18} />
              </button>
            </div>
            <div className="chips duty-suggest">
              {DUTY_SUGGESTIONS.filter((x) => !duties.some((d) => d.title.toLowerCase() === x.title.toLowerCase())).map((x) => (
                <button key={x.title} className="chip example" onClick={() => addDuty({ ...x, days: [...x.days] })}>
                  + {x.title}
                </button>
              ))}
            </div>
            <div className="duty-list">
              {duties.map((d, k) => {
                const cat = isWorkDuty(d.title) ? 'trabajo' : d.category;
                return (
                  <div key={k} className="duty-line" style={{ '--cat': catById(cat).color } as CSSProperties}>
                    <div className="dl-top">
                      <CatIcon cat={cat} title={d.title} size={30} />
                      <input className="dl-title grow" value={d.title} aria-label="Nombre de la obligación" onChange={(e) => setDuty(k, { title: e.target.value })} />
                      {!d.split && (
                        <button
                          className="dl-split"
                          aria-label={`Partir ${d.title} en dos tramos`}
                          title="Partir en dos tramos (p. ej. jornada partida)"
                          onClick={() => {
                            const len = (d.end - d.start + 1440) % 1440 || 60;
                            const mid = d.start + Math.round(len / 2 / 30) * 30;
                            // p. ej. 9–18 → de 9 a 13:30 y de 15:30 a 18 (luego se ajusta)
                            setDuty(k, { end: mid, split: { start: Math.min(mid + 120, d.end - 30), end: d.end } });
                          }}
                        >
                          ✂ Partir
                        </button>
                      )}
                      <button className="dl-x" aria-label={`Quitar ${d.title}`} onClick={() => setDuties((x) => x.filter((_, j) => j !== k))}>
                        ✕
                      </button>
                    </div>
                    <div className="dl-bottom">
                      <DayPicker value={d.days} onChange={(days) => setDuty(k, { days: days.length ? days : d.days })} />
                      <span className="dl-times">
                        <TimeSelect value={d.start} onChange={(start) => setDuty(k, { start })} label="Desde" />
                        <span>a</span>
                        <TimeSelect value={d.end} onChange={(end) => setDuty(k, { end })} label="Hasta" from={(d.start + 15) % 1440} nextDay="(día sig.)" />
                      </span>
                    </div>
                    {d.split && (
                      <div className="dl-split-row">
                        <span>y de</span>
                        <TimeSelect value={d.split.start} onChange={(start) => setDuty(k, { split: { ...d.split!, start } })} label="Segundo tramo desde" />
                        <span>a</span>
                        <TimeSelect value={d.split.end} onChange={(end) => setDuty(k, { split: { ...d.split!, end } })} label="Segundo tramo hasta" />
                        <button className="dl-unsplit" aria-label="Quitar el segundo tramo" onClick={() => setDuty(k, { end: d.split!.end, split: undefined })}>
                          ✕
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {duties.length === 0 && <p className="dl-empty">Aún no has puesto ninguna. Si no tienes, sigue sin más.</p>}
            </div>
          </div>
        )}

        {step === 'rocas-cal' && rocksState && (
          <div className="quiz-card">
            <h2 className="quiz-title">Este es tu calendario de rocas</h2>
            <p className="muted">
              Estas horas son sagradas: <strong>ahí no te pongo nada, palabra</strong>. Lo blanco es tuyo para conquistar.
            </p>
            <div className="card wg-card">
              <WeekGrid state={rocksState} week={today} days={next7} today={today} hour={26} only="obligaciones" />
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
              {BANAL_EXAMPLES.filter((b) => !banalTitles.includes(b)).map((b) => (
                <button key={b} className="chip example" onClick={() => addBanal(b)}>
                  + {b}
                </button>
              ))}
            </div>
            <BanalInput onAdd={addBanal} />
            {banal.length > 0 && (
              <div className="ready-list">
                {banal.map((b) => {
                  const open = openBanal === b.title;
                  const when = b.pref === 'manana' ? 'Mañanas' : b.pref === 'tarde' ? 'Tardes' : b.pref === 'franja' ? `${minToHm(b.from)}–${minToHm(b.to)}` : 'Cuando sea';
                  return (
                    <div key={b.title} className={`bcard ${open ? 'open' : ''}`}>
                      <div className="bcard-top">
                        <CatIcon cat="aficiones" title={b.title} size={36} />
                        <strong className="grow">{b.title}</strong>
                        <button className="bcard-x" aria-label={`Quitar ${b.title}`} onClick={() => setBanalRaw((x) => x.filter((y) => y.title !== b.title))}>
                          ✕
                        </button>
                      </div>
                      <div className="bcard-sum">
                        <span>{b.times}× semana</span>
                        <span>mín. {fmtDuration(b.minutes)}</span>
                        <span>{when}</span>
                        {b.days.length > 0 && b.days.length < 7 && <span>{daysLabel(b.days)}</span>}
                        <button className="bcard-edit" onClick={() => setOpenBanal(open ? null : b.title)}>
                          {open ? 'Listo' : 'Cambiar'}
                        </button>
                      </div>
                      {open && (
                        <div className="bcard-panel">
                          <div className="bcard-row">
                            <span>Veces por semana</span>
                            <div className="chips">
                              {[1, 2, 3, 4].map((n) => (
                                <button key={n} className={`chip ${b.times === n ? 'on' : ''}`} onClick={() => setBanal(b.title, { times: n })}>
                                  {n}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="bcard-row col">
                            <span>¿Cuánto es lo mínimo que le dedicarías?</span>
                            <div className="chips">
                              {[30, 45, 60, 90].map((m) => (
                                <button key={m} className={`chip ${b.minutes === m ? 'on' : ''}`} onClick={() => setBanal(b.title, { minutes: m })}>
                                  {fmtDuration(m)}
                                </button>
                              ))}
                            </div>
                            <small className="days-hint">Cuanto más corto, más fácil encajarlo en los huecos que te quedan.</small>
                          </div>
                          <div className="bcard-row col">
                            <span>¿Cuándo te apetece?</span>
                            <PrefPicker pref={b.pref} from={b.from} to={b.to} onChange={(v) => setBanal(b.title, v)} />
                          </div>
                          <div className="bcard-row col">
                            <span>¿Qué días puede caer?</span>
                            <PossibleDays value={b.days} onChange={(days) => setBanal(b.title, { days })} />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {step === 'final' && finalState && (
          <div className="quiz-card">
            <h2 className="quiz-title">Empezando a cambiar cosas{name ? `, ${name}` : ''}</h2>
            <p className="muted small">Este es tu calendario provisional. Tranqui: lo podrás ajustar y completar cuando quieras.</p>
            <div className="segmented two final-seg">
              <button className={finalView === 'semana' ? 'on' : ''} onClick={() => setFinalView('semana')}>
                Semana
              </button>
              <button className={finalView === 'dia' ? 'on' : ''} onClick={() => setFinalView('dia')}>
                Hoy, hora a hora
              </button>
            </div>
            {finalView === 'semana' ? (
              <div className="card wg-card">
                <WeekGrid state={finalState} week={today} days={next7} today={today} hour={26} />
              </div>
            ) : (
              <div className="card agenda-card final-day">
                <DayTimeline state={finalState} date={today} now={nowMinutes()} onTap={() => {}} onToggle={() => {}} />
              </div>
            )}
            <ColorLegend compact state={finalState} />
          </div>
        )}
      </div>

      <div className="quiz-actions">
        {step === 'hola' && (
          <button className="btn primary wide" onClick={() => go('rocas')}>
            Empezar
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

interface Banal {
  title: string;
  times: number;
  minutes: number;
  days: number[];
  pref: Pref;
  from: number;
  to: number;
}
const newBanal = (title: string): Banal => ({
  title,
  times: 1,
  minutes: 30,
  days: /finde|fin de semana|s[aá]bado|domingo/i.test(title) ? [6, 0] : [],
  pref: 'cualquiera',
  from: 21 * 60 + 30,
  to: 23 * 60,
});
export function banalToTask(b: Banal): NewTaskInput {
  const days = b.days.length && b.days.length < 7 ? b.days : undefined;
  return {
    title: b.title,
    category: 'aficiones',
    kind: 'habito',
    totalMinutes: b.minutes,
    timesPerWeek: days ? Math.min(b.times, days.length) : b.times,
    days,
    role: 'banalidad',
    ...prefToTask(b.pref, b.from, b.to),
  };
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
  const [editingAt, setEditingAt] = useState<number | null>(null);
  const write = (t: string) => {
    setText(t);
    setD(t.trim() ? (old) => (old ? { ...retoFromText(t, today), freq: old.freq, times: old.times, minutes: old.minutes, when: old.when, days: old.days, pref: old.pref, from: old.from, to: old.to, hours: old.hours, deadline: old.deadline, title: editingAt != null ? t.trim() : retoFromText(t, today).title } : retoFromText(t, today)) : null);
  };
  const pickExample = (t: string) => {
    setText(t);
    setD(retoFromText(t, today));
  };
  const set = (patch: Partial<Reto>) => setD((x) => (x ? { ...x, ...patch } : x));
  const add = () => {
    if (!d?.title.trim()) return;
    setRetos((x) => (editingAt != null ? x.map((r, j) => (j === editingAt ? d : r)) : [...x, d]));
    setD(null);
    setText('');
    setEditingAt(null);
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
              <DurationSelect value={d.minutes} onChange={(minutes) => set({ minutes })} label="Cada vez" />
            </>
          )}
          {(d.freq === 'fecha' || d.freq === 'libre') && (
            <>
              <p className="reto-q">¿Cuántas horas le echas en total? (a ojo)</p>
              <DurationSelect value={d.hours * 60} onChange={(m) => set({ hours: Math.max(1, Math.round(m / 60)) })} label="Horas en total" maxHours={300} hoursOnly />
            </>
          )}
          {d.freq !== 'dia' && d.freq !== 'mes' && (
            <>
              <p className="reto-q">¿Qué días puede caer?</p>
              <PossibleDays value={d.days} onChange={(days) => set({ days })} />
            </>
          )}
          <p className="reto-q">¿Cuándo prefieres?</p>
          <PrefPicker pref={d.pref ?? 'cualquiera'} from={d.from ?? 17 * 60} to={d.to ?? 20 * 60} onChange={(v) => set(v)} />
          {d.freq === 'fecha' && (
            <>
              <p className="reto-q">¿Para cuándo?</p>
              <input type="date" className="sa-date" value={d.deadline} min={today} onChange={(e) => e.target.value && set({ deadline: e.target.value })} />
            </>
          )}
          <button className="btn primary wide sa-go" onClick={add}>
            {editingAt != null ? (
              <>
                <Icon name="check" size={20} /> Guardar cambios
              </>
            ) : (
              <>
                <Icon name="plus" size={20} /> Añadir reto
              </>
            )}
          </button>
        </div>
      )}
      {retos.length > 0 && (
        <div className="ready-list">
          {retos.map((r, k) => (
            <span key={r.title + k} className={`added-item ${editingAt === k ? 'editing' : ''}`}>
              <span className="added-check">
                <Icon name="check" size={14} />
              </span>
              <CatIcon cat={r.category} title={r.title} size={34} />
              <button
                className="grow added-edit"
                onClick={() => {
                  setEditingAt(k);
                  setD(r);
                  setText(r.title);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              >
                <strong>{r.title}</strong>
                <small>
                  {describeReto(r)} · <u>editar</u>
                </small>
              </button>
              <button className="icon-btn" aria-label={`Quitar ${r.title}`} onClick={() => setRetos((x) => x.filter((_, j) => j !== k))}>
                ✕
              </button>
            </span>
          ))}
          <p className="muted small">¡Así me gusta! Toca uno para cambiarlo, o escribe otro arriba.</p>
        </div>
      )}
    </div>
  );
}
