import { useState, type CSSProperties } from 'react';
import type { AppState } from '../types';
import { taskColor } from '../types';
import { STUDIES, type CoachCombo } from '../lib/coach';
import { fmtDuration, minToHm } from '../lib/time';
import { CatIcon, Icon, type IconName } from './Icons';

const TIP_ICON: Partial<Record<CoachCombo['rule'], IconName>> = { pausas: 'coffee', movil: 'phone', siesta: 'moon' };

/** «Tu coach de hoy»: combinaciones de tus tareas que te dejan la mente mejor preparada */
export function CoachCard({
  state,
  combos,
  dayLabel,
  onApply,
  onApplyAll,
}: {
  state: AppState;
  combos: CoachCombo[];
  /** si las combinaciones son de otro día («mañana», «el miércoles») */
  dayLabel?: string;
  onApply: (c: CoachCombo) => void;
  onApplyAll: (cs: CoachCombo[]) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const list = combos.filter((c) => !hidden.includes(c.id));
  if (!list.length) return null;
  const pending = list.filter((c) => c.partner && !c.done);
  return (
    <section className="coach">
      <div className="coach-head">
        <span className="coach-avatar" aria-hidden="true">
          <Icon name="spark" size={20} />
        </span>
        <div className="grow">
          <p className="h3">Tu coach {dayLabel ? `para ${dayLabel}` : 'de hoy'}</p>
          <p className="muted small">
            {dayLabel ? 'Hoy no tienes bloques de foco. Te dejo preparado lo siguiente:' : state.profile?.autoCoach === false ? 'Combino tus cosas para que llegues con la mente a punto.' : 'Lo combino yo solo. Si algo no te encaja, muévelo y lo respeto.'}
          </p>
        </div>
      </div>
      {pending.length > 1 && (
        <button className="btn primary wide coach-all" onClick={() => onApplyAll(pending)}>
          <Icon name="spark" size={16} /> Combinar todo ({pending.length})
        </button>
      )}
      <div className="coach-list">
        {list.map((c) => {
          const study = STUDIES[c.rule];
          const focusColor = c.focus ? taskColor(c.focus.task) : undefined;
          const partnerBadge = c.partner && (
            <span className="combo-node">
              <CatIcon cat={c.partner.category} title={c.partner.title} size={38} />
              <small>{fmtDuration(c.partner.minutes)}</small>
            </span>
          );
          const focusBadge = c.focus && c.partner && (
            <span className="combo-node">
              <CatIcon cat={c.focus.task.category} title={c.focus.task.title} color={focusColor} size={38} />
              <small>{fmtDuration(c.focus.session.duration)}</small>
            </span>
          );
          return (
            <article key={c.id} className={`combo ${c.done ? 'done' : ''}`} style={{ '--c': focusColor ?? 'var(--accent)' } as CSSProperties}>
              <div className="combo-top">
                {c.partner && c.focus ? (
                  <div className="combo-chain" aria-hidden="true">
                    {c.partner.when === 'despues' ? focusBadge : partnerBadge}
                    <span className="combo-arrow">
                      <i />
                    </span>
                    {c.partner.when === 'despues' ? partnerBadge : focusBadge}
                  </div>
                ) : (
                  <span className="combo-tip-icon" aria-hidden="true">
                    <Icon name={TIP_ICON[c.rule] ?? 'spark'} size={22} />
                  </span>
                )}
                {study.stat && <span className="combo-stat">{study.stat}</span>}
              </div>
              <p className="combo-title">{c.headline}</p>
              <p className="combo-why">{c.why}</p>
              {open === c.id && (
                <div className="combo-study">
                  <p>
                    <Icon name="book" size={14} /> {study.finding}
                  </p>
                  <small>{study.source}</small>
                </div>
              )}
              <div className="combo-actions">
                <button className="link" onClick={() => setOpen(open === c.id ? null : c.id)}>
                  {open === c.id ? 'Ocultar estudio' : '¿En qué se basa?'}
                </button>
                <span className="grow" />
                {c.partner ? (
                  c.done ? (
                    <span className="combo-done">
                      <Icon name="check" size={14} /> Combinado
                    </span>
                  ) : (
                    <button className="btn soft small-btn" onClick={() => onApply(c)}>
                      {c.partner.session ? 'Combinar' : 'Añadir'} a las {minToHm(c.partner.start)}
                    </button>
                  )
                ) : (
                  <button className="btn soft small-btn" onClick={() => setHidden((h) => [...h, c.id])}>
                    Entendido
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {state.profile && <p className="coach-foot muted small">Basado en estudios publicados. Orientativo, no es consejo médico.</p>}
    </section>
  );
}
