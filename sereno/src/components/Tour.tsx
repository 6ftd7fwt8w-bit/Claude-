import { useEffect, useLayoutEffect, useState } from 'react';
import { Icon, type IconName } from './Icons';

interface TourStep {
  target: string;
  icon: IconName;
  title: string;
  text: string;
}

const STEPS: TourStep[] = [
  { target: 'hero', icon: 'clock', title: 'Tu día de un vistazo', text: 'Lo que llevas hecho, tu tiempo libre y cómo está tu mente.' },
  { target: 'anadir', icon: 'wand', title: 'Cuéntame lo que sea', text: 'Una cita, una tarea o un proyecto, como lo dirías. Yo lo coloco.' },
  { target: 'coach', icon: 'spark', title: 'Tu coach', text: 'Combina tus tareas para que rindas más: moverte antes de concentrarte, respirar… Lo hace solo.' },
  { target: 'dia', icon: 'calendar', title: 'Tu día en una línea', text: 'Toca un hueco libre para llenarlo o una tarea para moverla.' },
  { target: 'tabs', icon: 'star', title: 'Todo lo demás', text: 'Objetivos, valores y tu bonsái, que crece con cada cosa que haces.' },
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
          <p className="h3">¿Te enseño la app en 5 pasos?</p>
          <p className="muted small">Menos de un minuto. Puedes saltarlo cuando quieras.</p>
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
