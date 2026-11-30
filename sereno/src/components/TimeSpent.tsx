import type { CSSProperties } from 'react';
import type { AppState, Session } from '../types';
import { colorOf } from '../lib/kinds';
import { doneMinutes } from '../lib/scheduler';
import { fmtDuration, todayKey } from '../lib/time';
import { CatIcon } from './Icons';
import { Sheet } from './ui';

export type SpentMode = 'done' | 'part' | 'later' | 'move';

const STEPS = [10, 15, 20, 30, 45, 60, 90, 120, 180, 240];

/**
 * «¿Cuánto tiempo le has dedicado?» / «¿Has podido dedicarle algo?»
 * Un toque y el progreso queda apuntado.
 */
export function TimeSpentSheet({
  state,
  session,
  mode,
  onPick,
  onClose,
}: {
  state: AppState;
  session: Session;
  mode: SpentMode;
  onPick: (minutes: number) => void;
  onClose: () => void;
}) {
  const task = state.tasks.find((t) => t.id === session.taskId);
  const color = colorOf(state, task, todayKey());
  const planned = session.duration;
  const asking = mode === 'later' || mode === 'move';
  const max = asking || mode === 'part' ? planned - 5 : Math.max(planned * 2, 30);
  const options = [...new Set(STEPS.filter((m) => m <= max))].sort((a, b) => a - b);
  const project = task?.kind === 'flexible' && task.totalMinutes > 0;
  const pct = project ? Math.min(100, Math.round((doneMinutes(state, task.id) / task.totalMinutes) * 100)) : 0;

  return (
    <Sheet title={asking ? '¿Has podido dedicarle algo?' : '¿Cuánto tiempo le has dedicado?'} onClose={onClose}>
      <div className="spent-head" style={{ '--cat': color } as CSSProperties}>
        <CatIcon cat={task?.category ?? 'bienestar'} title={task?.title} color={color} size={40} />
        <span className="grow">
          <strong>{task?.title}</strong>
          <small>Tenías previsto {fmtDuration(planned)}</small>
        </span>
      </div>
      {project && (
        <div className="spent-progress">
          <span className="spent-bar">
            <span style={{ width: `${pct}%`, background: color }} />
          </span>
          <small>Llevas un {pct} %. Lo que hayas hecho suma, aunque sea poco.</small>
        </div>
      )}

      <div className="spent-options">
        {mode === 'done' && (
          <button className="spent-main" onClick={() => onPick(planned)}>
            ✓ Lo previsto · {fmtDuration(planned)}
          </button>
        )}
        {asking && (
          <button className="spent-main soft" onClick={() => onPick(0)}>
            Nada, hoy no ha podido ser
            <small>{mode === 'move' ? 'Lo muevo y listo' : 'Lo recoloco otro día, sin culpa'}</small>
          </button>
        )}
        {options.length > 0 && <p className="spent-label">{asking ? 'Sí, le dediqué…' : mode === 'part' ? 'Le dediqué…' : 'O en realidad fueron…'}</p>}
        <div className="spent-chips">
          {options.map((m) => (
            <button key={m} className={`spent-chip ${m > planned ? 'more' : ''}`} onClick={() => onPick(m)}>
              {fmtDuration(m)}
            </button>
          ))}
          {asking && (
            <button className="spent-chip all" onClick={() => onPick(planned)}>
              Todo ({fmtDuration(planned)})
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
