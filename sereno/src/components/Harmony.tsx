import { useState, type CSSProperties } from 'react';
import type { AppState, AreaTarget, CategoryId, LifeArea, Task } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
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
  onAdd,
}: {
  state: AppState;
  today: string;
  onPreset: (targets: Partial<Record<LifeArea, AreaTarget>>, preset: string) => void;
  onReassign: (taskId: string, patch: { category: CategoryId; role?: Task['role'] }) => void;
  onEditTask: (t: Task) => void;
  onAdd: (t: NewTaskInput) => void;
}) {
  const [area, setArea] = useState<LifeArea | null>(null);
  const [manual, setManual] = useState(false);
  const month = today.slice(0, 7);
  const [from, to] = monthRange(month);
  const plan = areaMinutes(state, from, to, 'plan', today);
  const done = areaMinutes(state, from, to, 'done', today);
  const free = monthFreeMinutes(state, month);
  const left = freeLeftThisMonth(state, today);
  // las prioridades, en tu tiempo libre (el trabajo y los cuidados básicos van aparte)
  const data = FREE_AREAS.map((id) => ({ id, min: plan[id] })).filter((d) => d.min > 0);
  const total = data.reduce((a, d) => a + d.min, 0);
  const ranked = [...data].sort((a, b) => b.min - a.min);
  const goal = (id: LifeArea) => state.areaTargets?.[id];
  const ideas = monthIdeas(state, today, plan, free);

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

      {ideas.length > 0 && (
        <section className="card">
          <p className="h3">Para completar tu mes</p>
          <div className="gap-sug">
            {ideas.map((x) => (
              <button key={x.idea.title} className="gap-sug-item" style={{ '--c': AREAS[x.area].color } as CSSProperties} onClick={() => onAdd(x.input)}>
                <span className="hrow-ico" style={{ '--c': AREAS[x.area].color } as CSSProperties}>
                  <Icon name={AREAS[x.area].icon as IconName} size={16} />
                </span>
                <span className="grow">
                  <strong>{x.idea.title}</strong>
                  <small>
                    {x.times}× semana · {fmtDuration(x.minutes)} · faltan {Math.round(x.deficit / 60)} h de {AREAS[x.area].label.toLowerCase()}
                  </small>
                </span>
                <span className="sa-mine-add">+</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <p className="h3">Tus áreas</p>
        <div className="harmony-rows">
          {FREE_AREAS.map((id) => {
            const a = AREAS[id];
            const t = goal(id);
            const st = targetStatus(plan[id], t);
            // la barra: solo lo hecho (✓). Al lado, las horas planificadas
            const max = Math.max(1, plan[id], (t?.hours ?? 0) * 60);
            const pctDone = Math.round((done[id] / max) * 100);
            return (
              <button key={id} className={`harmony-row ${st?.over ? 'over' : ''}`} style={{ '--c': a.color } as CSSProperties} onClick={() => setArea(id)}>
                <span className="hrow-ico">
                  <Icon name={a.icon as IconName} size={16} />
                </span>
                <span className="grow">
                  <span className="hrow-top">
                    <strong>{a.label}</strong>
                    <small>
                      <b>{pctDone} %</b> · {plan[id] ? fmtDuration(plan[id]) : '0 h'} plan.
                      {t ? ` / ${t.hours} h${t.kind === 'max' ? ' máx.' : ''}` : ''}
                    </small>
                  </span>
                  <span className="hrow-bar">
                    <span style={{ width: `${Math.min(100, pctDone)}%` }} />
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
            <Icon name="trabajo" size={14} /> Trabajo: {fmtDuration(plan.trabajo)} (aparte)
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

/** Ideas para cada área que va por detrás de tu reparto (o a cero), con lo que haría falta para llegar este mes */
const IDEAS: Partial<Record<LifeArea, { title: string; category: CategoryId; role?: Task['role'] }[]>> = {
  relaciones: [
    { title: 'Quedar con amigos', category: 'social' },
    { title: 'Llamar a la familia', category: 'familia' },
    { title: 'Plan en pareja', category: 'pareja' },
  ],
  salud: [
    { title: 'Caminar', category: 'bienestar' },
    { title: 'Estiramientos', category: 'bienestar' },
  ],
  cuidado: [
    { title: 'Leer', category: 'autocuidado' },
    { title: 'Un rato para mí', category: 'autocuidado' },
  ],
  ocio: [
    { title: 'Tocar un instrumento', category: 'aficiones', role: 'aspiracion' },
    { title: 'Dibujar', category: 'aficiones', role: 'aspiracion' },
  ],
  banalidades: [{ title: 'Ver una serie', category: 'aficiones', role: 'banalidad' }],
  hogar: [{ title: 'Ordenar la casa', category: 'hogar' }],
  proyectos: [{ title: 'Avanzar en mi proyecto', category: 'proyectos', role: 'aspiracion' }],
};

function monthIdeas(state: AppState, today: string, plan: Record<LifeArea, number>, free: number) {
  const targets = state.areaTargets && Object.keys(state.areaTargets).length ? state.areaTargets : targetsFromPct(PRESETS[0].pct, free);
  const daysLeft = Math.max(1, Number(monthRange(today.slice(0, 7))[1].slice(8)) - Number(today.slice(8)) + 1);
  const weeks = Math.max(1, daysLeft / 7);
  const have = new Set(state.tasks.filter((t) => !t.archived).map((t) => t.title.toLowerCase()));
  const short = FREE_AREAS.map((area) => {
    const t = targets[area];
    return { area, deficit: t && t.kind !== 'max' ? t.hours * 60 - plan[area] : 0 };
  })
    .filter((x) => x.deficit >= 60)
    .sort((a, b) => b.deficit - a.deficit);
  const out: { area: LifeArea; idea: { title: string; category: CategoryId; role?: Task['role'] }; deficit: number; times: number; minutes: number; input: NewTaskInput }[] = [];
  // una idea por área; si hay menos de 3 áreas, una segunda de las que más faltan
  for (let pass = 0; pass < 2 && out.length < 3; pass++) {
    for (const x of short) {
      if (out.length >= 3 && pass > 0) break;
      const idea = (IDEAS[x.area] ?? []).filter((i) => !have.has(i.title.toLowerCase()) && !out.some((o) => o.idea.title === i.title))[0];
      if (!idea || (pass === 0 && out.some((o) => o.area === x.area))) continue;
      const perWeek = x.deficit / weeks;
      const minutes = perWeek >= 180 ? 60 : 30;
      const times = Math.max(1, Math.min(3, Math.round(perWeek / minutes / (pass ? 2 : 1))));
      out.push({
        area: x.area,
        idea,
        deficit: x.deficit,
        times,
        minutes,
        input: { title: idea.title, category: idea.category, kind: 'habito', totalMinutes: minutes, timesPerWeek: times, role: idea.role ?? 'aspiracion' },
      });
    }
  }
  return out;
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
