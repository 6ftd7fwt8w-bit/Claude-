import type { CSSProperties } from 'react';
import type { AppState } from '../types';
import { monthStats } from '../lib/stats';
import { seasonFor } from '../lib/rewards';
import { valueProgress } from '../lib/values';
import { monthKey } from '../lib/time';
import { Bonsai } from './Bonsai';
import { CatIcon, Icon } from './Icons';

export type YouSub = 'bonsai' | 'valores' | 'objetivos';

/** «Tú»: tres tarjetas grandes y visuales. Tocas una y entras. */
export function YouView({ state, today, onOpen, onQuiz }: { state: AppState; today: string; onOpen: (s: YouSub) => void; onQuiz: () => void }) {
  const st = monthStats(state, monthKey(today));
  const values = valueProgress(state, today);
  const active = state.tasks.filter((t) => !t.archived && !t.valueBlock && !t.coach && t.kind !== 'evento');
  const projects = active.filter((t) => t.kind === 'flexible' && (t.isProject ?? t.totalMinutes > 60));
  const habits = active.filter((t) => t.kind === 'habito');
  return (
    <div className="view you">
      <header>
        <p className="eyebrow">Tu progreso</p>
        <h1>{state.profile?.name || 'Tú'}</h1>
      </header>

      <button className="you-persona" onClick={onQuiz}>
        <span className="persona-mini-icon">
          <Icon name="spark" size={20} />
        </span>
        <span className="grow">
          {state.persona ? (
            <>
              <small>Tu perfil</small>
              <strong>{state.persona.name}</strong>
            </>
          ) : (
            <>
              <strong>Descubre tu perfil</strong>
              <small>6 preguntas · ajusto tu plan a ti</small>
            </>
          )}
        </span>
        <span className="qi-go">›</span>
      </button>

      <button className="you-card bonsai" onClick={() => onOpen('bonsai')}>
        <span className="you-bonsai">
          <Bonsai leaves={st.leaves} buds={st.buds} flowers={st.roundDays} size={130} season={seasonFor(state.equipped, today)} pot={state.equipped.pot} />
        </span>
        <span className="grow">
          <strong>Tu bonsái</strong>
          <small>Crece con cada cosa que haces</small>
          <span className="you-big">
            {st.leaves.length} <small>hojas este mes</small>
          </span>
        </span>
        <span className="qi-go">›</span>
      </button>

      <button className="you-card" onClick={() => onOpen('valores')}>
        <span className="you-icons">
          {values.slice(0, 4).map((v) => (
            <span key={v.goal.area} className="you-ring" style={{ '--cat': v.color, '--p': Math.min(1, v.done / Math.max(1, v.target)) } as CSSProperties}>
              <CatIcon cat={v.goal.area} size={30} />
            </span>
          ))}
        </span>
        <span className="grow">
          <strong>Lo que te importa</strong>
          <small>Cuánto tiempo le das a cada cosa</small>
        </span>
        <span className="qi-go">›</span>
      </button>

      <button className="you-card" onClick={() => onOpen('objetivos')}>
        <span className="you-icons">
          {[...projects, ...habits].slice(0, 4).map((t) => (
            <CatIcon key={t.id} cat={t.category} title={t.title} size={34} />
          ))}
        </span>
        <span className="grow">
          <strong>Tus proyectos y hábitos</strong>
          <small>
            {projects.length} {projects.length === 1 ? 'proyecto' : 'proyectos'} · {habits.length} {habits.length === 1 ? 'hábito' : 'hábitos'}
          </small>
        </span>
        <span className="qi-go">›</span>
      </button>
    </div>
  );
}
