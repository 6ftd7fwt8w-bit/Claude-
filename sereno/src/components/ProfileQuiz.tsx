import { useEffect, useState, type CSSProperties } from 'react';
import { DEFAULT_PROFILE, type Chronotype, type Profile, type ValueGoal } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
import type { PaletteId } from '../lib/palettes';
import { AFICION_SUGGESTIONS } from '../lib/suggestions';
import { parseQuick } from '../lib/parse';
import {
  DIM_LABEL,
  DROPS_PER_ANSWER,
  QUICK_FACTS,
  STATEMENTS,
  planFromQuiz,
  type Agree,
  type Curiosity,
  type Dim,
  type FamilyNow,
  type MeTime,
  type Persona,
  type QuizAnswers,
  type WantMore,
} from '../lib/quiz';
import { fmtDuration, todayKey } from '../lib/time';
import { CatIcon, Icon, type IconName } from './Icons';
import { PalettePicker } from './PalettePicker';
import { TimeInput } from './ui';

type Step =
  | { kind: 'hola' }
  | { kind: 'nombre' }
  | { kind: 'frase'; index: number }
  | { kind: 'aficiones' }
  | { kind: 'familia' }
  | { kind: 'proyecto' }
  | { kind: 'paraTi' }
  | { kind: 'horario' }
  | { kind: 'analisis' }
  | { kind: 'resultado' };

const STEPS: Step[] = [
  { kind: 'hola' },
  { kind: 'nombre' },
  ...STATEMENTS.slice(0, 4).map((_, index): Step => ({ kind: 'frase', index })),
  { kind: 'aficiones' },
  ...STATEMENTS.slice(4).map((_, k): Step => ({ kind: 'frase', index: k + 4 })),
  { kind: 'familia' },
  { kind: 'proyecto' },
  { kind: 'paraTi' },
  { kind: 'horario' },
  { kind: 'analisis' },
  { kind: 'resultado' },
];
const QUESTIONS = STEPS.filter((s) => !['hola', 'analisis', 'resultado'].includes(s.kind)).length;

