import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { catById } from '../types';
import { detectCategory } from '../lib/parse';
import { DIM_LABEL, DROPS_PER_ANSWER, QUESTIONS, planFromQuiz, type Dim, type Insight, type Persona, type QuizAnswers } from '../lib/quiz';
import { areaInfo } from '../lib/values';
import { Bonsai } from './Bonsai';
import { CatIcon, Icon, type IconName } from './Icons';

type Step = 'hola' | 'pregunta' | 'tuyo' | 'analisis' | 'resultado' | 'bonsai';

export interface QuizResult {
  persona: Persona;
  drops: number;
}

const ANALYSIS = ['Leyendo tus respuestas…', 'Detectando dónde se te escapa la energía…', 'Calculando tus valores…', 'Preparando tu semana a medida…'];

export function ProfileQuiz({
  name,
  onDone,
  onClose,
}: {
  name: string;
  onDone: (plan: ReturnType<typeof planFromQuiz>, drops: number) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState<Step>('hola');
  const [q, setQ] = useState(0);
  const [insight, setInsight] = useState<Insight | null>(null);
  const [drops, setDrops] = useState(0);
  const [bump, setBump] = useState(0);
  const [a, setA] = useState<QuizAnswers>({
    name,
    picks: {},
    hobbies: [],
    pending: [],
  });
  const set = (patch: Partial<QuizAnswers>) => setA((x) => ({ ...x, ...patch }));
  const top = () => window.scrollTo({ top: 0 });

  // progreso del análisis: 6 preguntas + «lo tuyo»
  const total = QUESTIONS.length + 1;
  const done = step === 'pregunta' ? q + (insight ? 1 : 0) : step === 'tuyo' ? QUESTIONS.length : total;
  const pct = Math.round((done / total) * 100);

  const answer = (k: number) => {
    const question = QUESTIONS[q];
    set({ picks: { ...a.picks, [question.id]: k } });
    setDrops((d) => d + DROPS_PER_ANSWER);
    setBump((b) => b + 1);
    setInsight(question.options[k].insight);
  };
  const next = () => {
    setInsight(null);
    if (q < QUESTIONS.length - 1) setQ(q + 1);
    else setStep('tuyo');
    top();
  };
  const back = () => {
    setInsight(null);
    if (step === 'tuyo') return setStep('pregunta');
    if (q > 0) setQ(q - 1);
    else setStep('hola');
  };

  const plan = step === 'resultado' || step === 'bonsai' ? planFromQuiz(a) : null;
  const finish = () => onDone(planFromQuiz(a), drops);

  return (
    <div className="quiz quiz-overlay" role="dialog" aria-label="Test de perfil">
      {(step === 'hola' || step === 'resultado' || step === 'bonsai') && (
        <button className="quiz-close" aria-label="Cerrar" onClick={step === 'bonsai' ? finish : onClose}>
          ✕
        </button>
      )}
      {(step === 'pregunta' || step === 'tuyo') && (
        <div className="quiz-top">
          <button className="quiz-back" aria-label="Atrás" onClick={back}>
            ‹
          </button>
          <div className="quiz-progress">
            <span className="quiz-progress-label">
              <span className="pulse-dot" /> Analizando tu perfil… <strong>{pct} %</strong>
            </span>
            <span className="quiz-bar">
              <span style={{ width: `${Math.max(4, pct)}%` }} />
            </span>
          </div>
          <span className="quiz-drops" key={bump}>
            <Icon name="drop" size={16} /> {drops}
          </span>
        </div>
      )}

      <div className="quiz-body" key={`${step}-${q}`}>
        {step === 'hola' && <Intro name={name} />}

        {step === 'pregunta' && (
          <div className="quiz-card">
            <span className="quiz-icon">
              <Icon name={QUESTIONS[q].icon} size={34} />
            </span>
            <p className="quiz-kicker">
              {QUESTIONS[q].kicker} · {q + 1} de {QUESTIONS.length}
            </p>
            <h2 className="quiz-title">{QUESTIONS[q].text}</h2>
            <div className="quiz-options">
              {QUESTIONS[q].options.map((o, k) => (
                <button key={o.label} className={`quiz-option ${a.picks[QUESTIONS[q].id] === k ? 'on' : ''}`} disabled={!!insight} onClick={() => answer(k)}>
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 'tuyo' && <YourThings a={a} set={set} />}

        {step === 'analisis' && <Analysing name={a.name} onDone={() => (setStep('resultado'), top())} />}

        {step === 'resultado' && plan && <Result name={a.name} plan={plan} />}

        {step === 'bonsai' && <BonsaiIntro drops={drops} />}
      </div>

      {!insight && (
        <div className="quiz-actions">
          {step === 'hola' && (
            <button className="btn primary wide" onClick={() => (setStep('pregunta'), top())}>
              Empezar el test
            </button>
          )}
          {step === 'tuyo' && (
            <button
              className="btn primary wide"
              onClick={() => {
                setDrops((d) => d + DROPS_PER_ANSWER * (1 + Math.min(3, a.hobbies.length + a.pending.length + (a.project ? 1 : 0))));
                setStep('analisis');
                top();
              }}
            >
              Ver mi perfil
            </button>
          )}
          {step === 'resultado' && (
            <button className="btn primary wide" onClick={() => (setStep('bonsai'), top())}>
              Conoce tu bonsái
            </button>
          )}
          {step === 'bonsai' && (
            <button className="btn primary wide" onClick={finish}>
              Ver mi plan
            </button>
          )}
        </div>
      )}

      {insight && (
        <div className={`quiz-fact ${insight.good ? 'good' : ''}`} role="status">
          <span className="burst" aria-hidden="true">
            {Array.from({ length: 10 }, (_, k) => (
              <i key={k} style={{ '--k': k } as CSSProperties} />
            ))}
          </span>
          <div className="quiz-fact-head">
            <span className="quiz-fact-badge">
              <Icon name="drop" size={16} /> +{DROPS_PER_ANSWER}
            </span>
            {insight.good && (
              <span className="quiz-fact-star">
                <Icon name="star" size={16} /> Punto fuerte
              </span>
            )}
          </div>
          <p className="quiz-fact-title">{insight.title}</p>
          <p>{insight.text}</p>
          {insight.source && <small>{insight.source}</small>}
          <button className="btn quiz-fact-go wide" onClick={next}>
            Continuar
          </button>
        </div>
      )}
    </div>
  );
}

/** Para qué es el test y qué te llevas */
function Intro({ name }: { name: string }) {
  return (
    <div className="quiz-intro">
      <span className="quiz-icon">
        <Icon name="spark" size={34} />
      </span>
      <p className="quiz-kicker">Test de perfil · 2 minutos</p>
      <h2 className="quiz-title">{name ? `${name}, ¿dónde` : '¿Dónde'} se te escapa el tiempo?</h2>
      <p className="muted">Son 6 preguntas sencillas sobre tu día a día. Con tus respuestas:</p>
      <ul className="intro-list">
        <li>
          <span className="intro-ico">
            <Icon name="person" size={22} />
          </span>
          <span>
            <strong>Descubres tu perfil</strong> y qué te frena: el móvil, el cansancio, la culpa, no terminar…
          </span>
        </li>
        <li>
          <span className="intro-ico">
            <Icon name="balance" size={22} />
          </span>
          <span>
            <strong>Ajusto tus valores</strong>: cuántas horas a la semana para tu familia, para ti, tus aficiones y tus proyectos.
          </span>
        </li>
        <li>
          <span className="intro-ico">
            <Icon name="calendar" size={22} />
          </span>
          <span>
            <strong>Adapto tu plan</strong>: lo coloco todo en tu semana para que avances sin sacrificar nada.
          </span>
        </li>
      </ul>
      <div className="intro-pills">
        <span>
          <Icon name="drop" size={14} /> Ganas gotas para tu bonsái
        </span>
      </div>
    </div>
  );
}

/** Lo tuyo con tus palabras: un proyecto, aficiones y pendientes (todo opcional) */
function YourThings({ a, set }: { a: QuizAnswers; set: (p: Partial<QuizAnswers>) => void }) {
  return (
    <div className="quiz-card">
      <p className="quiz-kicker">Último paso · todo opcional</p>
      <h2 className="quiz-title">Cuéntame lo tuyo</h2>
      <p className="muted">Escríbelo con tus palabras. Yo lo ordeno y le busco hueco.</p>

      <div className="mine">
        <span className="mine-icon" style={{ '--c': catById('proyectos').color } as CSSProperties}>
          <Icon name="proyectos" size={22} />
        </span>
        <input className="quiz-input" value={a.project ?? ''} placeholder="Un proyecto: escribir mi libro…" onChange={(e) => set({ project: e.target.value })} />
      </div>
      <TagInput icon="aficiones" color={catById('aficiones').color} placeholder="Algo que te encanta hacer…" items={a.hobbies} onChange={(hobbies) => set({ hobbies })} fallback="aficiones" />
      <TagInput icon="check" color={catById('gestiones').color} placeholder="Algo pendiente: renovar el DNI…" items={a.pending} onChange={(pending) => set({ pending })} fallback="gestiones" />

    </div>
  );
}

/** Campo donde escribes y, al pulsar Intro, se convierte en una etiqueta ya categorizada */
function TagInput({
  icon,
  color,
  placeholder,
  items,
  onChange,
  fallback,
}: {
  icon: IconName;
  color: string;
  placeholder: string;
  items: string[];
  onChange: (v: string[]) => void;
  fallback: 'aficiones' | 'gestiones';
}) {
  const [text, setText] = useState('');
  const add = () => {
    const t = text.trim();
    if (!t || items.length >= 3) return;
    onChange([...items, t]);
    setText('');
  };
  const detected = text.trim() ? detectCategory(text) ?? fallback : null;
  return (
    <div className="mine-block">
      <div className="mine">
        <span className="mine-icon" style={{ '--c': color } as CSSProperties}>
          <Icon name={icon} size={22} />
        </span>
        <input
          className="quiz-input"
          value={text}
          placeholder={items.length >= 3 ? 'Máximo 3 por ahora' : placeholder}
          disabled={items.length >= 3}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        {text.trim() && (
          <button className="mine-add" aria-label="Añadir" onClick={add}>
            <Icon name="plus" size={18} />
          </button>
        )}
      </div>
      {detected && (
        <span className="mine-detect">
          <Icon name="spark" size={12} /> Lo guardo en {catById(detected).label}
        </span>
      )}
      {items.length > 0 && (
        <div className="mine-tags">
          {items.map((t, k) => {
            const cat = detectCategory(t) ?? fallback;
            return (
              <span key={t + k} className="mine-tag" style={{ '--c': catById(cat).color } as CSSProperties}>
                <CatIcon cat={cat} title={t} size={22} />
                {t}
                <button aria-label={`Quitar ${t}`} onClick={() => onChange(items.filter((_, i) => i !== k))}>
                  ✕
                </button>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Analysing({ name, onDone }: { name: string; onDone: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => (n >= ANALYSIS.length ? onDone() : setN(n + 1)), n >= ANALYSIS.length ? 450 : 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n]);
  const pct = Math.round((Math.min(n, ANALYSIS.length) / ANALYSIS.length) * 100);
  return (
    <div className="quiz-analysing">
      <div className="quiz-orb" aria-hidden="true">
        <span />
        <span />
        <strong>{pct} %</strong>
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

function Block({ title, children, delay = 0 }: { title: string; children: ReactNode; delay?: number }) {
  return (
    <section className="result-block" style={{ animationDelay: `${delay}s` }}>
      <p className="h3">{title}</p>
      {children}
    </section>
  );
}

function Result({ name, plan }: { name: string; plan: ReturnType<typeof planFromQuiz> }) {
  const { persona } = plan;
  const dims = (Object.keys(persona.scores) as Dim[]).filter((d) => persona.scores[d] > 0).sort((x, y) => persona.scores[y] - persona.scores[x]).slice(0, 3);
  return (
    <div className="quiz-result">
      <div className="persona-card">
        <span className="persona-icon">
          <Icon name={persona.icon} size={44} />
        </span>
        <p className="quiz-kicker">{name ? `${name}, eres` : 'Eres'}</p>
        <h1>{persona.name}</h1>
        <p>{persona.tagline}</p>
        {dims.length > 0 && (
          <div className="persona-dims">
            {dims.map((d) => (
              <span key={d}>{DIM_LABEL[d]}</span>
            ))}
          </div>
        )}
      </div>

      {plan.reasons.length > 0 && (
        <Block title="¿Por qué este perfil?" delay={0.1}>
          <ul className="why-list">
            {plan.reasons.map((r) => (
              <li key={r}>
                <span className="why-mark">“</span>
                {r}.
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="Cómo te voy a ayudar" delay={0.2}>
        <ol className="help-steps">
          {persona.help.map((h, k) => (
            <li key={h.text}>
              <span className="help-num">{k + 1}</span>
              <span className="help-txt">{h.text}</span>
              <Icon name={h.icon} size={18} />
            </li>
          ))}
        </ol>
      </Block>

      <Block title="Tus valores, a tu medida" delay={0.3}>
        <div className="value-lines">
          {plan.valueLines.map((l, k) => (
            <div key={l.area} className={`value-line ${l.boosted ? 'boosted' : ''}`} style={{ '--cat': catById(l.area).color, '--i': k } as CSSProperties}>
              <CatIcon cat={l.area} size={36} />
              <div className="grow">
                <strong>{areaInfo(l.area).label}</strong>
                <small>porque {l.why}</small>
              </div>
              <span className="vl-hours">
                {l.hours} h<small>/sem</small>
              </span>
            </div>
          ))}
        </div>
      </Block>

      {plan.prepared.length > 0 && (
        <Block title="Ya está en tu plan" delay={0.4}>
          <div className="prepared">
            {plan.prepared.map((p) => (
              <span key={p.title} className="prep" style={{ '--cat': catById(p.category).color } as CSSProperties}>
                <CatIcon cat={p.category} title={p.title} size={30} />
                <span>
                  <strong>{p.title}</strong>
                  <small>{p.detail}</small>
                </span>
              </span>
            ))}
          </div>
        </Block>
      )}
    </div>
  );
}

const LEAF_CATS = ['bienestar', 'familia', 'pareja', 'social', 'proyectos', 'aficiones', 'autocuidado'] as const;

/** El bonsái: reflejo de tu calidad de vida (crece en directo) */
function BonsaiIntro({ drops }: { drops: number }) {
  const [leaves, setLeaves] = useState(0);
  useEffect(() => {
    if (leaves >= 26) return;
    const t = setTimeout(() => setLeaves((l) => l + 1), 90);
    return () => clearTimeout(t);
  }, [leaves]);
  return (
    <div className="bonsai-intro">
      <p className="quiz-kicker">Tu recompensa</p>
      <h2 className="quiz-title">Este es tu bonsái</h2>
      <div className="bonsai-intro-stage">
        <span className="rain" aria-hidden="true">
          {Array.from({ length: 8 }, (_, k) => (
            <i key={k} style={{ '--k': k } as CSSProperties}>
              <Icon name="drop" size={14} />
            </i>
          ))}
        </span>
        <Bonsai
          leaves={Array.from({ length: leaves }, (_, k) => ({ id: `l${k}`, category: LEAF_CATS[k % LEAF_CATS.length], big: k % 5 === 0 }))}
          buds={Math.max(0, 8 - Math.floor(leaves / 4))}
          flowers={Math.floor(leaves / 7)}
          size={230}
        />
      </div>
      <p className="bonsai-claim">Es el reflejo de tu calidad de vida.</p>
      <div className="bonsai-rules">
        <span>
          <i className="br-ico leaf">
            <Icon name="leaf" size={20} />
          </i>
          <em>Cada cosa que completas, <strong>una hoja</strong></em>
        </span>
        <span>
          <i className="br-ico balance">
            <Icon name="balance" size={20} />
          </i>
          <em>Cuidar todas tus áreas lo hace crecer <strong>equilibrado</strong></em>
        </span>
        <span>
          <i className="br-ico flower">
            <Icon name="autocuidado" size={20} />
          </i>
          <em>Tus objetivos cumplidos lo hacen <strong>florecer</strong></em>
        </span>
      </div>
      <div className="result-reward">
        <Icon name="drop" size={22} />
        <span>
          Tus <strong>{drops} gotas</strong> ya lo están regando
        </span>
      </div>
    </div>
  );
}
