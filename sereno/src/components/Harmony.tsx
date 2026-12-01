import { useState, type CSSProperties } from 'react';
import type { AppState, AreaTarget, CategoryId, LifeArea, Task } from '../types';
import { AREAS, AREA_IDS, FREE_AREAS, areaOf, PRESETS, areaMinutes, freeLeftThisMonth, monthFreeMinutes, monthRange, targetStatus, targetsFromPct } from '../lib/areas';
import { fmtDuration } from '../lib/time';
import { CatIcon, Icon, type IconName } from './Icons';
import { Sheet } from './ui';

/** Donut de cómo se reparte el mes entre las áreas de la vida */
function Donut({ data, total }: { data: { id: LifeArea; min: number }[]; total: number }) {
  const r = 46;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg className="harmony-donut" viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r={r} fill="none" stroke="var(--track)" strokeWidth="16" />
      {total > 0 &&
        data.map((d) => {
          const len = (d.min / total) * c;
          const el = (
            <circle
              key={d.id}
              cx="60"
              cy="60"
              r={r}
              fill="none"
              stroke={AREAS[d.id].color}
              strokeWidth="16"
              strokeDasharray={`${Math.max(0, len - 1.5)} ${c}`}
              strokeDashoffset={-acc}
              transform="rotate(-90 60 60)"
            />
          );
          acc += len;
          return el;
        })}
      <text x="60" y="58" textAnchor="middle" className="hd-num">
        {Math.round(total / 60)} h
      </text>
      <text x="60" y="74" textAnchor="middle" className="hd-sub">
        libres usadas
      </text>
    </svg>
  );
}

/**
 * Tu armonía de vida: a qué dedicas el mes, tus prioridades y cómo quieres repartir tu
 * tiempo libre (en %), con preferencias de un toque.
 */
