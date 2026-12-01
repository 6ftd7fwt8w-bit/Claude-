import { useState, type CSSProperties } from 'react';
import type { AppState, AreaTarget, CategoryId, LifeArea, Task } from '../types';
import type { NewTaskInput } from '../lib/scheduler';
import { AREAS, AREA_IDS, FREE_AREAS, areaOf, PRESETS, areaMinutes, monthFreeMinutes, monthRange, targetsFromPct } from '../lib/areas';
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
  onAddOwn,
}: {
  state: AppState;
  today: string;
  onPreset: (targets: Partial<Record<LifeArea, AreaTarget>>, preset: string) => void;
  onReassign: (taskId: string, patch: { category: CategoryId; role?: Task['role'] }) => void;
  onEditTask: (t: Task) => void;
  onAdd: (t: NewTaskInput) => void;
  onAddOwn: (area: LifeArea) => void;
}) {
  const [area, setArea] = useState<LifeArea | null>(null);
  const [manual, setManual] = useState(false);
  const month = today.slice(0, 7);
  const [from, to] = monthRange(month);
  const plan = areaMinutes(state, from, to, 'plan', today);
  const done = areaMinutes(state, from, to, 'done', today);
  const free = monthFreeMinutes(state, month);
  // las prioridades, en tu tiempo libre (el trabajo y los cuidados básicos van aparte)
  const data = FREE_AREAS.map((id) => ({ id, min: plan[id] })).filter((d) => d.min > 0);
  const total = data.reduce((a, d) => a + d.min, 0);
  const ranked = [...data].sort((a, b) => b.min - a.min);
  const targets = state.areaTargets && Object.keys(state.areaTargets).length ? state.areaTargets : targetsFromPct(PRESETS[0].pct, free);
  const lvl = harmonyLevel(today, plan, done, targets);
  const ideas = monthIdeas(state, today, plan, free);
  const groups = FREE_AREAS.map((a) => ({ area: a, list: ideas.filter((x) => x.area === a) }))
    .filter((g) => g.list.length)
    .sort((a, b) => b.list[0].deficit - a.list[0].deficit)
    .slice(0, 3);

  return (
    <>
      <section className={`card harmony-status lv-${lvl.id}`}>
        <span className="hs-char" aria-hidden="true">
          {lvl.emoji}
        </span>
        <span className="grow">
          <small>Tu nivel de armonía</small>
          <strong>{lvl.name}</strong>
          <em>{lvl.why}</em>
        </span>
        <span className="hs-score" style={{ '--p': `${lvl.score}%` } as CSSProperties}>
          <b>{lvl.score}</b>
        </span>
      </section>

      <section className="card harmony-hero">
        <Donut data={ranked} total={total} label="planificadas" />
        <ul className="hh-legend">
          {ranked.map((d) => (
            <li key={d.id}>
              <i style={{ background: AREAS[d.id].color }} />
              <span className="grow">{AREAS[d.id].label}</span>
              <b>{Math.round((d.min / total) * 100)} %</b>
            </li>
          ))}
          {ranked.length === 0 && <li className="muted small">Nada planificado este mes.</li>}
        </ul>
      </section>

      {groups.length > 0 && (
        <section className="card ideas-card">
          {groups.map((g) => (
            <div key={g.area} className="idea-group" style={{ '--c': AREAS[g.area].color } as CSSProperties}>
              <p className="idea-q">{IDEA_QUESTION[g.area]}</p>
              <div className="idea-chips">
                {g.list.slice(0, 2).map((x) => (
                  <button key={x.idea.title} className="idea-chip" onClick={() => onAdd(x.input)} title={`${x.times}× semana · ${fmtDuration(x.minutes)}`}>
                    + {x.idea.title}
                  </button>
                ))}
                <button className="idea-chip own" onClick={() => onAddOwn(g.area)}>
                  + La tuya
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="presets-row" role="group" aria-label="Prioriza">
        {PRESETS.map((pr) => (
          <button key={pr.id} className={`preset ${state.areaPreset === pr.id ? 'on' : ''}`} onClick={() => onPreset(targetsFromPct(pr.pct, free), pr.id)}>
            <Icon name={pr.icon as IconName} size={16} />
            {pr.label}
          </button>
        ))}
        <button className={`preset manual ${state.areaPreset === 'manual' ? 'on' : ''}`} onClick={() => setManual(true)}>
          <Icon name="balance" size={16} />A mano
        </button>
      </div>

      <section className="card">
        <div className="areas-head">
          <p className="h3">Tus áreas</p>
          <span className="bar-legend">
            <i className="done" /> hecho <i className="plan" /> planificado
          </span>
        </div>
        <div className="harmony-rows">
          {FREE_AREAS.map((id) => {
            const a = AREAS[id];
            const t = targets[id];
            const goalMin = (t?.hours ?? 0) * 60;
            const max = Math.max(1, plan[id], goalMin);
            const over = t?.kind === 'max' && plan[id] > goalMin;
            return (
              <button key={id} className={`harmony-row ${over ? 'over' : ''}`} style={{ '--c': a.color } as CSSProperties} onClick={() => setArea(id)}>
                <span className="hrow-ico">
                  <Icon name={a.icon as IconName} size={16} />
                </span>
                <span className="grow">
                  <span className="hrow-top">
                    <strong>{a.label}</strong>
                    <small>
                      <b>{fmtH(done[id])}</b> de {fmtH(plan[id])}
                      {t ? ` · meta ${t.hours} h` : ''}
                    </small>
                  </span>
                  <span className="hrow-bar dual">
                    <span className="plan" style={{ width: `${Math.min(100, (plan[id] / max) * 100)}%` }} />
                    <span className="done" style={{ width: `${Math.min(100, (done[id] / max) * 100)}%` }} />
                    {t && <i className={t.kind} style={{ left: `${Math.min(100, (goalMin / max) * 100)}%` }} />}
                  </span>
                </span>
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

const fmtH = (m: number) => (m <= 0 ? '0 h' : m < 60 ? `${m} min` : `${Math.round((m / 60) * 10) / 10} h`.replace('.', ','));

/** la pregunta con gracia de cada área que va floja */
const IDEA_QUESTION: Partial<Record<LifeArea, string>> = {
  relaciones: '¿Nada planeado con los tuyos? Ideas:',
  salud: '¿El cuerpo pide guerra? Ideas:',
  cuidado: '¿Y tu rato para ti? Ideas:',
  ocio: '¿Aficiones en pausa? Ideas:',
  banalidades: '¿Ni un capricho este mes? Ideas:',
  hogar: '¿La casa pide auxilio? Ideas:',
  proyectos: '¿Tus proyectos cogiendo polvo? Ideas:',
};

/** El nivel de armonía: cómo vas este mes en lo planificado y en lo hecho frente a tu reparto */
const LEVELS = [
  { id: 'zen', min: 80, emoji: '🎋', name: 'Bambú zen' },
  { id: 'equilibrio', min: 60, emoji: '🌿', name: 'En equilibrio' },
  { id: 'aprendiz', min: 35, emoji: '🌱', name: 'Aprendiz' },
  { id: 'semilla', min: 0, emoji: '🌰', name: 'Intentándolo' },
];
function harmonyLevel(today: string, plan: Record<LifeArea, number>, done: Record<LifeArea, number>, targets: Partial<Record<LifeArea, AreaTarget>>) {
  const last = Number(monthRange(today.slice(0, 7))[1].slice(8));
  const elapsed = Math.max(0, Number(today.slice(8)) - 1) / last;
  const scored = FREE_AREAS.filter((a) => targets[a] && targets[a]!.kind !== 'max').map((a) => {
    const goal = targets[a]!.hours * 60;
    const planned = Math.min(1, plan[a] / Math.max(1, goal));
    const expected = goal * elapsed;
    // a principio de mes manda lo planificado; según avanza, lo hecho
    const did = expected < 60 ? planned : Math.min(1, done[a] / expected);
    return { a, v: 0.5 * planned + 0.5 * did };
  });
  const banal = targets.banalidades;
  const penalty = banal && banal.kind === 'max' && plan.banalidades > banal.hours * 60 ? 10 : 0;
  const score = scored.length ? Math.max(0, Math.round((scored.reduce((x, y) => x + y.v, 0) / scored.length) * 100) - penalty) : 0;
  const lvl = LEVELS.find((l) => score >= l.min)!;
  const sorted = [...scored].sort((x, y) => y.v - x.v);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  const why =
    !scored.length
      ? 'Elige qué priorizar y te digo cómo vas.'
      : best && worst && best.a !== worst.a && worst.v < 0.5
        ? `Bien en ${AREAS[best.a].label.toLowerCase()}; flojo en ${AREAS[worst.a].label.toLowerCase()}.`
        : score >= 80
          ? 'Todo al día. Así da gusto.'
          : 'Vas bien, pero aún hay hueco para más.';
  return { ...lvl, score, why };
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
    { title: 'Nadar', category: 'bienestar' },
    { title: 'Estiramientos', category: 'bienestar' },
  ],
  cuidado: [
    { title: 'Leer', category: 'autocuidado' },
    { title: 'Baño relajante', category: 'autocuidado' },
    { title: 'Un rato para mí', category: 'autocuidado' },
  ],
  ocio: [
    { title: 'Tocar un instrumento', category: 'aficiones', role: 'aspiracion' },
    { title: 'Dibujar', category: 'aficiones', role: 'aspiracion' },
    { title: 'Hacer fotos', category: 'aficiones', role: 'aspiracion' },
  ],
  banalidades: [
    { title: 'Ver una serie', category: 'aficiones', role: 'banalidad' },
    { title: 'Videojuegos', category: 'aficiones', role: 'banalidad' },
    { title: 'Puzles', category: 'aficiones', role: 'banalidad' },
  ],
  hogar: [
    { title: 'Ordenar la casa', category: 'hogar' },
    { title: 'Cocinar algo rico', category: 'hogar' },
  ],
  proyectos: [
    { title: 'Avanzar en mi proyecto', category: 'proyectos', role: 'aspiracion' },
    { title: 'Aprender algo nuevo', category: 'proyectos', role: 'aspiracion' },
  ],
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
  // hasta 3 ideas por área floja
  for (const x of short) {
    for (const idea of (IDEAS[x.area] ?? []).filter((i) => !have.has(i.title.toLowerCase())).slice(0, 3)) {
      const perWeek = x.deficit / weeks;
      const minutes = perWeek >= 180 ? 60 : 30;
      const times = Math.max(1, Math.min(3, Math.round(perWeek / minutes)));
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
