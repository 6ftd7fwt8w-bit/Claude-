import type { AppState, LifeArea, AreaTarget } from '../types';
import { AREA_IDS, areaOf } from './areaOf';
import { workHours } from './scheduler';
import { addDays, monthEnd, todayKey } from './time';

export { AREA_IDS, areaOf };

export const AREAS: Record<LifeArea, { label: string; color: string; icon: string; hint: string }> = {
  trabajo: { label: 'Trabajo', color: '#5B6676', icon: 'trabajo', hint: 'Tu jornada y lo del trabajo' },
  proyectos: { label: 'Proyectos', color: '#6B8BE6', icon: 'proyectos', hint: 'Lo que construyes' },
  relaciones: { label: 'Relaciones', color: '#E8608A', icon: 'familia', hint: 'Familia, pareja y amigos' },
  salud: { label: 'Salud', color: '#4FB08A', icon: 'bienestar', hint: 'Deporte, descanso, cuidarte' },
  ocio: { label: 'Ocio', color: '#9C7AE2', icon: 'aficiones', hint: 'Aficiones y retos' },
  banalidades: { label: 'Banalidades', color: '#B58BE6', icon: 'game', hint: 'Lo que haces porque sí' },
  hogar: { label: 'Casa y gestiones', color: '#93B95E', icon: 'hogar', hint: 'Recados, casa, papeles' },
};

export type AreaMinutes = Record<LifeArea, number>;
const zero = (): AreaMinutes => Object.fromEntries(AREA_IDS.map((a) => [a, 0])) as AreaMinutes;

/**
 * Minutos por área entre dos fechas (incluidas).
 *  - 'done': lo hecho de verdad (y la jornada de trabajo de los días ya vividos).
 *  - 'plan': lo hecho + lo planificado (y la jornada de todos los días).
 */
export function areaMinutes(state: AppState, from: string, to: string, mode: 'done' | 'plan', today = todayKey()): AreaMinutes {
  const out = zero();
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  for (const s of state.sessions) {
    if (s.date < from || s.date > to) continue;
    if (mode === 'done' && s.status !== 'done') continue;
    out[areaOf(tasks.get(s.taskId))] += s.duration;
  }
  const p = state.profile;
  if (p) {
    const last = mode === 'done' ? (to < today ? to : addDays(today, -1)) : to;
    for (let d = from; d <= last; d = addDays(d, 1)) {
      const w = workHours(p, d);
      if (w) out.trabajo += w.end - w.start;
    }
  }
  return out;
}

export const monthRange = (month: string): [string, string] => [`${month}-01`, monthEnd(`${month}-01`)];
export const yearRange = (year: string): [string, string] => [`${year}-01-01`, `${year}-12-31`];

/** cómo va un área frente a su objetivo o límite */
export function targetStatus(minutes: number, target?: AreaTarget, scale = 1): { pct: number; over: boolean; text: string } | null {
  if (!target) return null;
  const goal = target.hours * 60 * scale;
  const pct = goal ? minutes / goal : 0;
  if (target.kind === 'max') {
    const over = minutes > goal;
    return { pct, over, text: over ? `te pasas ${Math.round((minutes - goal) / 60)} h del límite` : `límite ${Math.round(goal / 60)} h` };
  }
  return { pct, over: false, text: `objetivo ${Math.round(goal / 60)} h` };
}
