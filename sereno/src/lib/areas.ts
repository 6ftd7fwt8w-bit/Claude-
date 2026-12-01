import type { AppState, LifeArea, AreaTarget } from '../types';
import { AREA_IDS, areaOf } from './areaOf';
import { AREA_COLOR } from './kinds';
import { baseFreeMinutes, plannedMinutes, workHours } from './scheduler';
import { addDays, monthEnd, todayKey } from './time';

export { AREA_IDS, areaOf };

export const AREAS: Record<LifeArea, { label: string; color: string; icon: string; hint: string }> = {
  trabajo: { label: 'Trabajo', color: AREA_COLOR.trabajo, icon: 'trabajo', hint: 'Tu jornada y lo del trabajo' },
  proyectos: { label: 'Proyectos', color: AREA_COLOR.proyectos, icon: 'proyectos', hint: 'Lo que construyes' },
  relaciones: { label: 'Relaciones', color: AREA_COLOR.relaciones, icon: 'familia', hint: 'Familia, pareja y amigos' },
  salud: { label: 'Salud', color: AREA_COLOR.salud, icon: 'bienestar', hint: 'Deporte y moverte' },
  cuidado: { label: 'Cuidado personal', color: AREA_COLOR.cuidado, icon: 'autocuidado', hint: 'Tiempo para ti: leer, descansar, mimarte' },
  ocio: { label: 'Ocio', color: AREA_COLOR.ocio, icon: 'aficiones', hint: 'Aficiones y retos' },
  banalidades: { label: 'Banalidades', color: AREA_COLOR.banalidades, icon: 'game', hint: 'Lo que haces porque sí' },
  basicos: { label: 'Cuidados básicos', color: AREA_COLOR.basicos, icon: 'basicos', hint: 'Comer, cenar, ducha, dormir: no cuentan en el reparto' },
  hogar: { label: 'Casa y gestiones', color: AREA_COLOR.hogar, icon: 'hogar', hint: 'Recados, casa, papeles' },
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
    const a = areaOf(tasks.get(s.taskId));
    if (a in out) out[a] += s.duration;
  }
  const p = state.profile;
  if (p) {
    const last = mode === 'done' ? (to < today ? to : addDays(today, -1)) : to;
    for (let d = from; d <= last; d = addDays(d, 1)) {
      const w = workHours(p, d);
      if (w) out.trabajo += w.end - w.start + (p.work2 ? Math.max(0, p.work2.end - p.work2.start) : 0);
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

/** Áreas que se reparten tu tiempo libre (el trabajo es una roca: no entra en el %) */
export const FREE_AREAS: LifeArea[] = ['proyectos', 'relaciones', 'salud', 'cuidado', 'ocio', 'banalidades', 'hogar'];

/** Preferencias de un toque: cómo repartir tu tiempo libre (en %) */
export const PRESETS: { id: string; label: string; icon: string; pct: Partial<Record<LifeArea, number>> }[] = [
  { id: 'equilibrio', label: 'Equilibrio', icon: 'balance', pct: { proyectos: 20, relaciones: 20, salud: 15, cuidado: 10, ocio: 15, banalidades: 10, hogar: 10 } },
  { id: 'social', label: 'Más vida social', icon: 'familia', pct: { relaciones: 35, salud: 15, cuidado: 10, proyectos: 10, ocio: 10, banalidades: 10, hogar: 10 } },
  { id: 'proyectos', label: 'Darle caña a mis proyectos', icon: 'proyectos', pct: { proyectos: 40, salud: 15, cuidado: 10, relaciones: 10, ocio: 5, banalidades: 10, hogar: 10 } },
  { id: 'salud', label: 'Cuidarme más', icon: 'bienestar', pct: { salud: 25, cuidado: 20, relaciones: 15, proyectos: 15, ocio: 5, banalidades: 10, hogar: 10 } },
  { id: 'disfrutar', label: 'Disfrutar más', icon: 'aficiones', pct: { ocio: 25, banalidades: 20, relaciones: 20, salud: 10, cuidado: 10, proyectos: 5, hogar: 10 } },
];

/** Tus obligaciones (rocas) de ese día, que tampoco son tiempo libre */
function rockMinutes(state: AppState, date: string): number {
  const rocks = new Set(state.tasks.filter((t) => t.role === 'obligacion').map((t) => t.id));
  return state.sessions.filter((x) => x.date === date && rocks.has(x.taskId)).reduce((a, x) => a + x.duration, 0);
}

/** Horas libres de un mes entero (después de trabajo, comidas, rutinas y rocas) */
export function monthFreeMinutes(state: AppState, month: string): number {
  const p = state.profile;
  if (!p) return 0;
  const [from, to] = monthRange(month);
  let total = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) total += Math.max(0, baseFreeMinutes(p, d) - rockMinutes(state, d));
  return total;
}

/** Horas libres que quedan este mes (sin nada planificado) desde hoy */
export function freeLeftThisMonth(state: AppState, today: string): number {
  const p = state.profile;
  if (!p) return 0;
  let total = 0;
  for (let d = today; d <= monthEnd(today); d = addDays(d, 1)) total += Math.max(0, baseFreeMinutes(p, d) - plannedMinutes(state.sessions, d));
  return total;
}

/** % de tiempo libre → objetivos/límites en horas al mes */
export function targetsFromPct(pct: Partial<Record<LifeArea, number>>, freeMinutes: number): Partial<Record<LifeArea, AreaTarget>> {
  const out: Partial<Record<LifeArea, AreaTarget>> = {};
  for (const a of FREE_AREAS) {
    const v = pct[a];
    if (!v) continue;
    out[a] = { hours: Math.max(1, Math.round(((v / 100) * freeMinutes) / 60)), kind: a === 'banalidades' ? 'max' : 'min', pct: v };
  }
  return out;
}
