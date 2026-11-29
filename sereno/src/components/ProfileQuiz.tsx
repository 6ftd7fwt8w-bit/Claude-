import { useEffect, useState, type CSSProperties } from 'react';
import { DEFAULT_PROFILE, type Chronotype, type Profile, type ValueGoal } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
import type { PaletteId } from '../lib/palettes';
import { AFICION_SUGGESTIONS } from '../lib/suggestions';
import { parseQuick } from '../lib/parse';
import {
  DIM_LABEL,
  DROPS_PER_ANSWER,
  PRIORITIES,
  QUESTIONS,
  SCHEDULE_FACT,
  planFromQuiz,
  type Curiosity,
  type Dim,
  type Persona,
  type Priority,
  type QuizAnswers,
} from '../lib/quiz';
import { fmtDuration, todayKey } from '../lib/time';
import { CatIcon, Icon, type IconName } from './Icons';
import { PalettePicker } from './PalettePicker';
import { TimeInput } from './ui';

type Step =
  | { kind: 'hola' }
  | { kind: 'intro' }
  | { kind: 'pregunta'; index: number }
  | { kind: 'prioridad' }
  | { kind: 'aficiones' }
  | { kind: 'horario' }
  | { kind: 'analisis' }
  | { kind: 'resultado' };

const STEPS: Step[] = [
  { kind: 'hola' },
  { kind: 'intro' },
  ...QUESTIONS.map((_, index): Step => ({ kind: 'pregunta', index })),
  { kind: 'prioridad' },
  { kind: 'aficiones' },
  { kind: 'horario' },
  { kind: 'analisis' },
  { kind: 'resultado' },
];
/** las 10 preguntas del test (el horario es un detalle final, no cuenta) */
const TOTAL = QUESTIONS.length + 2;
const CHEERS = ['¡Bien!', '¡Genial!', '¡Muy interesante!', '¡Sigue así!', '¡Mitad del camino!', '¡Vas muy bien!', '¡Me encanta!', '¡Ya casi!', '¡Casi lo tienes!', '¡Última!'];

export interface QuizResult {
  persona: Persona;
  drops: number;
}

