import { useState, type CSSProperties } from 'react';
import type { AppState, Session } from '../types';
import { catById, taskColor } from '../types';
import { stepsPlan } from '../lib/scheduler';
import { fmtDuration, fmtLong, minToHm } from '../lib/time';
import { sessionLabel } from './TodayView';
import { DurationSelect, Sheet } from './ui';
import { CatIcon, Icon } from './Icons';

/** Al tocar un bloque de la agenda: todo lo que se puede hacer con él. */
export function SessionSheet({
  state,
  session,
  today,
  onClose,
  onComplete,
  onUndo,
  onMove,
  onPart,
  onEdit,
  onDuration,
  onNote,
  onToggleStep,
  onDelete,
}: {
  state: AppState;
  session: Session;
  today: string;
  onClose: () => void;
  onComplete: (s: Session) => void;
  onUndo: (s: Session) => void;
  onMove: (s: Session) => void;
  onPart: (s: Session) => void;
  onEdit: () => void;
  onDuration: (s: Session, minutes: number) => void;
  onNote: (s: Session, note: string) => void;
  onToggleStep: (taskId: string, stepId: string) => void;
  onDelete: () => void;
}) {
  const task = state.tasks.find((t) => t.id === session.taskId);
  const c = catById(task?.category ?? 'bienestar');
  const done = session.status === 'done';
  const [editing, setEditing] = useState(false);
  const [minutes, setMinutes] = useState(session.duration);
  const [note, setNote] = useState(session.note ?? '');
  // los pasos de esta sesión se quedan en la lista aunque los marques (tachados)
  const [stepIds] = useState(() => (task ? (stepsPlan(state, task.id, today).get(session.id) ?? []).map((x) => x.id) : []));
  const todaysSteps = (task?.steps ?? []).filter((x) => stepIds.includes(x.id));
  const act = (fn: () => void) => () => {
    onClose();
    fn();
  };
  const save = () => {
    if (note !== (session.note ?? '')) onNote(session, note);
    if (minutes !== session.duration) onDuration(session, minutes);
    setEditing(false);
  };
  return (
    <Sheet title={c.label} onClose={onClose}>
      <div className="ss-head" style={{ '--cat': taskColor(task) } as CSSProperties}>
        <CatIcon cat={task?.category ?? 'bienestar'} title={task?.title} color={taskColor(task)} size={46} />
        <div>
          <p className="h3">{task?.title}</p>
          <p className="muted small">
            <span className="cap">{fmtLong(session.date)}</span> · {minToHm(session.start)}–{minToHm(session.start + session.duration)}
          </p>
          <p className="muted small">{sessionLabel(state, session)}</p>
        </div>
        {task && (
          <button className={`ss-edit ${editing ? 'on' : ''}`} onClick={() => (editing ? save() : setEditing(true))}>
            {editing ? (
              <>
                <Icon name="check" size={16} /> Guardar
              </>
            ) : (
              <>
                <Icon name="note" size={16} /> Editar
              </>
            )}
          </button>
        )}
      </div>

      {done ? (
        <div className="ss-done-badge">
          <Icon name="check" size={18} /> Hecha · {fmtDuration(session.duration)}
          <button className="link" onClick={act(() => onUndo(session))}>
            Deshacer
          </button>
        </div>
      ) : (
        session.date <= today &&
        !editing && (
          <div className="ss-big">
            <button className="ss-big-done" onClick={act(() => onComplete(session))}>
              <Icon name="check" size={26} />
              <span>Hecho</span>
            </button>
            <button className="ss-big-part" onClick={act(() => onPart(session))}>
              <span className="ss-half" aria-hidden="true" />
              <span>Hice una parte</span>
            </button>
          </div>
        )
      )}

      {editing ? (
        <div className="ss-editing">
          <div className="ss-row">
            <span className="ss-label">Duración</span>
            <DurationSelect value={minutes} onChange={setMinutes} label="Duración" />
          </div>
          {minutes !== session.duration && task?.kind === 'flexible' && (
            <p className="muted small">{minutes < session.duration ? 'Lo que falte lo recolocaré otro día.' : 'Restaré ese tiempo de las próximas sesiones.'}</p>
          )}
          <label className="field">
            <span>Nota para este día</span>
            <textarea className="note" rows={2} value={note} placeholder="Algo que recordar…" onChange={(e) => setNote(e.target.value)} />
          </label>
          <button className="btn primary wide" onClick={save}>
            Guardar
          </button>
          <button className="link ss-more" onClick={act(onEdit)}>
            Cambiar días, repetición y más ›
          </button>
        </div>
      ) : (
        <div className="ss-info">
          <span>
            <Icon name="clock" size={16} /> {fmtDuration(session.duration)}
          </span>
          {session.note && (
            <span className="ss-note">
              <Icon name="note" size={16} /> {session.note}
            </span>
          )}
        </div>
      )}

      {todaysSteps.length > 0 && !editing && (
        <div className="ss-steps">
          <p className="ss-label">Para esta sesión</p>
          {todaysSteps.map((st) => (
            <label key={st.id} className={`step-row ${st.done ? 'done' : ''}`}>
              <input type="checkbox" checked={!!st.done} onChange={() => task && onToggleStep(task.id, st.id)} />
              <span>{st.title}</span>
              {st.minutes ? <small className="muted">{fmtDuration(st.minutes)}</small> : null}
            </label>
          ))}
        </div>
      )}

      {!editing && (
        <div className="ss-actions">
          {!done && (
            <button className="ss-move-big" onClick={act(() => onMove(session))}>
              <Icon name="calendar" size={20} /> Muévelo a otro momento
            </button>
          )}
          {task && (
            <button className="btn ghost danger" onClick={act(onDelete)}>
              Eliminar {task.kind === 'evento' ? 'este evento' : task.kind === 'habito' ? 'esta tarea (todas las veces)' : 'esta tarea'}
            </button>
          )}
        </div>
      )}
    </Sheet>
  );
}
