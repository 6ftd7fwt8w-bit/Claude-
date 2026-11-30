import { useEffect, useLayoutEffect, useState } from 'react';
import { Icon, type IconName } from './Icons';

interface TourStep {
  target: string;
  icon: IconName;
  title: string;
  text: string;
}

const STEPS: TourStep[] = [
  { target: 'hero', icon: 'check', title: 'Lo que toca ahora', text: 'Lo siguiente que te toca. Cuando lo hagas, dale a «Hecho» y tu bonsái lo celebra.' },
  { target: 'anadir', icon: 'plus', title: 'Añadir tarea', text: 'Escribe lo que sea, como lo dirías: «Cena con Ana el sábado a las 9». Yo lo coloco.' },
  { target: 'tabs', icon: 'calendar', title: 'Todo lo demás', text: 'Tu semana entera, tus proyectos con su semáforo, tu bonsái y los ajustes. Aquí abajo.' },
];

/** Recorrido opcional por lo básico: 5 pasos con foco en cada zona */
export function Tour({ onClose }: { onClose: () => void }) {
  const [i, setI] = useState(-1); // -1: la pregunta inicial
  const [rect, setRect] = useState<DOMRect | null>(null);
  const step = i >= 0 ? STEPS[i] : null;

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
          <p className="muted small">3 pasos. Menos de lo que tardas en hacerte un café.</p>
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
    <div className="tour" role="dialog" aria-label={`Paso ${i + 1} de ${STEPS.length}`}>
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
            {STEPS.map((_, k) => (
              <i key={k} className={k === i ? 'on' : k < i ? 'done' : ''} />
            ))}
          </span>
          <span className="tour-num">
            {i + 1}/{STEPS.length}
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
