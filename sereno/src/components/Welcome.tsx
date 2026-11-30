import { useState, type CSSProperties } from 'react';
import { DEFAULT_PROFILE, catById, type Profile } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
import { detectCategory, parseQuick } from '../lib/parse';
import { fmtDuration, minToHm, todayKey } from '../lib/time';
import { toDraft, toTask } from './QuickCapture';
import { CatIcon, Icon, type IconName } from './Icons';
import { DayPicker, TimeInput } from './ui';

type Step = 'hola' | 'dia' | 'obligaciones' | 'actividad' | 'proyecto' | 'listo';
const STEPS: Step[] = ['hola', 'dia', 'obligaciones', 'actividad', 'proyecto', 'listo'];

export interface Duty {
  title: string;
  days: number[];
  start: number;
  end: number;
}

const WEEKDAYS = [1, 2, 3, 4, 5];
const DUTY_PRESETS: { title: string; icon: IconName; days: number[]; start: number; end: number }[] = [
  { title: 'Trabajo', icon: 'trabajo', days: WEEKDAYS, start: 9 * 60, end: 18 * 60 },
  { title: 'Clases o estudiar', icon: 'book', days: WEEKDAYS, start: 9 * 60, end: 14 * 60 },
  { title: 'Llevar a los niños al cole', icon: 'familia', days: WEEKDAYS, start: 8 * 60 + 30, end: 9 * 60 },
  { title: 'Tareas de casa', icon: 'hogar', days: [1, 2, 3, 4, 5, 6], start: 10 * 60, end: 12 * 60 },
  { title: 'Cocinar', icon: 'meal', days: [1, 2, 3, 4, 5, 6, 0], start: 13 * 60, end: 14 * 60 },
  { title: 'Cuidar de alguien', icon: 'person', days: WEEKDAYS, start: 17 * 60, end: 19 * 60 },
];
const isWork = (t: string) => /trabaj|oficina|clases|estudi|universidad|instituto/i.test(t);
const DAY_SHORT = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const daysLabel = (d: number[]) =>
  d.length === 7 ? 'Todos los días' : d.length === 5 && WEEKDAYS.every((x) => d.includes(x)) ? 'De lunes a viernes' : [1, 2, 3, 4, 5, 6, 0].filter((x) => d.includes(x)).map((x) => DAY_SHORT[x]).join(' ');

/**
 * Primera vez: en 1 minuto la persona deja su semana real preparada.
 * Nada inventado: solo lo que ella pone.
 */
