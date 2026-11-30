import { useEffect, useLayoutEffect, useState } from 'react';
import { Icon, type IconName } from './Icons';

interface TourStep {
  target: string;
  icon: IconName;
  title: string;
  text: string;
}

const STEPS: TourStep[] = [
  { target: 'anadir', icon: 'plus', title: 'Añadir tarea', text: 'Escribe lo que sea, como lo dirías: «Médico el jueves a las 10». Yo te digo si es una vez, si se repite o si es un proyecto.' },
  { target: 'tabs', icon: 'calendar', title: 'Todo lo demás', text: 'Tu semana entera, tus proyectos con su barra de progreso, tu bonsái y los ajustes. Aquí abajo.' },
];

type Practice = 'hecho' | 'tarde' | 'parte';
const PRACTICE: { id: Practice; title: string; text: string; done: string }[] = [
  { id: 'hecho', title: 'Esta es tu tarea', text: 'Cuando la hagas, márcala: pulsa «Hecho».', done: '¡Eso es! Tu bonsái acaba de ganar gotas.' },
  { id: 'tarde', title: '¿Hoy no puedes?', text: 'Pulsa «Más tarde» y la recoloco yo. Sin culpa.', done: 'Movida a mañana a las 18:00. Así de fácil.' },
  { id: 'parte', title: '¿Hiciste solo un poco?', text: 'Pulsa «Hice una parte» y dime cuánto. Todo suma.', done: '¡+15 min! Lo que falta lo coloco en la próxima.' },
];

