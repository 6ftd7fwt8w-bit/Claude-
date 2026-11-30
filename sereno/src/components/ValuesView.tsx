import { useState, type CSSProperties } from 'react';
import type { AppState, ValueGoal } from '../types';
import { valueProgress, valuesMessage } from '../lib/values';
import { fmtDuration } from '../lib/time';
import { ValuesEditor } from './ValuesEditor';
import { Sheet } from './ui';
import { CatIcon, Icon } from './Icons';

/** Cómo vas con lo que es importante para ti */
export function ValuesView({
  state,
  today,
  onSave,
  onQuiz,
}: {
  onQuiz: () => void;
  state: AppState;
  today: string;
  onSave: (values: ValueGoal[], vision?: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ValueGoal[]>(state.values ?? []);
  const [vision, setVision] = useState<string | undefined>(state.vision);
  const list = valueProgress(state, today);
  const msg = valuesMessage(list);

  return (
    <div className="view">
      <header>
        <p className="eyebrow">Lo que es importante para ti</p>
        <h1>Tus valores</h1>
      </header>

      {state.persona ? (
        <button className="persona-mini" onClick={onQuiz}>
          <span className="persona-mini-icon">
            <Icon name="spark" size={20} />
          </span>
          <span className="grow">
            <span className="muted small">Tu perfil</span>
            <span className="h3">{state.persona.name}</span>
          </span>
          <span className="muted small">Repetir</span>
        </button>
      ) : (
        <button className="quiz-invite" onClick={onQuiz}>
          <span className="qi-icon">
            <Icon name="spark" size={24} />
          </span>
          <span className="grow">
            <strong>Descubre tu perfil</strong>
            <small>Ajusto tus valores a lo que de verdad necesitas</small>
          </span>
          <span className="qi-go">›</span>
        </button>
      )}

      <section className={`values-msg-mini tone-${msg.tone}`}>
        <Icon name={msg.tone === 'poco' ? 'leaf' : 'star'} size={18} /> {msg.title}
      </section>

      {list.length === 0 && (
        <button className="btn primary wide" onClick={() => setEditing(true)}>
          Definir mis valores
        </button>
      )}

      <div className="value-rings">
        {list.map((p, k) => {
          const r = 34;
          const c = 2 * Math.PI * r;
          const frac = (m: number) => Math.min(1, m / Math.max(1, p.target));
          return (
            <div key={p.goal.area} className={`value-ring status-${p.status}`} style={{ '--cat': p.color, '--i': k } as CSSProperties}>
              <span className="vr-ring">
                <svg width="84" height="84" viewBox="0 0 84 84" aria-hidden="true">
                  <circle cx="42" cy="42" r={r} fill="none" stroke="color-mix(in srgb, var(--cat) 14%, var(--surface-2))" strokeWidth="8" />
                  <circle cx="42" cy="42" r={r} fill="none" stroke="color-mix(in srgb, var(--cat) 35%, transparent)" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac(p.planned))} transform="rotate(-90 42 42)" />
                  <circle cx="42" cy="42" r={r} fill="none" stroke="var(--cat)" strokeWidth="8" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac(p.done))} transform="rotate(-90 42 42)" className="vr-done" />
                </svg>
                <CatIcon cat={p.goal.area} size={36} />
              </span>
              <strong>{p.info.label}</strong>
              <small>
                {fmtDuration(p.done)} / {fmtDuration(p.target)}
              </small>
              <span className="vr-status" title={p.status === 'genial' ? '¡Vas genial!' : p.status === 'bien' ? 'Vas bien' : 'Dale un poco más de cariño'} />
            </div>
          );
        })}
      </div>

      {list.length > 0 && (
        <div className="quick-row single">
          <button
            className="btn soft"
            onClick={() => {
              setDraft(state.values ?? []);
              setVision(state.vision);
              setEditing(true);
            }}
          >
            Ajustar mis valores
          </button>
        </div>
      )}

      {editing && (
        <Sheet title="Tus valores" onClose={() => setEditing(false)}>
          <ValuesEditor
            vision={vision}
            goals={draft}
            onChange={(g, v) => {
              setDraft(g);
              setVision(v);
            }}
          />
          <button
            className="btn primary wide"
            onClick={() => {
              setEditing(false);
              onSave(draft, vision);
            }}
          >
            Guardar y organizar mi tiempo
          </button>
        </Sheet>
      )}
    </div>
  );
}
