import { useState } from 'react';
import { DEFAULT_PROFILE, type Chronotype, type Profile } from '../types';
import { todayKey } from '../lib/time';
import { CatIcon, Icon, type IconName } from './Icons';
import { TimeInput } from './ui';

/** Primera vez: qué es Sereno, tu nombre y tu día en tres datos. Nada más. */
export function Welcome({ onDone }: { onDone: (p: Profile) => void }) {
  const [step, setStep] = useState<'hola' | 'dia'>('hola');
  const [p, setP] = useState<Profile>({ ...DEFAULT_PROFILE });
  const set = (patch: Partial<Profile>) => setP((x) => ({ ...x, ...patch }));

  return (
    <div className="quiz">
      <div className="quiz-body" key={step}>
        {step === 'hola' ? (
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
            <div className="hello-points column">
              {(
                [
                  ['calendar', 'Organizo tu semana en tu tiempo libre real'],
                  ['spark', 'Combino tus tareas para que rindas más'],
                  ['balance', 'Cuido que no falte tiempo para ti y los tuyos'],
                ] as [IconName, string][]
              ).map(([icon, t]) => (
                <span key={t}>
                  <Icon name={icon} size={20} />
                  {t}
                </span>
              ))}
            </div>
            <input
              className="quiz-input center-input"
              value={p.name}
              placeholder="¿Cómo te llamas?"
              onChange={(e) => set({ name: e.target.value })}
              onKeyDown={(e) => e.key === 'Enter' && setStep('dia')}
            />
          </div>
        ) : (
          <div className="quiz-card">
            <span className="quiz-icon">
              <Icon name="clock" size={34} />
            </span>
            <p className="quiz-kicker">Para saber dónde caben tus cosas</p>
            <h2 className="quiz-title">{p.name ? `${p.name}, ¿cómo` : '¿Cómo'} es tu día?</h2>
            <div className="row2">
              <TimeInput label="Me levanto" value={p.wake} onChange={(wake) => set({ wake })} />
              <TimeInput label="Me acuesto" value={p.bed} onChange={(bed) => set({ bed })} />
            </div>
            <div className="field">
              <span>¿Trabajas o estudias con horario?</span>
              <div className="chips">
                <button className={`chip ${p.works ? 'on' : ''}`} onClick={() => set({ works: true })}>
                  Sí
                </button>
                <button className={`chip ${!p.works ? 'on' : ''}`} onClick={() => set({ works: false })}>
                  No
                </button>
              </div>
            </div>
            {p.works && (
              <div className="row2">
                <TimeInput label="Empiezo" value={p.workStart} onChange={(workStart) => set({ workStart })} />
                <TimeInput label="Termino" value={p.workEnd} onChange={(workEnd) => set({ workEnd })} />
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
                  <button key={v} className={`chip ${p.chronotype === v ? 'on' : ''}`} onClick={() => set({ chronotype: v })}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <p className="muted small">Comidas, desplazamientos y lo demás lo ajustas cuando quieras en ⚙.</p>
          </div>
        )}
      </div>
      <div className="quiz-actions">
        {step === 'hola' ? (
          <button className="btn primary wide" onClick={() => setStep('dia')}>
            Empezar
          </button>
        ) : (
          <>
            <button className="btn primary wide" onClick={() => onDone({ ...p, createdAt: todayKey() })}>
              Listo, ver mi día
            </button>
            <button className="btn ghost wide" onClick={() => setStep('hola')}>
              Atrás
            </button>
          </>
        )}
      </div>
    </div>
  );
}
