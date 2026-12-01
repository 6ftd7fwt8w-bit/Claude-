import { useState, type CSSProperties } from 'react';
import type { AppState, AreaTarget, CategoryId, LifeArea, Task } from '../types';
import { AREAS, AREA_IDS, FREE_AREAS, areaOf, PRESETS, areaMinutes, freeLeftThisMonth, monthFreeMinutes, monthRange, targetStatus, targetsFromPct } from '../lib/areas';
import { fmtDuration } from '../lib/time';
import { CatIcon, Icon, type IconName } from './Icons';
import { Sheet } from './ui';

/** Donut de cómo se reparte el mes entre las áreas de la vida */
function Donut({ data, total, label = 'libres usadas' }: { data: { id: LifeArea; min: number }[]; total: number; label?: string }) {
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
        {label}
      </text>
    </svg>
  );
}

/**
 * Tu armonía de vida: el gráfico manda. Debajo, tus horas libres, preferencias de un toque
 * (o ajustar a mano, repartiendo un total) y las áreas para ver qué tareas las forman.
 */
export function Harmony({
  state,
  today,
  onPreset,
  onReassign,
  onEditTask,
}: {
  state: AppState;
  today: string;
  onPreset: (targets: Partial<Record<LifeArea, AreaTarget>>, preset: string) => void;
  onReassign: (taskId: string, patch: { category: CategoryId; role?: Task['role'] }) => void;
  onEditTask: (t: Task) => void;
}) {
  const [area, setArea] = useState<LifeArea | null>(null);
  const [manual, setManual] = useState(false);
  const month = today.slice(0, 7);
  const [from, to] = monthRange(month);
  const plan = areaMinutes(state, from, to, 'plan', today);
  const free = monthFreeMinutes(state, month);
  const left = freeLeftThisMonth(state, today);
  // las prioridades, en tu tiempo libre (el trabajo y los cuidados básicos van aparte)
  const data = FREE_AREAS.map((id) => ({ id, min: plan[id] })).filter((d) => d.min > 0);
  const total = data.reduce((a, d) => a + d.min, 0);
  const ranked = [...data].sort((a, b) => b.min - a.min);
  const goal = (id: LifeArea) => state.areaTargets?.[id];

  return (
    <>
      <section className="card harmony-hero">
        <Donut data={ranked} total={total} label="este mes" />
        <ul className="hh-legend">
          {ranked.map((d) => (
            <li key={d.id}>
              <i style={{ background: AREAS[d.id].color }} />
              <span className="grow">{AREAS[d.id].label}</span>
              <b>{Math.round((d.min / total) * 100)} %</b>
            </li>
          ))}
          {ranked.length === 0 && <li className="muted small">Aún no hay nada planificado este mes.</li>}
        </ul>
      </section>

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

      <section className="card">
        <p className="h3">¿Qué te apetece priorizar?</p>
        <div className="presets">
          {PRESETS.map((pr) => (
            <button key={pr.id} className={`preset ${state.areaPreset === pr.id ? 'on' : ''}`} onClick={() => onPreset(targetsFromPct(pr.pct, free), pr.id)}>
              <Icon name={pr.icon as IconName} size={18} />
              {pr.label}
            </button>
          ))}
          <button className={`preset manual ${state.areaPreset === 'manual' ? 'on' : ''}`} onClick={() => setManual(true)}>
            <Icon name="balance" size={18} />
            Ajustar a mano
          </button>
        </div>
      </section>

      <section className="card">
        <p className="h3">Tus áreas</p>
        <p className="muted small">Toca una para ver qué tareas la forman (y moverlas si alguna no va ahí).</p>
        <div className="harmony-rows">
          {FREE_AREAS.map((id) => {
            const a = AREAS[id];
            const t = goal(id);
            const st = targetStatus(plan[id], t);
            const max = Math.max(1, plan[id], (t?.hours ?? 0) * 60);
            return (
              <button key={id} className={`harmony-row ${st?.over ? 'over' : ''}`} style={{ '--c': a.color } as CSSProperties} onClick={() => setArea(id)}>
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
                    {t && <i className={t.kind} style={{ left: `${Math.min(100, ((t.hours * 60) / max) * 100)}%` }} />}
                  </span>
                </span>
                <span className="set-chev">›</span>
              </button>
            );
          })}
        </div>
        {plan.trabajo > 0 && (
          <p className="muted small work-note">
            <Icon name="trabajo" size={14} /> Trabajo este mes: {fmtDuration(plan.trabajo)}. Comer, cenar o la ducha son cuidados básicos: tampoco entran en el reparto.
          </p>
        )}
      </section>

      {manual && (
        <ManualSheet
          free={free}
          current={state.areaTargets}
          onClose={() => setManual(false)}
          onSave={(pct) => {
            onPreset(targetsFromPct(pct, free), 'manual');
            setManual(false);
          }}
        />
      )}
      {area && (
        <AreaSheet
          area={area}
          planned={plan[area]}
          tasks={state.tasks.filter((t) => !t.archived && !t.coach && !t.valueBlock && areaOf(t) === area)}
          onClose={() => setArea(null)}
          onReassign={onReassign}
          onEditTask={(t) => {
            setArea(null);
            onEditTask(t);
          }}
        />
      )}
    </>
  );
}

