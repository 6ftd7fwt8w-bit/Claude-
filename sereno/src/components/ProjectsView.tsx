import type { CSSProperties } from 'react';
import type { AppState, AreaTarget, CategoryId, LifeArea, Task } from '../types';
import { Harmony } from './Harmony';
import { catById } from '../types';
import { firstPlanned } from '../lib/scheduler';
import { ASPIRATION_COLOR, BANAL_COLOR, URGENCY_COLOR, URGENCY_TEXT, colorOf, isProjectTask, urgencyOf, type Urgency } from '../lib/kinds';
import { addDays, fmtDuration, fmtRelative, fmtShort, minToHm, weekStart } from '../lib/time';
import { timesLabel } from '../lib/suggestions';
import { CatIcon, Icon } from './Icons';

const DAY_SHORT = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

/** Proyectos, retos, banalidades y rocas: cómo vas en cada cosa */
export function ProjectsView({
  state,
  today,
  onOpen,
  onEdit,
  onAdd,
  onTarget,
  onPreset,
  onReassign,
}: {
  onTarget: (area: LifeArea, t: AreaTarget | null) => void;
  onPreset: (targets: Partial<Record<LifeArea, AreaTarget>>, preset: string) => void;
  onReassign: (taskId: string, patch: { category: CategoryId; role?: Task['role'] }) => void;
  state: AppState;
  today: string;
  onOpen: (t: Task) => void;
  onEdit: (t: Task) => void;
  onAdd: (preset?: { kind: 'una' | 'repite' | 'proyecto'; role?: 'aspiracion' | 'banalidad' | 'obligacion' }) => void;
}) {
  const active = state.tasks.filter((t) => !t.archived && !t.valueBlock && !t.coach);
  const projects = active.filter(isProjectTask).map((t) => ({ t, u: urgencyOf(state, t, today) }));
  const order: Urgency[] = ['rojo', 'naranja', 'amarillo', 'verde'];
  projects.sort((a, b) => order.indexOf(a.u.level) - order.indexOf(b.u.level) || a.u.pct - b.u.pct);
  const retos = active.filter((t) => t.kind === 'habito' && t.role !== 'obligacion' && t.role !== 'banalidad' && !t.routine);
  const banal = active.filter((t) => t.role === 'banalidad');
  const rocks = active.filter((t) => t.role === 'obligacion' || (t.kind === 'habito' && t.routine));
  const ws = weekStart(today);
  const we = addDays(ws, 6);
  const weekDone = (t: Task) => state.sessions.filter((s) => s.taskId === t.id && s.status === 'done' && s.date >= ws && s.date <= we).length;
  const p = state.profile!;

  return (
    <div className="view projects-view">
      <header>
        <p className="eyebrow">Lo que te mueve</p>
        <h1>Proyectos y aficiones</h1>
      </header>

      <Harmony state={state} today={today} onTarget={onTarget} onPreset={onPreset} onReassign={onReassign} onEditTask={(t) => (t.kind === 'flexible' ? onOpen(t) : onEdit(t))} />

      <section className="section">
        <h2 className="section-title">Tus proyectos</h2>
        {projects.length > 0 && (
          <div className="traffic">
            {(['verde', 'amarillo', 'naranja', 'rojo'] as Urgency[]).map((u) => (
              <span key={u}>
                <i style={{ background: URGENCY_COLOR[u] }} />
                {u === 'verde' ? 'Hay margen' : u === 'amarillo' ? 'No te duermas' : u === 'naranja' ? 'Dale caña' : '¡Ya!'}
              </span>
            ))}
          </div>
        )}
        {projects.length === 0 && (
          <button className="empty-card" onClick={() => onAdd({ kind: 'proyecto' })}>
            <Icon name="proyectos" size={26} />
            <span>
              <strong>Ningún proyecto todavía</strong>
              <small>Escribe uno: «Crear una app 30 h antes de junio»</small>
            </span>
          </button>
        )}
        {projects.map(({ t, u }) => {
          const r = 28;
          const c = 2 * Math.PI * r;
          const next = firstPlanned(state, t.id, today);
          const color = URGENCY_COLOR[u.level];
          return (
            <button key={t.id} className={`proj urg-${u.level}`} style={{ '--c': color } as CSSProperties} onClick={() => onOpen(t)}>
              <span className="proj-ring">
                <svg width="68" height="68" viewBox="0 0 68 68" aria-hidden="true">
                  <circle cx="34" cy="34" r={r} fill="none" stroke="color-mix(in srgb, var(--c) 16%, var(--surface-2))" strokeWidth="7" />
                  <circle cx="34" cy="34" r={r} fill="none" stroke="var(--c)" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - u.pct)} transform="rotate(-90 34 34)" />
                </svg>
                <strong>{Math.round(u.pct * 100)}%</strong>
              </span>
              <span className="grow">
                <strong className="proj-title">{t.title}</strong>
                <small>
                  {fmtDuration(Math.round(u.pct * t.totalMinutes))} de {fmtDuration(t.totalMinutes)}
                  {t.deadline ? ` · hasta el ${fmtShort(t.deadline)}` : ' · sin fecha'}
                </small>
                <span className="pbar big">
                  <span style={{ width: `${Math.round(u.pct * 100)}%` }} />
                </span>
                <small className="pbar-text">
                  <b>{Math.round(u.pct * 100)} % hecho</b> · quedan {fmtDuration(Math.max(0, t.totalMinutes - Math.round(u.pct * t.totalMinutes)))}
                </small>
                <span className="proj-urg">
                  <i style={{ background: color }} />
                  {u.text}
                </span>
                {next && (
                  <small className="proj-next">
                    Próxima: {fmtRelative(next.date, today)} a las {minToHm(next.start)}
                  </small>
                )}
              </span>
            </button>
          );
        })}
        <AddBtn label="Añadir proyecto" onClick={() => onAdd({ kind: 'proyecto' })} show={projects.length > 0} />
        {projects.length > 0 && (
          <p className="explain">
            <Icon name="spark" size={16} /> El color cambia solo: si se acerca la fecha o lo aplazas mucho, se pone rojo. Si avanzas, vuelve a verde. Fácil.
          </p>
        )}
      </section>

      <section className="section">
        <h2 className="section-title">Tus retos</h2>
        {retos.length === 0 && <p className="muted small">Cosas que haces cada semana para mejorar: nadar, abdominales, inglés… Añádelas con «Añadir tarea».</p>}
        <div className="habit-grid">
          {retos.map((t) => (
            <HabitTile key={t.id} t={t} done={weekDone(t)} color={ASPIRATION_COLOR} onClick={() => onEdit(t)} />
          ))}
        </div>
        <AddBtn label="Añadir reto" onClick={() => onAdd({ kind: 'repite', role: 'aspiracion' })} />
      </section>

      <section className="section">
        <h2 className="section-title">Tus banalidades</h2>
        <p className="muted small">Lo que haces porque sí. Sin culpa, que está científicamente justificado.</p>
        <div className="habit-grid">
          {banal.map((t) => (
            <HabitTile key={t.id} t={t} done={weekDone(t)} color={BANAL_COLOR} onClick={() => onEdit(t)} />
          ))}
        </div>
        <AddBtn label="Añadir banalidad" onClick={() => onAdd({ kind: 'repite', role: 'banalidad' })} />
      </section>

      {true && (
        <section className="section">
          <h2 className="section-title">Tus rocas</h2>
          <p className="muted small">Lo que no se mueve. Ahí no te pongo nada.</p>
          <div className="rocks">
            {p.works && (
              <span className="rock-row" style={{ '--c': '#5B6676' } as CSSProperties}>
                <CatIcon cat="trabajo" size={34} color="#5B6676" />
                <span className="grow">
                  <strong>Trabajo</strong>
                  <small>
                    {[1, 2, 3, 4, 5, 6, 0].filter((d) => p.workDays.includes(d)).map((d) => DAY_SHORT[d]).join(' ')} · {minToHm(p.workStart)}–{minToHm(p.workEnd)}
                  </small>
                </span>
              </span>
            )}
            {rocks.map((t) => (
              <button key={t.id} className="rock-row" style={{ '--c': colorOf(state, t, today) } as CSSProperties} onClick={() => onEdit(t)}>
                <CatIcon cat={t.category} title={t.title} size={34} color={colorOf(state, t, today)} />
                <span className="grow">
                  <strong>{t.title}</strong>
                  <small>
                    {t.days?.length ? [1, 2, 3, 4, 5, 6, 0].filter((d) => t.days!.includes(d)).map((d) => DAY_SHORT[d]).join(' ') : timesLabel(t.timesPerWeek ?? 1)}
                    {t.fixedStart != null ? ` · ${minToHm(t.fixedStart)}–${minToHm(t.fixedStart + t.totalMinutes)}` : ''}
                  </small>
                </span>
              </button>
            ))}
          </div>
          <AddBtn label="Añadir roca" onClick={() => onAdd({ kind: 'repite', role: 'obligacion' })} />
        </section>
      )}
    </div>
  );
}