export function Welcome({ onDone }: { onDone: (p: Profile, tasks: NewTaskInput[]) => void }) {
  const today = todayKey();
  const [step, setStep] = useState<Step>('hola');
  const [p, setP] = useState<Profile>({ ...DEFAULT_PROFILE, works: false, commute: 0 });
  const [duties, setDuties] = useState<Duty[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [custom, setCustom] = useState('');
  const [activities, setActivities] = useState<NewTaskInput[]>([]);
  const [project, setProject] = useState<NewTaskInput | null>(null);
  const set = (patch: Partial<Profile>) => setP((x) => ({ ...x, ...patch }));
  const i = STEPS.indexOf(step);
  const go = (s: Step) => {
    setStep(s);
    window.scrollTo({ top: 0 });
  };

  const addDuty = (d: Duty) => {
    setDuties((x) => [...x, d]);
    setOpen(duties.length);
  };
  const setDuty = (k: number, patch: Partial<Duty>) => setDuties((x) => x.map((d, j) => (j === k ? { ...d, ...patch } : d)));

  const finish = () => {
    const work = duties.find((d) => isWork(d.title));
    const profile: Profile = work
      ? { ...p, works: true, workDays: work.days, workStart: work.start, workEnd: work.end, createdAt: today }
      : { ...p, works: false, createdAt: today };
    const dutyTasks: NewTaskInput[] = duties
      .filter((d) => d !== work)
      .map((d) => ({
        title: d.title,
        category: detectCategory(d.title) ?? 'hogar',
        kind: 'habito',
        totalMinutes: Math.max(15, d.end - d.start),
        timesPerWeek: d.days.length,
        days: d.days,
        fixedStart: d.start,
        routine: true,
      }));
    onDone(profile, [...dutyTasks, ...activities, ...(project ? [project] : [])]);
  };

  return (
    <div className="quiz">
      {i > 0 && step !== 'listo' && (
        <div className="quiz-top">
          <button className="quiz-back" aria-label="Atrás" onClick={() => go(STEPS[i - 1])}>
            ‹
          </button>
          <span className="quiz-bar">
            <span style={{ width: `${(i / (STEPS.length - 1)) * 100}%` }} />
          </span>
          <span className="quiz-count">
            {i}/{STEPS.length - 2}
          </span>
        </div>
      )}

      <div className="quiz-body" key={step}>
        {step === 'hola' && (
          <div className="hello quiz-hello">
            <div className="hello-art small" aria-hidden="true">
              <div className="hello-sun">
                <Icon name="leaf" size={44} />
              </div>
              {(['bienestar', 'pareja', 'proyectos', 'social', 'aficiones', 'familia'] as const).map((c, k) => (
                <span key={c} className={`hello-orbit o${k}`}>
                  <CatIcon cat={c} size={34} />
                </span>
              ))}
            </div>
            <h1>Sereno</h1>
            <p className="lead">Te ayudo a conseguir lo que quieres sin sacrificar lo que más te importa.</p>
            <p className="muted">En 1 minuto dejamos tu semana preparada.</p>
            <input className="quiz-input center-input" value={p.name} placeholder="¿Cómo te llamas?" onChange={(e) => set({ name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && go('dia')} />
          </div>
        )}

        {step === 'dia' && (
          <div className="quiz-card">
            <span className="quiz-icon">
              <Icon name="sunrise" size={34} />
            </span>
            <h2 className="quiz-title">{p.name ? `${p.name}, ¿a qué hora` : '¿A qué hora'} empieza y acaba tu día?</h2>
            <div className="row2 big-times">
              <TimeInput label="Me levanto" value={p.wake} onChange={(wake) => set({ wake })} />
              <TimeInput label="Me acuesto" value={p.bed} onChange={(bed) => set({ bed })} />
            </div>
          </div>
        )}

        {step === 'obligaciones' && (
          <div className="quiz-card">
            <span className="quiz-icon">
              <Icon name="calendar" size={34} />
            </span>
            <h2 className="quiz-title">¿Qué tienes que hacer sí o sí cada semana?</h2>
            <p className="muted">Tus obligaciones y a qué hora. Así nunca te pongo nada encima.</p>
            <div className="duty-presets">
              {DUTY_PRESETS.filter((x) => !duties.some((d) => d.title === x.title)).map((x) => (
                <button key={x.title} className="duty-preset" onClick={() => addDuty({ title: x.title, days: x.days, start: x.start, end: x.end })}>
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
                placeholder="Otra: «Ir a ver a mi madre»"
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && custom.trim()) {
                    addDuty({ title: custom.trim(), days: WEEKDAYS, start: 17 * 60, end: 18 * 60 });
                    setCustom('');
                  }
                }}
              />
              {custom.trim() && (
                <button
                  className="mine-add"
                  aria-label="Añadir"
                  onClick={() => {
                    addDuty({ title: custom.trim(), days: WEEKDAYS, start: 17 * 60, end: 18 * 60 });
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
                  const cat = isWork(d.title) ? 'trabajo' : detectCategory(d.title) ?? 'hogar';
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
                          <DayPicker value={d.days} onChange={(days) => setDuty(k, { days })} />
                          <div className="row2">
                            <TimeInput label="De" value={d.start} onChange={(start) => setDuty(k, { start })} />
                            <TimeInput label="A" value={d.end} onChange={(end) => setDuty(k, { end })} />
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

        {step === 'actividad' && (
          <Teach
            icon="aficiones"
            title="Ahora tú: añade algo que quieras hacer y nunca encuentras tiempo"
            how="Escríbelo como se lo dirías a un amigo. Yo entiendo cuándo y cuánto, y le busco hueco."
            examples={['Tocar la guitarra 2 veces por semana', 'Ir a correr los martes y jueves', 'Leer 30 min cada día']}
            placeholder="Ej.: Yoga 2 veces por semana"
            kind="actividad"
            items={activities}
            onAdd={(t) => setActivities((x) => [...x, t])}
            onRemove={(k) => setActivities((x) => x.filter((_, j) => j !== k))}
          />
        )}

        {step === 'proyecto' && (
          <Teach
            icon="proyectos"
            title="¿Hay algún proyecto en el que quieras avanzar?"
            how="Algo más grande que se hace poco a poco. Lo parto en ratos y te enseño cómo avanzas."
            examples={['Escribir mi libro 20 h', 'Aprender inglés 30 h antes de junio', 'Ordenar el trastero 4 h']}
            placeholder="Ej.: Montar mi web 10 h"
            kind="proyecto"
            items={project ? [project] : []}
            onAdd={(t) => setProject(t)}
            onRemove={() => setProject(null)}
          />
        )}

        {step === 'listo' && (
          <div className="quiz-card ready">
            <span className="sa-done-icon">
              <Icon name="check" size={36} />
            </span>
            <h2 className="quiz-title">¡Tu semana está lista{p.name ? `, ${p.name}` : ''}!</h2>
            <p className="muted">Esto es lo que he preparado con lo que me has contado:</p>
            <div className="ready-list">
              {duties.map((d) => (
                <span key={d.title}>
                  <CatIcon cat={isWork(d.title) ? 'trabajo' : detectCategory(d.title) ?? 'hogar'} title={d.title} size={34} />
                  <span className="grow">
                    <strong>{d.title}</strong>
                    <small>
                      {daysLabel(d.days)} · {minToHm(d.start)}–{minToHm(d.end)}
                    </small>
                  </span>
                </span>
              ))}
              {[...activities, ...(project ? [project] : [])].map((t) => (
                <span key={t.title}>
                  <CatIcon cat={t.category} title={t.title} size={34} />
                  <span className="grow">
                    <strong>{t.title}</strong>
                    <small>{describe(t)} · en tus huecos libres</small>
                  </span>
                </span>
              ))}
              {!duties.length && !activities.length && !project && <p className="muted">Nada todavía: podrás añadirlo cuando quieras con «Añadir».</p>}
            </div>
          </div>
        )}
      </div>

      <div className="quiz-actions">
        {step === 'hola' && (
          <button className="btn primary wide" onClick={() => go('dia')}>
            Empezar
          </button>
        )}
        {step === 'dia' && (
          <button className="btn primary wide" onClick={() => go('obligaciones')}>
            Siguiente
          </button>
        )}
        {step === 'obligaciones' && (
          <button className="btn primary wide" onClick={() => go('actividad')}>
            {duties.length ? 'Siguiente' : 'No tengo obligaciones fijas'}
          </button>
        )}
        {step === 'actividad' && (
          <button className="btn primary wide" onClick={() => go('proyecto')}>
            {activities.length ? 'Siguiente' : 'Ahora no'}
          </button>
        )}
        {step === 'proyecto' && (
          <button className="btn primary wide" onClick={() => go('listo')}>
            {project ? 'Siguiente' : 'Ahora no'}
          </button>
        )}
        {step === 'listo' && (
          <button className="btn primary wide" onClick={finish}>
            Ver mi semana
          </button>
        )}
      </div>
    </div>
  );
}

function describe(t: NewTaskInput): string {
  if (t.kind === 'habito') return t.timesPerMonth ? `${t.timesPerMonth}× al mes · ${fmtDuration(t.totalMinutes)}` : `${t.days?.length || t.timesPerWeek}× por semana · ${fmtDuration(t.totalMinutes)}`;
  if (t.kind === 'flexible') return `${fmtDuration(t.totalMinutes)} en total`;
  return fmtDuration(t.totalMinutes);
}

/** Enseña a añadir y hace que la persona lo haga ella misma */
function Teach({
  icon,
  title,
  how,
  examples,
  placeholder,
  kind,
  items,
  onAdd,
  onRemove,
}: {
  icon: IconName;
  title: string;
  how: string;
  examples: string[];
  placeholder: string;
  kind: 'actividad' | 'proyecto';
  items: NewTaskInput[];
  onAdd: (t: NewTaskInput) => void;
  onRemove: (k: number) => void;
}) {
  const today = todayKey();
  const [text, setText] = useState('');
  const [times, setTimes] = useState<number | null>(null);
  const [minutes, setMinutes] = useState<number | null>(null);
  const [hours, setHours] = useState<number | null>(null);
  const [bump, setBump] = useState(0);

  const preview = (): NewTaskInput | null => {
    if (!text.trim()) return null;
    if (kind === 'proyecto') {
      const q = parseQuick(text, today);
      const cat = q.category && ['proyectos', 'trabajo', 'aficiones'].includes(q.category) ? q.category : 'proyectos';
      const total = hours ? hours * 60 : q.totalMinutes ?? 10 * 60;
      return { title: q.title || text.trim(), category: cat, kind: 'flexible', totalMinutes: total, sessionMinutes: 60, deadline: q.deadline, isProject: true };
    }
    const d = toDraft(text, today);
    if (d.repeat === 'no' && d.mode === 'hueco') {
      d.repeat = 'semana';
      d.times = 2;
      d.minutes = d.minutes > 120 ? 60 : d.minutes;
    }
    if (times) d.times = times;
    if (minutes) d.minutes = minutes;
    if (d.category === 'gestiones') d.category = 'aficiones';
    return toTask(d, today);
  };
  const t = preview();
  const add = () => {
    if (!t) return;
    onAdd(t);
    setText('');
    setTimes(null);
    setMinutes(null);
    setHours(null);
    setBump((b) => b + 1);
  };

  return (
    <div className="quiz-card">
      <span className="quiz-icon">
        <Icon name={icon} size={34} />
      </span>
      <h2 className="quiz-title">{title}</h2>
      <p className="teach-how">
        <Icon name="wand" size={18} /> {how}
      </p>
      <input className="sa-input" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      {!text && (
        <div className="sa-examples">
          <span className="muted small">Toca uno para probar:</span>
          {examples.map((e) => (
            <button key={e} className="sa-example" onClick={() => setText(e)}>
              {e}
            </button>
          ))}
        </div>
      )}
      {t && (
        <div className="sa-card teach-card" style={{ '--cat': catById(t.category).color } as CSSProperties}>
          <div className="sa-head">
            <CatIcon cat={t.category} title={t.title} size={44} />
            <span className="grow">
              <strong>{t.title}</strong>
              <small>
                {catById(t.category).label} · {describe(t)}
              </small>
            </span>
          </div>
          {kind === 'actividad' && t.kind === 'habito' && !t.days?.length && !t.timesPerMonth && (
            <div className="teach-chips">
              <span className="muted small">Veces por semana</span>
              <div className="chips">
                {[1, 2, 3, 5, 7].map((n) => (
                  <button key={n} className={`chip ${t.timesPerWeek === n ? 'on' : ''}`} onClick={() => setTimes(n)}>
                    {n === 7 ? 'Cada día' : `${n}×`}
                  </button>
                ))}
              </div>
            </div>
          )}
          {kind === 'actividad' && (
            <div className="teach-chips">
              <span className="muted small">Cada vez</span>
              <div className="chips">
                {[15, 30, 60, 90].map((m) => (
                  <button key={m} className={`chip ${t.totalMinutes === m ? 'on' : ''}`} onClick={() => setMinutes(m)}>
                    {fmtDuration(m)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {kind === 'proyecto' && (
            <div className="teach-chips">
              <span className="muted small">Horas en total (más o menos)</span>
              <div className="chips">
                {[5, 10, 20, 40, 80].map((h) => (
                  <button key={h} className={`chip ${t.totalMinutes === h * 60 ? 'on' : ''}`} onClick={() => setHours(h)}>
                    {h} h
                  </button>
                ))}
              </div>
            </div>
          )}
          <button className="btn primary wide sa-go" onClick={add}>
            <Icon name="plus" size={20} /> Añadir
          </button>
        </div>
      )}
      {items.length > 0 && (
        <div className="ready-list added" key={bump}>
          {items.map((x, k) => (
            <span key={x.title + k} className="added-item">
              <span className="added-check">
                <Icon name="check" size={14} />
              </span>
              <CatIcon cat={x.category} title={x.title} size={34} />
              <span className="grow">
                <strong>{x.title}</strong>
                <small>{describe(x)}</small>
              </span>
              <button className="icon-btn" aria-label={`Quitar ${x.title}`} onClick={() => onRemove(k)}>
                ✕
              </button>
            </span>
          ))}
          {kind === 'actividad' && <p className="muted small">¡Bien! Puedes añadir otra o pasar al siguiente paso.</p>}
        </div>
      )}
    </div>
  );
}