/** Ajustar a mano: un pastel de 100 %. Para dar más a algo, hay que quitárselo a otra cosa. */
function ManualSheet({ free, current, onSave, onClose }: { free: number; current?: Partial<Record<LifeArea, AreaTarget>>; onSave: (pct: Partial<Record<LifeArea, number>>) => void; onClose: () => void }) {
  const [pct, setPct] = useState<Partial<Record<LifeArea, number>>>(() => {
    const fromCurrent = Object.fromEntries(FREE_AREAS.map((a) => [a, current?.[a]?.pct ?? 0]));
    const sum = Object.values(fromCurrent).reduce((x, y) => x + (y ?? 0), 0);
    return sum ? fromCurrent : { ...PRESETS[0].pct };
  });
  const used = FREE_AREAS.reduce((a, id) => a + (pct[id] ?? 0), 0);
  const leftPct = 100 - used;
  const hours = (v: number) => Math.round(((v / 100) * free) / 60);
  return (
    <Sheet title="Ajustar a mano" onClose={onClose}>
      <p className="manual-intro">
        Tienes <b>{Math.round(free / 60)} h libres al mes</b>. Es como un pastel: si le das más a algo, <b>tienes que quitárselo a otra cosa</b>.
      </p>
      <div className={`manual-left ${leftPct === 0 ? 'zero' : ''}`}>
        {leftPct > 0 ? (
          <>
            Te quedan <b>{leftPct} %</b> (≈ {hours(leftPct)} h) por repartir
          </>
        ) : (
          <>Todo repartido. Para subir algo, baja otra cosa primero.</>
        )}
      </div>
      <div className="manual-rows">
        {FREE_AREAS.map((id) => {
          const v = pct[id] ?? 0;
          return (
            <div key={id} className="manual-row" style={{ '--c': AREAS[id].color } as CSSProperties}>
              <i />
              <span className="grow">
                <strong>{AREAS[id].label}</strong>
                <small>≈ {hours(v)} h al mes</small>
              </span>
              <span className="pct-stepper">
                <button aria-label={`Menos ${AREAS[id].label}`} disabled={v <= 0} onClick={() => setPct({ ...pct, [id]: Math.max(0, v - 5) })}>
                  −
                </button>
                <b>{v} %</b>
                <button aria-label={`Más ${AREAS[id].label}`} disabled={leftPct <= 0} onClick={() => setPct({ ...pct, [id]: Math.min(100, v + 5) })}>
                  +
                </button>
              </span>
            </div>
          );
        })}
      </div>
      <p className="muted small">Banalidades cuenta como límite (como mucho). Lo que quede sin repartir será tiempo libre de verdad.</p>
      <button className="btn primary wide" onClick={() => onSave(pct)}>
        Guardar mi reparto
      </button>
    </Sheet>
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
  basicos: { category: 'basicos' },
};

function AreaSheet({
  area,
  planned,
  tasks,
  onClose,
  onReassign,
  onEditTask,
}: {
  area: LifeArea;
  planned: number;
  tasks: Task[];
  onClose: () => void;
  onReassign: (taskId: string, patch: { category: CategoryId; role?: Task['role'] }) => void;
  onEditTask: (t: Task) => void;
}) {
  const [fixing, setFixing] = useState<string | null>(null);
  const a = AREAS[area];
  return (
    <Sheet title={a.label} onClose={onClose}>
      <p className="muted">
        {a.hint}. Este mes: {fmtDuration(planned) || '0 min'} entre lo hecho y lo planificado.
      </p>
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
                  {[...AREA_IDS, 'basicos' as LifeArea]
                    .filter((x) => x !== area)
                    .map((x) => (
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
    </Sheet>
  );
}