function AddBtn({ label, onClick, show = true }: { label: string; onClick: () => void; show?: boolean }) {
  if (!show) return null;
  return (
    <button className="section-add" onClick={onClick}>
      <Icon name="plus" size={18} /> {label}
    </button>
  );
}

function HabitTile({ t, done, color, onClick }: { t: Task; done: number; color: string; onClick: () => void }) {
  const target = t.timesPerMonth ? Math.max(1, Math.round(t.timesPerMonth / 4)) : t.timesPerWeek ?? 1;
  return (
    <button className="habit-tile" style={{ '--c': color } as CSSProperties} onClick={onClick}>
      <CatIcon cat={t.category} title={t.title} size={38} color={color} />
      <strong>{t.title}</strong>
      <small>
        {fmtDuration(t.totalMinutes)} · {timesLabel(t.timesPerWeek ?? 1, t.days, t.timesPerMonth)}
      </small>
      <span className="pbar" aria-label={`${Math.min(100, Math.round((done / target) * 100))} % esta semana`}>
        <span style={{ width: `${Math.min(100, (done / target) * 100)}%` }} />
      </span>
      <span className="pbar-text">
        <b>{Math.min(100, Math.round((done / target) * 100))} %</b> · {Math.min(done, target)} de {target} esta semana
      </span>
      <span className="ht-label">{catById(t.category).label}</span>
    </button>
  );
}

export { URGENCY_TEXT };