/** Tarea de práctica: la persona la marca de verdad antes de seguir */
function PracticeCard({ kind, onDone }: { kind: Practice; onDone: () => void }) {
  const [state, setState] = useState<'idle' | 'asking' | 'ok'>('idle');
  const ok = state === 'ok';
  const finish = () => {
    setState('ok');
    onDone();
  };
  return (
    <div className={`practice ${ok ? `ok ${kind}` : ''}`}>
      <div className="practice-task">
        <span className="practice-ico">
          <Icon name="run" size={22} />
        </span>
        <span className="grow">
          <strong>Salir a correr</strong>
          <small>{ok && kind === 'tarde' ? 'Mañana · 18:00–18:30' : 'Hoy · 18:00–18:30'}</small>
        </span>
        {ok && kind !== 'tarde' && (
          <span className="practice-check">
            <Icon name="check" size={16} />
          </span>
        )}
      </div>
      {!ok && state === 'idle' && (
        <div className="practice-actions">
          <button className={`p-done ${kind === 'hecho' ? 'hint' : ''}`} onClick={() => kind === 'hecho' && finish()}>
            <Icon name="check" size={18} /> Hecho
          </button>
          {kind === 'parte' ? (
            <button className="p-later hint" onClick={() => setState('asking')}>
              Hice una parte
            </button>
          ) : (
            <button className={`p-later ${kind === 'tarde' ? 'hint' : ''}`} onClick={() => kind === 'tarde' && finish()}>
              Más tarde
            </button>
          )}
        </div>
      )}
      {state === 'asking' && (
        <div className="practice-actions">
          {[10, 15, 20].map((m) => (
            <button key={m} className={`p-min ${m === 15 ? 'hint' : ''}`} onClick={finish}>
              {m} min
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Recorrido opcional por lo básico: 5 pasos con foco en cada zona */
export function Tour({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(-1); // -1: la pregunta inicial
  const [p, setP] = useState(0); // práctica: 0..PRACTICE.length (al acabar, los pasos con foco)
  const [practiced, setPracticed] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = i >= 0 && p >= PRACTICE.length ? STEPS[i] : null;
  const total = PRACTICE.length + STEPS.length;

  useLayoutEffect(() => {
    if (!step) return;
    const el = document.querySelector(`[data-tour="${step.target}"]`);
    if (!el) {
      setRect(null);
      return;
    }
    const tall = el.getBoundingClientRect().height > window.innerHeight * 0.5;
    if (step.target !== 'tabs') el.scrollIntoView({ block: tall ? 'start' : 'center', behavior: 'smooth' });
    const update = () => setRect(el.getBoundingClientRect());
    const t = setTimeout(update, 420);
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      clearTimeout(t);
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [step]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  if (i < 0)
    return (
      <div className="tour" role="dialog" aria-label="Recorrido por la app">
        <div className="tour-shade" />
        <div className="tour-card center">
          <span className="tour-ico big">
            <Icon name="spark" size={30} />
          </span>
          <p className="h3">¿Te hago un tour exprés?</p>
          <p className="muted small">5 pasos y practicas con una tarea de mentira. Menos de lo que tardas en hacerte un café.</p>
          <div className="tour-actions">
            <button className="btn ghost" onClick={onClose}>
              Ahora no
            </button>
            <button className="btn primary" onClick={() => setI(0)}>
              Sí, enséñame
            </button>
          </div>
        </div>
      </div>
    );

  if (p < PRACTICE.length) {
    const pr = PRACTICE[p];
    return (
      <div className="tour" role="dialog" aria-label={`Paso ${p + 1} de ${total}`}>
        <div className="tour-shade" />
        <div className="tour-card center practice-card" key={`p${p}`}>
          <div className="tour-top">
            <span className="tour-ico">
              <Icon name="spark" size={20} />
            </span>
            <span className="tour-dots">
              {Array.from({ length: total }, (_, k) => (
                <i key={k} className={k === p ? 'on' : k < p ? 'done' : ''} />
              ))}
            </span>
            <span className="tour-num">
              {p + 1}/{total}
            </span>
          </div>
          <p className="h3">{pr.title}</p>
          <p className="muted small">{practiced ? pr.done : pr.text}</p>
          <PracticeCard key={pr.id} kind={pr.id} onDone={() => setPracticed(true)} />
          <div className="tour-actions">
            <button className="btn ghost" onClick={onClose}>
              Saltar
            </button>
            <button
              className="btn primary"
              disabled={!practiced}
              onClick={() => {
                setPracticed(false);
                setP(p + 1);
              }}
            >
              Siguiente
            </button>
          </div>
        </div>
      </div>
    );
  }

  const pad = 8;
  const vh = window.innerHeight;
  // la zona visible del elemento (si es más alto que la pantalla, solo lo que se ve)
  const spot = rect
    ? { top: Math.max(rect.top, 12), bottom: Math.min(rect.bottom, vh - 12), left: rect.left, width: rect.width }
    : null;
  const CARD = 200;
  const cardStyle = !spot
    ? { top: vh / 2 - 90 }
    : spot.bottom + CARD + pad < vh
      ? { top: spot.bottom + pad + 10 }
      : spot.top - CARD - pad > 0
        ? { bottom: vh - spot.top + pad + 10 }
        : { bottom: 100 };

  return (
    <div className="tour" role="dialog" aria-label={`Paso ${PRACTICE.length + i + 1} de ${total}`}>
      {spot ? (
        <div
          className="tour-spot"
          style={{ top: spot.top - pad, left: spot.left - pad, width: spot.width + pad * 2, height: Math.max(0, spot.bottom - spot.top) + pad * 2 }}
        />
      ) : (
        <div className="tour-shade" />
      )}
      <div className="tour-card" style={cardStyle} key={i}>
        <div className="tour-top">
          <span className="tour-ico">
            <Icon name={step!.icon} size={20} />
          </span>
          <span className="tour-dots">
            {Array.from({ length: total }, (_, k) => (
              <i key={k} className={k === PRACTICE.length + i ? 'on' : k < PRACTICE.length + i ? 'done' : ''} />
            ))}
          </span>
          <span className="tour-num">
            {PRACTICE.length + i + 1}/{total}
          </span>
        </div>
        <p className="h3">{step!.title}</p>
        <p className="muted small">{step!.text}</p>
        <div className="tour-actions">
          <button className="btn ghost" onClick={onClose}>
            Saltar
          </button>
          <button className="btn primary" onClick={() => (i < STEPS.length - 1 ? setI(i + 1) : onClose())}>
            {i < STEPS.length - 1 ? 'Siguiente' : '¡A por ello!'}
          </button>
        </div>
      </div>
    </div>
  );
}
