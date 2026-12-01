import { useState } from 'react';
import type { AppState, Session } from '../types';
import { freeWindows, sessionsOn } from '../lib/scheduler';
import { addDays, fmtRelative, minToHm } from '../lib/time';
import { Sheet, TimeSelect } from './ui';
import { Icon } from './Icons';

/** Mover una sesión a mano: elige día y hora (con los huecos libres de ese día como sugerencia). */
export function MoveSheet({
  state,
  session,
  today,
  onMove,
  onAuto,
  onSkip,
  onClose,
}: {
  state: AppState;
  session: Session;
  today: string;
  onMove: (date: string, start: number) => void;
  onAuto: () => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  const [manual, setManual] = useState(false);
  const [date, setDate] = useState(session.date < today ? today : session.date);
  const [start, setStart] = useState(session.start);
  const task = state.tasks.find((t) => t.id === session.taskId);
  const others = state.sessions.filter((x) => x.id !== session.id);
  const windows = state.profile
    ? freeWindows(state.profile, date, others).filter((w) => w.end - w.start >= session.duration)
    : [];
  const quick = [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(today, n));
  return (
    <Sheet title={`Mover «${task?.title ?? ''}»`} onClose={onClose}>
      {!manual ? (
        <div className="move-options">
          <button className="move-opt main" onClick={onAuto}>
            <Icon name="wand" size={22} />
            <span className="grow">
              <strong>Muévelo tú</strong>
              <small>Lo coloco donde mejor cuadre: hoy más tarde o los próximos días</small>
            </span>
          </button>
          <button className="move-opt" onClick={() => setManual(true)}>
            <Icon name="calendar" size={22} />
            <span className="grow">
              <strong>Elijo yo el día y la hora</strong>
              <small>Te enseño los huecos libres de cada día</small>
            </span>
          </button>
          {session.date <= today && (
            <button className="move-opt skip" onClick={onSkip}>
              <Icon name="trash" size={22} />
              <span className="grow">
                <strong>Descartar hoy</strong>
                <small>No lo he hecho y no quiero moverlo. {task?.kind === 'habito' ? 'Vuelve en su próximo día.' : task?.kind === 'flexible' ? 'Lo que falte, en las próximas sesiones.' : ''}</small>
              </span>
            </button>
          )}
        </div>
      ) : (
        <>
      <button className="link back-link" onClick={() => setManual(false)}>
        ‹ Otras opciones
      </button>
      <div className="chips">
        {quick.map((d) => (
          <button key={d} className={`chip ${d === date ? 'on' : ''}`} onClick={() => setDate(d)}>
            {fmtRelative(d, today).replace(/^el /, '')}
            <small className="muted"> · {sessionsOn(others, d).length}</small>
          </button>
        ))}
      </div>
      <div className="row2">
        <label className="field">
          <span>Día</span>
          <input type="date" value={date} min={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>
        <label className="field">
          <span>Hora</span>
          <TimeSelect value={start} onChange={setStart} label="Hora" />
        </label>
      </div>
      <div className="field">
        <span>Huecos libres ese día</span>
        {windows.length === 0 && <p className="muted small">Ese día no queda un hueco tan largo, pero puedes ponerlo igualmente.</p>}
        <div className="chips">
          {windows.map((w) => (
            <button key={w.start} className={`chip ${start >= w.start && start < w.end ? 'on' : ''}`} onClick={() => setStart(Math.ceil(w.start / 15) * 15)}>
              {minToHm(w.start)}–{minToHm(w.end)}
            </button>
          ))}
        </div>
      </div>
      <button className="btn primary wide" onClick={() => onMove(date, start)}>
        Mover aquí •
      </button>
      <p className="muted small center">Lo que muevas a mano queda fijado: no lo recolocaré yo.</p>
        </>
      )}
    </Sheet>
  );
}