const AGREE: { v: Agree; label: string }[] = [
  { v: 2, label: 'Sí, totalmente' },
  { v: 1, label: 'A veces' },
  { v: 0, label: 'No, para nada' },
];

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
    agree: {},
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
  const step = STEPS[i];
  const asked = Math.min(QUESTIONS, Math.max(0, i - 1));

  const next = () => {
    setFact(null);
    setI((x) => Math.min(STEPS.length - 1, x + 1));
    window.scrollTo({ top: 0 });
  };
  const reward = (f?: Curiosity) => {
    setDrops((d) => d + DROPS_PER_ANSWER);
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
      {step.kind !== 'hola' && step.kind !== 'analisis' && step.kind !== 'resultado' && (
        <div className="quiz-top">
          <button className="quiz-back" aria-label="Atrás" onClick={() => (setFact(null), setI((x) => Math.max(0, x - 1)))}>
            ‹
          </button>
          <span className="quiz-bar">
            <span style={{ width: `${(asked / QUESTIONS) * 100}%` }} />
          </span>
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

        {step.kind === 'nombre' && (
          <QuizCard icon="person" kicker="Empecemos" title="¿Cómo te llamas?">
            <input
              className="quiz-input"
              autoFocus
              value={a.name}
              placeholder="Tu nombre"
              onChange={(e) => set({ name: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && reward()}
            />
          </QuizCard>
        )}

        {step.kind === 'frase' && (
          <QuizCard icon={STATEMENTS[step.index].icon} kicker="¿Te sientes identificado/a?" quote={STATEMENTS[step.index].text}>
            <div className="quiz-options">
              {AGREE.map((o) => (
                <button
                  key={o.v}
                  className={`quiz-option ${a.agree[STATEMENTS[step.index].id] === o.v ? 'on' : ''}`}
                  disabled={!!fact}
                  onClick={() => {
                    set({ agree: { ...a.agree, [STATEMENTS[step.index].id]: o.v } });
                    reward(STATEMENTS[step.index].fact);
                  }}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </QuizCard>
        )}

        {step.kind === 'aficiones' && (
          <QuizCard icon="aficiones" kicker="Para ti" title="Elige hasta 3 aficiones que te gustaría hacer y nunca encuentras tiempo">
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

        {step.kind === 'familia' && (
          <QuizCard icon="familia" kicker="Tu gente" title="¿Cuánto tiempo pasas con tu familia o tu pareja a la semana?">
            <div className="quiz-options grid2">
              {(
                [
                  ['poco', 'Menos de 2 h'],
                  ['algo', 'De 2 a 5 h'],
                  ['bastante', 'De 5 a 10 h'],
                  ['mucho', 'Más de 10 h'],
                ] as [FamilyNow, string][]
              ).map(([v, l]) => (
                <button key={v} className={`quiz-option ${a.familyNow === v ? 'on' : ''}`} onClick={() => set({ familyNow: v })}>
                  {l}
                </button>
              ))}
            </div>
            {a.familyNow && (
              <div className="quiz-follow">
                <p className="quiz-sub">¿Te gustaría que fuera más?</p>
                <div className="quiz-options">
                  {(
                    [
                      ['mucho', 'Sí, bastante más'],
                      ['poco', 'Un poco más'],
                      ['no', 'Está bien así'],
                    ] as [WantMore, string][]
                  ).map(([v, l]) => (
                    <button
                      key={v}
                      className={`quiz-option ${a.familyMore === v ? 'on' : ''}`}
                      disabled={!!fact}
                      onClick={() => {
                        set({ familyMore: v });
                        reward(QUICK_FACTS.familia);
                      }}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </QuizCard>
        )}

        {step.kind === 'proyecto' && (
          <QuizCard icon="proyectos" kicker="Tu reto" title="¿En qué proyecto te gustaría avanzar?">
            <input
              className="quiz-input"
              value={projectText}
              placeholder="Ej.: Escribir mi libro, aprender inglés…"
              onChange={(e) => setProjectText(e.target.value)}
            />
            {projectText.trim() && (
              <div className="quiz-follow">
                <p className="quiz-sub">¿Cuántas horas crees que necesita en total?</p>
                <div className="chips">
                  {[5, 10, 20, 40, 80].map((h) => (
                    <button key={h} className={`chip ${projectHours === h ? 'on' : ''}`} onClick={() => setProjectHours(h)}>
                      {h} h
                    </button>
                  ))}
                </div>
              </div>
            )}
          </QuizCard>
        )}

        {step.kind === 'paraTi' && (
          <QuizCard icon="autocuidado" kicker="Tú" title="¿Cuánto tiempo a la semana te dedicas solo a ti?">
            <div className="quiz-options grid2">
              {(
                [
                  ['nada', 'Casi nada'],
                  ['poco', '1 o 2 horas'],
                  ['algo', '3 a 5 horas'],
                  ['mucho', 'Más de 5 horas'],
                ] as [MeTime, string][]
              ).map(([v, l]) => (
                <button
                  key={v}
                  className={`quiz-option ${a.meTime === v ? 'on' : ''}`}
                  disabled={!!fact}
                  onClick={() => {
                    set({ meTime: v });
                    reward(QUICK_FACTS.paraTi);
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </QuizCard>
        )}

        {step.kind === 'horario' && (
          <QuizCard icon="clock" kicker="Último paso" title="Tu día en tres datos">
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
            <p className="muted small">Comidas, desplazamientos y el resto lo ajustas cuando quieras en ⚙.</p>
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
          {step.kind === 'nombre' && (
            <button className="btn primary wide" onClick={() => reward()}>
              {a.name.trim() ? 'Continuar' : 'Prefiero no decirlo'}
            </button>
          )}
          {step.kind === 'aficiones' && (
            <>
              <button className="btn primary wide" disabled={!a.hobbies.length} onClick={() => reward(QUICK_FACTS.aficiones)}>
                Continuar {a.hobbies.length ? `(${a.hobbies.length}/3)` : ''}
              </button>
              <button className="btn ghost wide" onClick={next}>
                Saltar
              </button>
            </>
          )}
          {step.kind === 'familia' && (
            <button className="btn ghost wide" onClick={next}>
              Saltar
            </button>
          )}
          {step.kind === 'proyecto' && (
            <>
              <button
                className="btn primary wide"
                disabled={!projectText.trim()}
                onClick={() => {
                  const q = parseQuick(projectText, todayKey());
                  set({ project: { title: q.title || projectText.trim(), minutes: q.totalMinutes ?? projectHours * 60, deadline: q.deadline } });
                  reward(QUICK_FACTS.proyecto);
                }}
              >
                Continuar
              </button>
              <button className="btn ghost wide" onClick={next}>
                Ahora no
              </button>
            </>
          )}
          {step.kind === 'paraTi' && (
            <button className="btn ghost wide" onClick={next}>
              Saltar
            </button>
          )}
          {step.kind === 'horario' && (
            <button className="btn primary wide" onClick={() => reward(QUICK_FACTS.horario)}>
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
            <span className="quiz-fact-badge">
              <Icon name="drop" size={16} /> +{DROPS_PER_ANSWER} gotas
            </span>
            <strong>¿Sabías que…?</strong>
          </div>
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