export function Harmony({
  state,
  today,
  onTarget,
  onPreset,
  onReassign,
  onEditTask,
}: {
  state: AppState;
  today: string;
  onTarget: (area: LifeArea, t: AreaTarget | null) => void;
  onPreset: (targets: Partial<Record<LifeArea, AreaTarget>>, preset: string) => void;
  onReassign: (taskId: string, patch: { category: CategoryId; role?: Task['role'] }) => void;
  onEditTask: (t: Task) => void;
}) {
  const [editing, setEditing] = useState<LifeArea | null>(null);
  const month = today.slice(0, 7);
  const [from, to] = monthRange(month);
  const plan = areaMinutes(state, from, to, 'plan', today);
  const free = monthFreeMinutes(state, month);
  const left = freeLeftThisMonth(state, today);
  // las prioridades, en tu tiempo libre (el trabajo va aparte)
  const data = FREE_AREAS.map((id) => ({ id, min: plan[id] })).filter((d) => d.min > 0);
  const total = data.reduce((a, d) => a + d.min, 0);
  const ranked = [...data].sort((a, b) => b.min - a.min);
  const pctOf = (id: LifeArea) => state.areaTargets?.[id]?.pct ?? (state.areaTargets?.[id] && free ? Math.round(((state.areaTargets[id]!.hours * 60) / free) * 100) : 0);

  return (
    <section className="card harmony">
      <p className="h3">Tu armonía de vida</p>
      <div className="free-hours">
        <span>
          <b>{Math.round(free / 60)} h</b>
          <small>libres al mes</small>
        </span>
        <span>
          <b>{Math.round(left / 60)} h</b>
          <small>te quedan libres este mes</small>
        </span>
      </div>

      <p className="add-q">¿Qué te apetece priorizar?</p>
      <div className="presets">
        {PRESETS.map((pr) => (
          <button key={pr.id} className={`preset ${state.areaPreset === pr.id ? 'on' : ''}`} onClick={() => onPreset(targetsFromPct(pr.pct, free), pr.id)}>
            <Icon name={pr.icon as IconName} size={18} />
            {pr.label}
          </button>
        ))}
      </div>

      <div className="harmony-top">
        <Donut data={ranked} total={total} />
        <ol className="harmony-rank">
          {ranked.slice(0, 4).map((d, k) => (
            <li key={d.id}>
              <span className="hr-num">{k + 1}</span>
              <i style={{ background: AREAS[d.id].color }} />
              <span className="grow">{AREAS[d.id].label}</span>
              <b>{total ? Math.round((d.min / total) * 100) : 0} %</b>
            </li>
          ))}
          {ranked.length === 0 && <li className="muted small">Aún no hay nada este mes.</li>}
        </ol>
      </div>

      <p className="muted small">Tu tiempo libre, repartido. Ajusta el % con − y + (o toca un área para más opciones).</p>
      <div className="harmony-rows">
        {FREE_AREAS.map((id) => {
          const a = AREAS[id];
          const t = state.areaTargets?.[id];
          const st = targetStatus(plan[id], t);
          const goal = t ? t.hours * 60 : 0;
          const max = Math.max(1, plan[id], goal);
          const pct = pctOf(id);
          const step = (d: number) => {
            const v = Math.max(0, Math.min(80, pct + d));
            if (!v) return onTarget(id, null);
            onTarget(id, { kind: t?.kind ?? (id === 'banalidades' ? 'max' : 'min'), pct: v, hours: Math.max(1, Math.round(((v / 100) * free) / 60)) });
          };
          return (
            <div key={id} className={`harmony-row ${st?.over ? 'over' : ''}`} style={{ '--c': a.color } as CSSProperties}>
              <button className="hrow-main" onClick={() => setEditing(id)}>
                <span className="hrow-ico">
                  <Icon name={a.icon as IconName} size={16} />
                </span>
                <span className="grow">
                  <span className="hrow-top">
                    <strong>{a.label}</strong>
                    <small>
                      {plan[id] ? fmtDuration(plan[id]) : '0 h'}
                      {t ? ` de ${t.hours} h${t.kind === 'max' ? ' (máx.)' : ''}` : ''}
                    </small>
                  </span>
                  <span className="hrow-bar">
                    <span style={{ width: `${Math.min(100, (plan[id] / max) * 100)}%` }} />
                    {goal > 0 && <i className={t!.kind} style={{ left: `${Math.min(100, (goal / max) * 100)}%` }} />}
                  </span>
                </span>
              </button>
              <span className="pct-stepper">
                <button aria-label={`Menos ${a.label}`} onClick={() => step(-5)}>
                  −
                </button>
                <b>{pct ? `${pct} %` : '—'}</b>
                <button aria-label={`Más ${a.label}`} onClick={() => step(5)}>
                  +
                </button>
              </span>
            </div>
          );
        })}
      </div>
      {plan.trabajo > 0 && (
        <p className="muted small work-note">
          <Icon name="trabajo" size={14} /> Trabajo este mes: {fmtDuration(plan.trabajo)} (es una roca, no entra en el reparto).
        </p>
      )}
      <p className="harmony-legend muted small">
        <span>
          <i className="min" /> objetivo (al menos)
        </span>
        <span>
          <i className="max" /> límite (como mucho)
        </span>
      </p>
      {editing && (
        <TargetSheet
          area={editing}
          tasks={state.tasks.filter((t) => !t.archived && !t.coach && !t.valueBlock && areaOf(t) === editing)}
          onReassign={onReassign}
          onEditTask={(t) => {
            setEditing(null);
            onEditTask(t);
          }}
          current={state.areaTargets?.[editing]}
          planned={plan[editing]}
          free={free}
          onClose={() => setEditing(null)}
          onSave={(t) => {
            onTarget(editing, t);
            setEditing(null);
          }}
        />
      )}
    </section>
  );
}

const AREA_TO: Record<LifeArea, { category: CategoryId; role?: Task['role'] }> = {
  trabajo: { category: 'trabajo' },
  proyectos: { category: 'proyectos' },
  relaciones: { category: 'social' },
  salud: { category: 'bienestar' },
  cuidado: { category: 'autocuidado' },
  ocio: { category: 'aficiones', role: 'aspiracion' },
  banalidades: { category: 'aficiones', role: 'banalidad' },
  hogar: { category: 'hogar' },
};