export function ProfileQuiz({
  onDone,
  palette,
  onPalette,
}: {
  onDone: (p: Profile, tasks: NewTaskInput[], values: ValueGoal[], vision: string | undefined, extra: QuizResult) => void;
  palette?: PaletteId;
  onPalette: (id: PaletteId) => void;
}) {
  const [i, setI] = useState(0);
  const [fact, setFact] = useState<Curiosity | null>(null);
  const [drops, setDrops] = useState(0);
  const [bump, setBump] = useState(0);
  const [a, setA] = useState<QuizAnswers>({
    name: '',
    picks: {},
    hobbies: [],
    routine: {
      wake: DEFAULT_PROFILE.wake,
      bed: DEFAULT_PROFILE.bed,
      works: true,
      workStart: DEFAULT_PROFILE.workStart,
      workEnd: DEFAULT_PROFILE.workEnd,
      chronotype: 'neutro',
    },
  });
  const [projectText, setProjectText] = useState('');
  const [projectHours, setProjectHours] = useState(10);
  const [answered, setAnswered] = useState(0);
  const step = STEPS[i];
  const qNum = step.kind === 'pregunta' ? step.index + 1 : step.kind === 'prioridad' ? TOTAL - 1 : step.kind === 'aficiones' ? TOTAL : TOTAL;
  const progress = step.kind === 'horario' ? 1 : (qNum - 1 + (fact ? 1 : 0)) / TOTAL;

  const next = () => {
    setFact(null);
    setI((x) => Math.min(STEPS.length - 1, x + 1));
    window.scrollTo({ top: 0 });
  };
  const reward = (f?: Curiosity) => {
    setDrops((d) => d + DROPS_PER_ANSWER);
    setAnswered((n) => n + 1);
    setBump((b) => b + 1);
    if (f) setFact(f);
    else next();
  };
  const set = (patch: Partial<QuizAnswers>) => setA((x) => ({ ...x, ...patch }));
  const setRoutine = (patch: Partial<QuizAnswers['routine']>) => setA((x) => ({ ...x, routine: { ...x.routine, ...patch } }));

  const plan = step.kind === 'resultado' ? planFromQuiz(a) : null;
  const finish = () => {
    const pl = planFromQuiz(a);
    onDone({ ...DEFAULT_PROFILE, ...pl.profile, createdAt: todayKey() } as Profile, pl.tasks, pl.values, undefined, { persona: pl.persona, drops });
  };

  return (
    <div className="quiz">
      {(step.kind === 'pregunta' || step.kind === 'prioridad' || step.kind === 'aficiones' || step.kind === 'horario') && (
        <div className="quiz-top">
          <button className="quiz-back" aria-label="Atrás" onClick={() => (setFact(null), setI((x) => Math.max(0, x - 1)))}>
            ‹
          </button>
          <span className="quiz-bar">
            <span style={{ width: `${Math.max(4, progress * 100)}%` }} />
          </span>
          <span className="quiz-count">{step.kind === 'horario' ? '✓' : `${qNum}/${TOTAL}`}</span>
          <span className="quiz-drops" key={bump}>
            <Icon name="drop" size={16} /> {drops}
          </span>
        </div>
      )}

      <div className="quiz-body" key={i}>
        {step.kind === 'hola' && (
          <div className="hello">
            <div className="hello-art" aria-hidden="true">
              <div className="hello-sun">
                <Icon name="leaf" size={54} />
              </div>
              {(['bienestar', 'pareja', 'proyectos', 'social', 'aficiones', 'familia'] as const).map((c, k) => (
                <span key={c} className={`hello-orbit o${k}`}>
                  <CatIcon cat={c} size={40} />
                </span>
              ))}
            </div>
            <h1>Sereno</h1>
            <p className="lead">Mente tranquila, máximo potencial.</p>
            <p className="muted">Descubre en 2 minutos dónde se te escapa el tiempo y la energía. Con eso te preparo un plan a tu medida.</p>
            <div className="hello-style">
              <span className="muted small">Elige tu estilo</span>
              <PalettePicker value={palette} onChange={onPalette} />
            </div>
          </div>
        )}

        {step.kind === 'intro' && (
          <div className="quiz-intro">
            <p className="quiz-kicker">Antes de empezar</p>
            <h2 className="quiz-title">Vamos a descubrir cómo te organizas de verdad</h2>
            <ul className="intro-list">
              <li>
                <span className="intro-ico">
                  <Icon name="spark" size={22} />
                </span>
                <span>
                  <strong>Analizo tu perfil</strong> para ver dónde se te escapan el tiempo y la energía.
                </span>
              </li>
              <li>
                <span className="intro-ico">
                  <Icon name="balance" size={22} />
                </span>
                <span>
                  <strong>Consigues tus objetivos</strong> sin sacrificar a tu familia, tu descanso ni lo que te gusta.
                </span>
              </li>
              <li>
                <span className="intro-ico">
                  <Icon name="calendar" size={22} />
                </span>
                <span>
                  <strong>Te preparo un plan a tu medida</strong> que se adapta cada día a tu energía.
                </span>
              </li>
            </ul>
            <div className="intro-pills">
              <span>
                <Icon name="star" size={14} /> 10 preguntas
              </span>
              <span>
                <Icon name="clock" size={14} /> 2 minutos
              </span>
              <span>
                <Icon name="drop" size={14} /> Gotas de premio
              </span>
            </div>
            <label className="field">
              <span>¿Cómo te llamas?</span>
              <input className="quiz-input" value={a.name} placeholder="Tu nombre" onChange={(e) => set({ name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && next()} />
            </label>
            <p className="muted small">No hay respuestas buenas ni malas: responde lo primero que te venga.</p>
          </div>
        )}

        {step.kind === 'pregunta' && (
          <QuizCard icon={QUESTIONS[step.index].icon} kicker={QUESTIONS[step.index].kicker} title={QUESTIONS[step.index].text}>
            <div className="quiz-options">
              {QUESTIONS[step.index].options.map((o, k) => (
                <button
                  key={o.label}
                  className={`quiz-option ${a.picks[QUESTIONS[step.index].id] === k ? 'on' : ''}`}
                  disabled={!!fact}
                  onClick={() => {
                    set({ picks: { ...a.picks, [QUESTIONS[step.index].id]: k } });
                    reward(QUESTIONS[step.index].fact);
                  }}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </QuizCard>
        )}

        {step.kind === 'prioridad' && (
          <QuizCard icon="star" kicker="Si pudieras…" title="Si tuvieras 5 horas más cada semana, ¿a qué las dedicarías?">
            <div className="quiz-options">
              {PRIORITIES.map((pr) => (
                <button
                  key={pr.id}
                  className={`quiz-option with-ico ${a.priority === pr.id ? 'on' : ''}`}
                  disabled={!!fact}
                  onClick={() => {
                    set({ priority: pr.id as Priority });
                    if (pr.id !== 'proyecto') reward(pr.fact);
                  }}
                >
                  <Icon name={pr.icon} size={22} /> {pr.label}
                </button>
              ))}
            </div>
            {a.priority === 'proyecto' && !fact && (
              <div className="quiz-follow">
                <p className="quiz-sub">¿Cuál es?</p>
                <input className="quiz-input" autoFocus value={projectText} placeholder="Ej.: Escribir mi libro, aprender inglés…" onChange={(e) => setProjectText(e.target.value)} />
                <div className="chips">
                  {[5, 10, 20, 40, 80].map((h) => (
                    <button key={h} className={`chip ${projectHours === h ? 'on' : ''}`} onClick={() => setProjectHours(h)}>
                      {h} h en total
                    </button>
                  ))}
                </div>
              </div>
            )}
          </QuizCard>
        )}

        {step.kind === 'aficiones' && (
          <QuizCard icon="aficiones" kicker="La última" title="Elige hasta 3 cosas que te encantaría hacer más">
            <div className="quiz-hobbies">
              {AFICION_SUGGESTIONS.map((h) => {
                const on = a.hobbies.includes(h.title);
                return (
                  <button
                    key={h.title}
                    className={`quiz-hobby ${on ? 'on' : ''}`}
                    disabled={!on && a.hobbies.length >= 3}
                    onClick={() => set({ hobbies: on ? a.hobbies.filter((x) => x !== h.title) : [...a.hobbies, h.title] })}
                  >
                    <CatIcon cat="aficiones" title={h.title} size={30} />
                    <span>{h.title}</span>
                  </button>
                );
              })}
            </div>
          </QuizCard>
        )}

        {step.kind === 'horario' && (
          <QuizCard icon="clock" kicker="¡Test completado! Un último detalle" title="Tu día en tres datos">
            <div className="row2">
              <TimeInput label="Me levanto" value={a.routine.wake} onChange={(wake) => setRoutine({ wake })} />
              <TimeInput label="Me acuesto" value={a.routine.bed} onChange={(bed) => setRoutine({ bed })} />
            </div>
            <div className="field">
              <span>¿Trabajas o estudias con horario?</span>
              <div className="chips">
                <button className={`chip ${a.routine.works ? 'on' : ''}`} onClick={() => setRoutine({ works: true })}>
                  Sí
                </button>
                <button className={`chip ${!a.routine.works ? 'on' : ''}`} onClick={() => setRoutine({ works: false })}>
                  No
                </button>
              </div>
            </div>
            {a.routine.works && (
              <div className="row2">
                <TimeInput label="Empiezo" value={a.routine.workStart} onChange={(workStart) => setRoutine({ workStart })} />
                <TimeInput label="Termino" value={a.routine.workEnd} onChange={(workEnd) => setRoutine({ workEnd })} />
              </div>
            )}
            <div className="field">
              <span>¿Cuándo rindes más?</span>
              <div className="chips">
                {(
                  [
                    ['manana', 'Por la mañana'],
                    ['noche', 'Por la tarde-noche'],
                    ['neutro', 'Me da igual'],
                  ] as [Chronotype, string][]
                ).map(([v, l]) => (
                  <button key={v} className={`chip ${a.routine.chronotype === v ? 'on' : ''}`} onClick={() => setRoutine({ chronotype: v })}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
          </QuizCard>
        )}

        {step.kind === 'analisis' && <Analysing name={a.name} onDone={next} />}

        {step.kind === 'resultado' && plan && <Result name={a.name} plan={plan} drops={drops} />}
      </div>

      {/* botón inferior (como en los juegos: siempre en el mismo sitio) */}
      {!fact && (
        <div className="quiz-actions">
          {step.kind === 'hola' && (
            <button className="btn primary wide" onClick={next}>
              Empezar el test
            </button>
          )}
          {step.kind === 'intro' && (
            <button className="btn primary wide" onClick={next}>
              ¡Vamos allá!
            </button>
          )}
          {step.kind === 'prioridad' && a.priority === 'proyecto' && (
            <button
              className="btn primary wide"
              onClick={() => {
                if (projectText.trim()) {
                  const q = parseQuick(projectText, todayKey());
                  set({ project: { title: q.title || projectText.trim(), minutes: q.totalMinutes ?? projectHours * 60, deadline: q.deadline } });
                }
                reward(PRIORITIES.find((x) => x.id === 'proyecto')!.fact);
              }}
            >
              {projectText.trim() ? 'Continuar' : 'Prefiero no decirlo'}
            </button>
          )}
          {step.kind === 'aficiones' && (
            <>
              <button className="btn primary wide" onClick={() => reward(a.hobbies.length ? PRIORITIES[1].fact : undefined)}>
                {a.hobbies.length ? `Continuar (${a.hobbies.length}/3)` : 'Ninguna por ahora'}
              </button>
            </>
          )}
          {step.kind === 'horario' && (
            <button className="btn primary wide" onClick={() => setFact(SCHEDULE_FACT)}>
              Ver mi perfil
            </button>
          )}
          {step.kind === 'resultado' && (
            <button className="btn primary wide" onClick={finish}>
              Empezar mi plan
            </button>
          )}
        </div>
      )}

      {fact && (
        <div className="quiz-fact" role="status">
          <div className="quiz-fact-head">
            {step.kind !== 'horario' && (
              <span className="quiz-fact-badge">
                <Icon name="drop" size={16} /> +{DROPS_PER_ANSWER} gotas
              </span>
            )}
            <strong>{step.kind === 'horario' ? '¡Listo!' : CHEERS[Math.min(CHEERS.length - 1, answered - 1)] ?? '¡Bien!'}</strong>
          </div>
          <p className="quiz-fact-k">¿Sabías que…?</p>
          <p>{fact.text}</p>
          <small>{fact.source}</small>
          <button className="btn quiz-fact-go wide" onClick={next}>
            Continuar
          </button>
        </div>
      )}
    </div>
  );
}

function QuizCard({ icon, kicker, title, quote, children }: { icon: IconName; kicker: string; title?: string; quote?: string; children: React.ReactNode }) {
  return (
    <div className="quiz-card">
      <span className="quiz-icon">
        <Icon name={icon} size={34} />
      </span>
      <p className="quiz-kicker">{kicker}</p>
      {title && <h2 className="quiz-title">{title}</h2>}
      {quote && <p className="quiz-quote">«{quote}»</p>}
      {children}
    </div>
  );
}

const ANALYSIS = ['Leyendo tus respuestas…', 'Viendo dónde se te escapa la energía…', 'Ajustando el tiempo para lo que te importa…', 'Preparando tu semana a medida…'];

function Analysing({ name, onDone }: { name: string; onDone: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= ANALYSIS.length) {
      const t = setTimeout(onDone, 500);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setN((x) => x + 1), 750);
    return () => clearTimeout(t);
  }, [n, onDone]);
  return (
    <div className="quiz-analysing">
      <div className="quiz-orb" aria-hidden="true">
        <span />
        <span />
        <Icon name="spark" size={40} />
      </div>
      <h2>Analizando tu perfil{name ? `, ${name}` : ''}</h2>
      <ul>
        {ANALYSIS.map((t, k) => (
          <li key={t} className={k < n ? 'done' : k === n ? 'current' : ''}>
            <span className="qa-dot">{k < n ? <Icon name="check" size={12} /> : null}</span>
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Result({ name, plan, drops }: { name: string; plan: ReturnType<typeof planFromQuiz>; drops: number }) {
  const { persona } = plan;
  const dims = (Object.keys(persona.scores) as Dim[]).sort((x, y) => persona.scores[y] - persona.scores[x]);
  return (
    <div className="quiz-result">
      <div className="persona-card">
        <span className="persona-icon">
          <Icon name={persona.icon} size={44} />
        </span>
        <p className="quiz-kicker">{name ? `${name}, tu perfil es` : 'Tu perfil es'}</p>
        <h1>{persona.name}</h1>
        <p>{persona.tagline}</p>
      </div>

      <section className="result-block">
        <p className="h3">Dónde cojeas</p>
        <div className="dim-bars">
          {dims.map((d, k) => (
            <div key={d} className="dim-bar" style={{ '--i': k } as CSSProperties}>
              <span>{DIM_LABEL[d]}</span>
              <span className="dim-track">
                <span className={persona.scores[d] >= 0.5 ? 'high' : ''} style={{ width: `${Math.max(6, persona.scores[d] * 100)}%` }} />
              </span>
            </div>
          ))}
        </div>
        <small className="muted">Cuanto más larga la barra, más te cuesta ahora. Ahí pondré el foco.</small>
      </section>

      <section className="result-block">
        <p className="h3">Cómo te voy a ayudar</p>
        <ul className="help-list">
          {persona.help.map((h) => (
            <li key={h.text}>
              <span className="help-ico">
                <Icon name={h.icon} size={18} />
              </span>
              {h.text}
            </li>
          ))}
        </ul>
      </section>

      {plan.adjustments.length > 0 && (
        <section className="result-block">
          <p className="h3">Lo que ya he ajustado en tu plan</p>
          <ul className="help-list adjust">
            {plan.adjustments.map((h) => (
              <li key={h.text}>
                <span className="help-ico">
                  <Icon name={h.icon} size={18} />
                </span>
                {h.text}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="result-reward">
        <Icon name="drop" size={22} />
        <span>
          Has ganado <strong>{drops} gotas</strong> para regar tu bonsái
        </span>
      </section>
      <p className="muted small center">Todo se puede cambiar cuando quieras. Ritmo semanal: {fmtDuration(plan.values.reduce((x, g) => x + (g.per === 'semana' ? g.hours * 60 : (g.hours * 60) / 4.3), 0))} para lo que te importa.</p>
    </div>
  );
}
