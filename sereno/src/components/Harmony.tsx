import { useState, type CSSProperties } from 'react';
import type { AppState, AreaTarget, LifeArea } from '../types';
import { AREAS, AREA_IDS, areaMinutes, monthRange, targetStatus } from '../lib/areas';
import { fmtDuration } from '../lib/time';
import { Icon, type IconName } from './Icons';
import { DurationSelect, Sheet } from './ui';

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
        este mes
      </text>
    </svg>
  );
}

/**
 * Tu armonía de vida: a qué dedicas el mes, tus prioridades y tus objetivos o límites
 * (p. ej. «banalidades, como mucho 10 h al mes»).
 */
export function Harmony({ state, today, onTarget }: { state: AppState; today: string; onTarget: (area: LifeArea, t: AreaTarget | null) => void }) {
  const [editing, setEditing] = useState<LifeArea | null>(null);
  const [from, to] = monthRange(today.slice(0, 7));
  const plan = areaMinutes(state, from, to, 'plan', today);
  const data = AREA_IDS.map((id) => ({ id, min: plan[id] })).filter((d) => d.min > 0 || state.areaTargets?.[d.id]);
  const total = data.reduce((a, d) => a + d.min, 0);
  const ranked = [...data].sort((a, b) => b.min - a.min);
  const max = Math.max(1, ...data.map((d) => Math.max(d.min, (state.areaTargets?.[d.id]?.hours ?? 0) * 60)));
  const shown = AREA_IDS.filter((id) => plan[id] > 0 || state.areaTargets?.[id] || id !== 'trabajo');

  return (
    <section className="card harmony">
      <p className="h3">Tu armonía de vida</p>
      <p className="muted small">Lo que tienes este mes, por áreas. Toca una para ponerle un objetivo o un límite.</p>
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
      <div className="harmony-rows">
        {shown.map((id) => {
          const a = AREAS[id];
          const t = state.areaTargets?.[id];
          const st = targetStatus(plan[id], t);
          const goal = t ? t.hours * 60 : 0;
          return (
            <button key={id} className={`harmony-row ${st?.over ? 'over' : ''}`} style={{ '--c': a.color } as CSSProperties} onClick={() => setEditing(id)}>
              <span className="hrow-ico">
                <Icon name={a.icon as IconName} size={16} />
              </span>
              <span className="grow">
                <span className="hrow-top">
                  <strong>{a.label}</strong>
                  <small>
                    {plan[id] ? fmtDuration(plan[id]) : '—'}
                    {st ? ` · ${st.text}` : ''}
                  </small>
                </span>
                <span className="hrow-bar">
                  <span style={{ width: `${Math.min(100, (plan[id] / max) * 100)}%` }} />
                  {goal > 0 && <i className={t!.kind} style={{ left: `${Math.min(100, (goal / max) * 100)}%` }} title={t!.kind === 'max' ? 'Límite' : 'Objetivo'} />}
                </span>
              </span>
              <span className="hrow-edit">{t ? (t.kind === 'max' ? '≤' : '≥') : '+'}</span>
            </button>
          );
        })}
      </div>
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
          current={state.areaTargets?.[editing]}
          planned={plan[editing]}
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

function TargetSheet({ area, current, planned, onSave, onClose }: { area: LifeArea; current?: AreaTarget; planned: number; onSave: (t: AreaTarget | null) => void; onClose: () => void }) {
  const a = AREAS[area];
  const [kind, setKind] = useState<AreaTarget['kind']>(current?.kind ?? (area === 'banalidades' || area === 'trabajo' ? 'max' : 'min'));
  const [hours, setHours] = useState(current?.hours ?? Math.max(1, Math.round(planned / 60) || 10));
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
      <div className="target-hours">
        <DurationSelect value={hours * 60} onChange={(m) => setHours(Math.max(1, Math.round(m / 60)))} label="Horas al mes" maxHours={300} hoursOnly />
        <span>al mes</span>
      </div>
      <p className="muted small">
        {kind === 'max'
          ? 'Lo recurrente de esta área no se planificará por encima de este límite. Tu bonsái te lo enseñará en rojo si te pasas.'
          : 'Te enseñaré cómo vas frente a este objetivo aquí y en tu bonsái.'}
      </p>
      <button className="btn primary wide" onClick={() => onSave({ kind, hours })}>
        Guardar
      </button>
      {current && (
        <button className="btn ghost wide" onClick={() => onSave(null)}>
          Quitar {current.kind === 'max' ? 'el límite' : 'el objetivo'}
        </button>
      )}
    </Sheet>
  );
}
