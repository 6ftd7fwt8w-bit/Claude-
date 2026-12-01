import { useState } from 'react';
import type { AppState } from '../types';
import { AREAS, AREA_IDS, areaMinutes, monthRange, targetStatus, yearRange } from '../lib/areas';
import { monthStats, streak } from '../lib/stats';
import { fmtDuration, fmtMonth, fmtShort, fromKey, monthKey, pad } from '../lib/time';
import { ACHIEVEMENTS, SHOP, owns, recentJournal, seasonFor, type Slot } from '../lib/rewards';
import { Bonsai } from './Bonsai';
import { Sheet } from './ui';
import { Icon } from './Icons';

function bonsaiMessage(leaves: number, buds: number): string {
  if (leaves === 0 && buds === 0) return 'Tu bonsái espera su primera hoja. Añade algo que quieras cultivar 🌱';
  if (leaves === 0) return 'Cada cosa que completes será una hoja nueva. ¡A por la primera!';
  if (leaves < 8) return 'Está brotando. Los pequeños progresos también son avances.';
  if (leaves < 25) return 'Crece fuerte y equilibrado. Sigue a tu ritmo.';
  if (leaves < 50) return '¡Qué frondoso! Se nota que te estás cuidando.';
  return 'Un bonsái espléndido. Este mes has cultivado mucho 🌸';
}

const SLOT_TITLES: Record<Slot, string> = {
  season: 'Estación',
  pot: 'Maceta',
  scene: 'Paisaje',
  extras: 'Detalles',
};