function TargetSheet({
  area,
  current,
  planned,
  free,
  tasks,
  onSave,
  onClose,
  onReassign,
  onEditTask,
}: {
  area: LifeArea;
  current?: AreaTarget;
  planned: number;
  free: number;
  tasks: Task[];
  onSave: (t: AreaTarget | null) => void;
  onClose: () => void;
  onReassign: (taskId: string, patch: { category: CategoryId; role?: Task['role'] }) => void;
  onEditTask: (t: Task) => void;
}) {
  const [fixing, setFixing] = useState<string | null>(null);
  const a = AREAS[area];
  const [kind, setKind] = useState<AreaTarget['kind']>(current?.kind ?? (area === 'banalidades' ? 'max' : 'min'));
  const [pct, setPct] = useState(current?.pct ?? (current && free ? Math.round(((current.hours * 60) / free) * 100) : 15));
  const hours = Math.max(1, Math.round(((pct / 100) * free) / 60));
  return (
    <Sheet title={a.label} onClose={onClose}>
      <p className="muted">
        {a.hint}. Este mes llevas {fmtDuration(planned) || '0 min'} entre lo hecho y lo planificado.
      </p>
      <div className="segmented two target-kind">
        <button className={kind === 'min' ? 'on' : ''} onClick={() => setKind('min')}>
          Objetivo: al menos
        </button>
        <button className={kind === 'max' ? 'on' : ''} onClick={() => setKind('max')}>
          Límite: como mucho
        </button>
      </div>
      <div className="target-pct">
        <button onClick={() => setPct((x) => Math.max(5, x - 5))} aria-label="Menos">
          −
        </button>
        <span>
          <b>{pct} %</b>
          <small>de tu tiempo libre · {hours} h al mes</small>
        </span>
        <button onClick={() => setPct((x) => Math.min(80, x + 5))} aria-label="Más">
          +
        </button>
      </div>
      <p className="muted small">
        {kind === 'max'
          ? 'Lo recurrente de esta área no se planificará por encima de este límite. Tu bonsái te lo enseñará en rojo si te pasas.'
          : 'Te enseñaré cómo vas frente a este objetivo aquí y en tu bonsái.'}
      </p>
      <button className="btn primary wide" onClick={() => onSave({ kind, hours, pct })}>
        Guardar
      </button>

      <div className="area-tasks">
        <p className="h3">Lo que cuenta aquí ({tasks.length})</p>
        {tasks.length === 0 && <p className="muted small">Aún no hay nada en esta área.</p>}
        {tasks.map((t) => (
          <div key={t.id} className="area-task">
            <div className="at-row">
              <CatIcon cat={t.category} title={t.title} size={32} />
              <span className="grow">
                <strong>{t.title}</strong>
                <small>{t.kind === 'flexible' ? `${fmtDuration(t.totalMinutes)} en total` : t.kind === 'evento' ? 'Una vez' : `${fmtDuration(t.totalMinutes)} · ${t.timesPerMonth ? `${t.timesPerMonth}×/mes` : `${t.timesPerWeek ?? 1}×/semana`}`}</small>
              </span>
              <button className="at-edit" aria-label={`Cambiar ${t.title}`} onClick={() => setFixing(fixing === t.id ? null : t.id)}>
                ✎
              </button>
            </div>
            {fixing === t.id && (
              <div className="at-fix">
                <small>¿Dónde va?</small>
                <div className="chips">
                  {AREA_IDS.filter((x) => x !== area).map((x) => (
                    <button
                      key={x}
                      className="chip"
                      style={{ '--chip': AREAS[x].color } as CSSProperties}
                      onClick={() => {
                        const to = AREA_TO[x];
                        onReassign(t.id, { category: to.category, role: to.role ?? (t.role === 'banalidad' ? 'aspiracion' : t.role) });
                        setFixing(null);
                      }}
                    >
                      {AREAS[x].label}
                    </button>
                  ))}
                </div>
                <button className="link" onClick={() => onEditTask(t)}>
                  Editar la tarea entera ›
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
      {current && (
        <button className="btn ghost wide" onClick={() => onSave(null)}>
          Quitar {current.kind === 'max' ? 'el límite' : 'el objetivo'}
        </button>
      )}
    </Sheet>
  );
}
