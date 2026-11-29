import { useState, type CSSProperties } from 'react';
import type { AppState } from '../types';
import { taskColor } from '../types';
import { STUDIES, type CoachCombo } from '../lib/coach';
import { fmtDuration, minToHm } from '../lib/time';
import { CatIcon, Icon, type IconName } from './Icons';

const TIP_ICON: Partial<Record<CoachCombo['rule'], IconName>> = { pausas: 'coffee', movil: 'phone', siesta: 'moon' };

/** «Tu coach de hoy»: combinaciones de tus tareas que te dejan la mente mejor preparada */
export function CoachCard({
  combos,
  dayLabel,
  onApply,
  onApplyAll,
}: {
  state?: AppState;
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
  const sel = list.find((c) => c.id === open);
  return (
    <section className="coach" data-tour="coach">
      <div className="coach-head">
        <span className="coach-avatar" aria-hidden="true">
          <Icon name="spark" size={20} />
        </span>
        <p className="h3 grow">Tu coach</p>
        {dayLabel && <span className="coach-day">{dayLabel}</span>}
        {pending.length > 1 && (
          <button className="btn primary small-btn" onClick={() => onApplyAll(pending)}>
            Combinar todo
          </button>
        )}
      </div>
      <div className="coach-rail">
        {list.map((c) => {
          const study = STUDIES[c.rule];
          const focusColor = c.focus ? taskColor(c.focus.task) : undefined;
          const partnerBadge = c.partner && <CatIcon cat={c.partner.category} title={c.partner.title} size={34} />;
          const focusBadge = c.focus && c.partner && <CatIcon cat={c.focus.task.category} title={c.focus.task.title} color={focusColor} size={34} />;
          return (
            <article
              key={c.id}
              className={`combo-tile ${c.done ? 'done' : ''} ${open === c.id ? 'open' : ''}`}
              style={{ '--c': focusColor ?? 'var(--accent)' } as CSSProperties}
              onClick={() => setOpen(open === c.id ? null : c.id)}
            >
              <div className="combo-top">
                {c.partner && c.focus ? (
                  <div className="combo-chain" aria-hidden="true">
                    {c.partner.when === 'despues' ? focusBadge : partnerBadge}
                    <span className="combo-plus">→</span>
                    {c.partner.when === 'despues' ? partnerBadge : focusBadge}
                  </div>
                ) : (
                  <span className="combo-tip-icon" aria-hidden="true">
                    <Icon name={TIP_ICON[c.rule] ?? 'spark'} size={20} />
                  </span>
                )}
                {study.stat && <span className="combo-stat">{study.stat}</span>}
              </div>
              <p className="combo-title">{c.headline}</p>
              <div className="combo-foot">
                {c.partner && <span className="combo-time">{minToHm(c.partner.start)} · {fmtDuration(c.partner.minutes)}</span>}
                <span className="grow" />
                {c.partner ? (
                  c.done ? (
                    <span className="combo-ok" aria-label="Combinado">
                      <Icon name="check" size={14} />
                    </span>
                  ) : (
                    <button
                      className="combo-add"
                      aria-label={`Combinar a las ${minToHm(c.partner.start)}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onApply(c);
                      }}
                    >
                      <Icon name="plus" size={16} />
                    </button>
                  )
                ) : (
                  <button
                    className="combo-add soft"
                    aria-label="Entendido"
                    onClick={(e) => {
                      e.stopPropagation();
                      setHidden((h) => [...h, c.id]);
                    }}
                  >
                    <Icon name="check" size={14} />
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {sel && (
        <div className="combo-study">
          <p className="combo-why">{sel.why}</p>
          <p>
            <Icon name="book" size={14} /> {STUDIES[sel.rule].finding}
          </p>
          <small>{STUDIES[sel.rule].source} · orientativo, no es consejo médico</small>
        </div>
      )}
    </section>
  );
}