export function BonsaiView({ state, today, onBuy, onBreathe }: { state: AppState; today: string; onBuy: (id: string) => void; onBreathe: () => void }) {
  const [month, setMonth] = useState(monthKey(today));
  const [shop, setShop] = useState(false);
  const eq = state.equipped;
  const st = monthStats(state, month);
  const isCurrent = month === monthKey(today);
  const shift = (n: number) => {
    const d = fromKey(`${month}-01`);
    d.setMonth(d.getMonth() + n);
    const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    setMonth(k <= monthKey(today) ? k : monthKey(today));
  };
  const [scope, setScope] = useState<'mes' | 'año'>('mes');
  const year = month.slice(0, 4);
  const [rFrom, rTo] = scope === 'mes' ? monthRange(month) : yearRange(year);
  const done = areaMinutes(state, rFrom, rTo, 'done', today);
  const scale = scope === 'mes' ? 1 : 12;
  const maxDone = Math.max(1, ...AREA_IDS.map((id) => done[id]));
  const MONTHS = ['E', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
  const yearMonths =
    scope === 'año'
      ? MONTHS.map((label, k) => {
          const key = `${year}-${pad(k + 1)}`;
          const [a, b] = monthRange(key);
          const m = areaMinutes(state, a, b, 'done', today);
          return { key, label, min: AREA_IDS.filter((id) => id !== 'trabajo').reduce((x, id) => x + m[id], 0) };
        })
      : [];
  const yearMax = Math.max(1, ...yearMonths.map((m) => m.min));

  return (
    <div className="view">
      <header className="cal-head">
        <button className="icon-btn" onClick={() => shift(scope === 'año' ? -12 : -1)} aria-label="Anterior">
          ‹
        </button>
        <div className="center">
          <p className="eyebrow">El bonsái de la vida</p>
          <h1 className="cap">{scope === 'año' ? month.slice(0, 4) : fmtMonth(month)}</h1>
        </div>
        <button className="icon-btn" onClick={() => shift(scope === 'año' ? 12 : 1)} disabled={scope === 'año' ? month.slice(0, 4) >= today.slice(0, 4) : isCurrent} aria-label="Siguiente">
          ›
        </button>
      </header>

      {isCurrent && (
        <button className="breathe-cta" onClick={onBreathe}>
          <span className="breathe-cta-ico" aria-hidden="true">
            <span />
          </span>
          <span className="grow">
            <strong>Respirar 5 minutos</strong>
            <small>Aguanta los 5 minutos y te llevas una gota</small>
          </span>
          <span className="breathe-cta-drop">
            +1 <Icon name="drop" size={16} />
          </span>
        </button>
      )}

      <details className="card bonsai-about">
        <summary className="h3">Tu bonsái es el reflejo de tu calidad de vida</summary>
        <div className="bonsai-rules">
          <span>
            <i className="br-ico leaf">
              <Icon name="leaf" size={20} />
            </i>
            <em>Cada cosa que completas, <strong>una hoja</strong> del color de su área</em>
          </span>
          <span>
            <i className="br-ico balance">
              <Icon name="balance" size={20} />
            </i>
            <em>Si cuidas todas tus áreas, crece <strong>equilibrado</strong></em>
          </span>
          <span>
            <i className="br-ico flower">
              <Icon name="autocuidado" size={20} />
            </i>
            <em>Tus objetivos cumplidos lo hacen <strong>florecer</strong></em>
          </span>
        </div>
      </details>

      <section className="bonsai-stage">
        <Bonsai
          leaves={st.leaves}
          buds={isCurrent ? st.buds : 0}
          flowers={st.roundDays}
          season={seasonFor(eq, `${month}-15`)}
          pot={eq.pot}
          scene={eq.scene}
          extras={eq.extras}
        />
        <p className="bonsai-msg">{bonsaiMessage(st.leaves.length, st.buds)}</p>
        <p className="muted small">Crece solo con lo que marcas como hecho ✓.</p>
        {isCurrent && st.buds > 0 && <p className="muted small">Los puntitos son hojas que aún pueden crecer este mes.</p>}
        <button className="btn soft" onClick={() => setShop(true)}>
          🛍️ Decorar tu bonsái · {state.drops} 💧
        </button>
      </section>

      <div className="stats">
        <div className="stat">
          <strong>{st.leaves.length}</strong>
          <span>hojas</span>
        </div>
        <div className="stat">
          <strong>{st.roundDays}</strong>
          <span>flores · días completos</span>
        </div>
        <div className="stat">
          <strong>{state.drops}</strong>
          <span>gotas 💧</span>
        </div>
        <div className="stat">
          <strong>{streak(state, today)}</strong>
          <span>días seguidos</span>
        </div>
      </div>

      <section className="card area-balance">
        <div className="ab-head">
          <p className="h3">{scope === 'mes' ? 'Tu mes, por áreas' : `Tu ${month.slice(0, 4)}, por áreas`}</p>
          <div className="segmented two mini-seg">
            <button className={scope === 'mes' ? 'on' : ''} onClick={() => setScope('mes')}>
              Mes
            </button>
            <button className={scope === 'año' ? 'on' : ''} onClick={() => setScope('año')}>
              Año
            </button>
          </div>
        </div>
        <p className="bonsai-note">
          <Icon name="check" size={16} />
          <span>
            Aquí solo cuenta lo que <b>marcas como hecho</b>. Lo planificado (lo que ves en Proyectos y en Armonía) se suma cuando lo completas. La barra se llena hasta tu objetivo.
          </span>
        </p>
        <div className="balance">
          {AREA_IDS.filter((id) => id !== 'trabajo' || done[id] > 0).map((id) => {
            const a = AREAS[id];
            const t = state.areaTargets?.[id];
            const goal = t ? t.hours * 60 * scale : 0;
            const st = targetStatus(done[id], t, scale);
            const width = goal ? Math.min(100, (done[id] / goal) * 100) : (done[id] / maxDone) * 100;
            return (
              <div key={id} className={`balance-row ${st?.over ? 'over' : ''}`}>
                <span className="balance-label">
                  <i className="ab-dot" style={{ background: a.color }} /> {a.label}
                </span>
                <span className="balance-bar">
                  <span style={{ width: `${width}%`, background: st?.over ? '#E0574A' : a.color }} />
                </span>
                <span className="balance-val small">
                  {fmtDuration(done[id]) || '—'}
                  {goal ? <em> / {Math.round(goal / 60)} h</em> : null}
                </span>
              </div>
            );
          })}
          {AREA_IDS.every((id) => !done[id]) && <p className="muted small">Aún no has completado nada {scope === 'mes' ? 'este mes' : 'este año'}: las barras se irán llenando.</p>}
        </div>
        {scope === 'año' && (
          <div className="year-bars" aria-label="Horas hechas cada mes">
            {yearMonths.map((m) => (
              <button key={m.key} className={`yb ${m.key === month ? 'on' : ''}`} onClick={() => (setMonth(m.key), setScope('mes'))} disabled={m.key > monthKey(today)}>
                <span className="yb-bar">
                  <span style={{ height: `${(m.min / yearMax) * 100}%` }} />
                </span>
                <small>{m.label}</small>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <p className="h3">Logros</p>
        <p className="muted small">
          {state.seenAchievements.length} de {ACHIEVEMENTS.length} · cada logro regala gotas
        </p>
        <div className="achievements">
          {ACHIEVEMENTS.map((a) => {
            const got = state.seenAchievements.includes(a.id);
            return (
              <div key={a.id} className={`achievement ${got ? 'on' : ''}`} title={a.description}>
                <span className="ach-emoji">{got ? a.emoji : '🔒'}</span>
                <span className="ach-name">{a.name}</span>
                <span className="ach-desc">{a.description}</span>
              </div>
            );
          })}
        </div>
      </section>

      {recentJournal(state, today).length > 0 && (
        <section className="card">
          <p className="h3">📖 Tu diario de gratitud</p>
          <div className="journal-list">
            {recentJournal(state, today).map((j) => (
              <p key={j.date}>
                <span className="muted small">{fmtShort(j.date)}</span>
                <br />
                {j.text}
              </p>
            ))}
          </div>
        </section>
      )}

      {shop && (
        <Sheet title={`Decora tu bonsái · ${state.drops} 💧`} onClose={() => setShop(false)}>
          <p className="muted small">Gana gotas completando cosas, escribiendo en tu diario y con los logros.</p>
          {(['season', 'pot', 'scene', 'extras'] as Slot[]).map((slot) => (
            <div key={slot}>
              <p className="shop-title">{SLOT_TITLES[slot]}</p>
              <div className="shop-grid">
                {SHOP.filter((i) => i.slot === slot).map((i) => {
                  const mine = owns(state, i.id);
                  const on = slot === 'extras' ? eq.extras.includes(i.id) : eq[slot] === i.id;
                  return (
                    <button key={i.id} className={`shop-item ${on ? 'on' : ''} ${!mine && i.price > state.drops ? 'locked' : ''}`} onClick={() => onBuy(i.id)}>
                      <span className="shop-emoji">{i.emoji}</span>
                      <span className="shop-name">{i.name}</span>
                      <span className="shop-desc">{i.description}</span>
                      <span className="shop-price">{on ? (slot === 'extras' ? 'Puesto · quitar' : 'Puesto') : mine ? 'Poner' : `${i.price} 💧`}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </Sheet>
      )}
    </div>
  );
}
