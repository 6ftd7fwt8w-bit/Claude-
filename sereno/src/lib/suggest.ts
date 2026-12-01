/**
 * Qué te vendría bien en un hueco libre: lo que llevas más tiempo sin hacer,
 * los proyectos parados y lo que tu armonía pide (áreas por debajo de tu reparto).
 */
import type { AppState, Task } from '../types';
import { AREAS, areaMinutes, areaOf, monthRange } from './areas';
import { diffDays } from './time';

export interface Suggestion {
  task: Task;
  /** por qué te lo sugiero, en pocas palabras */
  reason: string;
  score: number;
  /** % hecho esta semana (para ordenar «tus cosas») */
  weekPct: number;
}

export function suggestionsFor(state: AppState, today: string): Suggestion[] {
  const [from, to] = monthRange(today.slice(0, 7));
  const plan = areaMinutes(state, from, to, 'plan', today);
  const ws = mondayOf(today);
  return state.tasks
    .filter((t) => !t.archived && !t.coach && !t.valueBlock && t.kind !== 'evento' && t.role !== 'obligacion' && !t.routine && t.category !== 'basicos')
    .map((t) => {
      const done = state.sessions.filter((x) => x.taskId === t.id && x.status === 'done');
      const last = done.reduce((m, x) => (x.date > m ? x.date : m), '');
      const days = diffDays(last || t.createdAt || today, today);
      const area = areaOf(t);
      const target = state.areaTargets?.[area];
      const deficit = target && target.kind !== 'max' ? Math.max(0, 1 - plan[area] / Math.max(1, target.hours * 60)) : 0;
      const weekTarget = t.kind === 'flexible' ? Math.max(1, t.perWeek ?? 3) : t.timesPerMonth ? Math.max(1, Math.round(t.timesPerMonth / 4)) : (t.timesPerWeek ?? 1);
      const weekDone = done.filter((x) => x.date >= ws).length;
      const reason =
        t.kind === 'flexible' && days >= 7
          ? `Parado desde hace ${days} días`
          : deficit >= 0.3
            ? `Tu armonía pide más ${AREAS[area].label.toLowerCase()}`
            : last && days >= 4
              ? `Hace ${days} días que no`
              : !last
                ? 'Aún no has empezado'
                : 'Te toca';
      return { task: t, reason, score: days + deficit * 20 + (t.role === 'banalidad' ? -3 : 0), weekPct: Math.min(1, weekDone / weekTarget) };
    })
    .sort((a, b) => b.score - a.score);
}

function mondayOf(d: string): string {
  const dt = new Date(`${d}T12:00`);
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}
