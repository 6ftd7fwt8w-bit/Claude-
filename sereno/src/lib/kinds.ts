/**
 * Tipos de cosas y sus colores:
 *  - Rocas: tus obligaciones inamovibles (gris piedra, cada una con su tono).
 *  - Proyectos con plazo: de verde a rojo según el margen que queda y cuántas veces se han aplazado.
 *  - Aspiraciones recurrentes: azul. Banalidades: morado. Lo demás: el color de su categoría.
 */
import type { AppState, Task } from '../types';
import { catById, type LifeArea } from '../types';
import { areaOf } from './areaOf';
/** colores de las áreas (los mismos que en Armonía) */
export const AREA_COLOR: Record<LifeArea, string> = {
  trabajo: '#8E8072',
  proyectos: '#5B7FD6',
  relaciones: '#E07A9B',
  salud: '#4DAA7F',
  cuidado: '#3FA3B5',
  ocio: '#9478D6',
  banalidades: '#E8975A',
  hogar: '#C9A43F',
  basicos: '#9AA3B2',
};
/** los proyectos, siempre del mismo azul; su urgencia va en un punto de color */
export const PROJECT_COLOR = AREA_COLOR.proyectos;
import { doneMinutes, firstPlanned, replanMissing, postponeSession, type Ctx, type Result } from './scheduler';
import { diffDays, fmtDuration } from './time';

export type Urgency = 'verde' | 'amarillo' | 'naranja' | 'rojo';
export const URGENCY_COLOR: Record<Urgency, string> = { verde: '#3FAE7E', amarillo: '#E8B23A', naranja: '#EE8A3C', rojo: '#E0574A' };
export const URGENCY_TEXT: Record<Urgency, string> = {
  verde: 'Vas sobrado: hay margen de sobra',
  amarillo: 'Va bien, pero no lo dejes dormir',
  naranja: 'Se acerca la fecha: esta semana toca darle caña',
  rojo: 'Esto ya no aguanta más aplazamientos',
};
export const ROCK_COLORS = ['#6E7B8B', '#8C7A68', '#5E7A72', '#7C6F8E', '#8B6B6B', '#6A8199'];
export const WORK_COLOR = '#8E8072'; // el color del área Trabajo
export const ASPIRATION_COLOR = '#3E8FC0';
export const BANAL_COLOR = '#9C6ADE';

const LEVELS: Urgency[] = ['verde', 'amarillo', 'naranja', 'rojo'];

export const isProjectTask = (t: Task) => t.kind === 'flexible' && (t.isProject || !!t.deadline || t.totalMinutes > 60);

/** Cómo de urgente va un proyecto (con plazo o aplazado muchas veces) */
export function urgencyOf(state: AppState, t: Task, today: string): { level: Urgency; text: string; pct: number } {
  const done = doneMinutes(state, t.id);
  const pct = Math.min(1, done / Math.max(1, t.totalMinutes));
  const remaining = Math.max(0, t.totalMinutes - done);
  if (remaining <= 0) return { level: 'verde', text: '¡Terminado! Eres una máquina', pct };
  let lvl = 0;
  if (t.deadline) {
    const daysLeft = Math.max(1, diffDays(today, t.deadline) + 1);
    const perDay = remaining / daysLeft;
    lvl = perDay <= 20 ? 0 : perDay <= 45 ? 1 : perDay <= 90 ? 2 : 3;
    if ((state.unplaced[t.id] ?? 0) > 0) lvl = 3;
  }
  lvl += Math.floor((t.postponed ?? 0) / 2);
  // si no le haces caso en dos semanas, también sube
  const last = state.sessions.filter((x) => x.taskId === t.id && x.status === 'done').map((x) => x.date).sort().pop();
  if (diffDays(last ?? t.createdAt, today) > 14) lvl += 1;
  const level = LEVELS[Math.min(3, lvl)];
  const extra = t.postponed ? ` (aplazado ${t.postponed} ${t.postponed === 1 ? 'vez' : 'veces'})` : '';
  return { level, text: URGENCY_TEXT[level] + extra, pct };
}

/** El color de cada cosa según su tipo */
/** Color de una tarea: el de su categoría (igual en todas partes). Solo los proyectos van con su semáforo. */
export function colorOf(state: AppState, t: Task | undefined, today: string): string {
  if (!t) return '#8797AD';
  if (isProjectTask(t)) return PROJECT_COLOR;
  void state;
  void today;
  // el mismo color que su área en Armonía (salud, relaciones, ocio…)
  return AREA_COLOR[areaOf(t)] ?? catById(t.category).color;
}

/**
 * Aplazar preguntando cuánto has avanzado: lo avanzado cuenta (y se celebra), lo que falta se recoloca.
 * `fraction`: 0 (nada), 0.25, 0.5, 0.75…
 */
export function postponeWithProgress(state: AppState, id: string, fraction: number, ctx: Ctx): Result {
  const s0 = state.sessions.find((x) => x.id === id);
  const task = s0 && state.tasks.find((t) => t.id === s0.taskId);
  if (!s0 || !task) return { state };
  const bump = (st: AppState): AppState => ({ ...st, tasks: st.tasks.map((t) => (t.id === task.id ? { ...t, postponed: (t.postponed ?? 0) + 1 } : t)) });
  if (fraction <= 0 || task.kind !== 'flexible') {
    const r = postponeSession(state, id, ctx);
    return { state: bump(r.state), message: r.message };
  }
  const doneMin = Math.max(5, Math.round((s0.duration * fraction) / 5) * 5);
  let s: AppState = {
    ...state,
    sessions: state.sessions.map((x) => (x.id === id ? { ...x, duration: doneMin, status: 'done', completedAt: ctx.today } : x)),
  };
  s = replanMissing(s, task.id, ctx.today, ctx);
  s = bump(s);
  const pctNow = Math.round((doneMinutes(s, task.id) / Math.max(1, task.totalMinutes)) * 100);
  const gained = Math.max(1, Math.round((doneMin / Math.max(1, task.totalMinutes)) * 100));
  const next = firstPlanned(s, task.id, ctx.today);
  return {
    state: s,
    message: `¡Bien ahí! +${gained} % en «${task.title}» (llevas un ${pctNow} %). Los ${fmtDuration(s0.duration - doneMin)} que faltan los dejo para ${next ? 'la próxima' : 'cuando haya hueco'}.`,
  };
}

/**
 * «¿Cuánto tiempo le has dedicado?»: apunta los minutos reales de una sesión.
 *  - 0 minutos: no ha podido ser → se recoloca (y cuenta como aplazada).
 *  - Proyectos: lo hecho suma al progreso y lo que falte (o sobre) se reparte en las próximas.
 *  - Hábitos y lo demás: cuenta como hecho con el tiempo real.
 */
export function logProgress(state: AppState, id: string, minutes: number, ctx: Ctx): Result {
  const s0 = state.sessions.find((x) => x.id === id);
  const task = s0 && state.tasks.find((t) => t.id === s0.taskId);
  if (!s0 || !task) return { state };
  if (minutes <= 0) return postponeWithProgress(state, id, 0, ctx);
  const doneMin = Math.max(5, Math.round(minutes / 5) * 5);
  const gained = 1 + Math.floor(doneMin / 30);
  let s: AppState = {
    ...state,
    drops: state.drops + gained,
    sessions: state.sessions.map((x) => (x.id === id ? { ...x, duration: doneMin, status: 'done' as const, completedAt: new Date().toISOString() } : x)),
  };
  if (task.kind !== 'flexible') {
    return {
      state: s,
      message:
        doneMin >= s0.duration
          ? `Apuntado: ${fmtDuration(doneMin)} en «${task.title}». +${gained} ${gained === 1 ? 'gota' : 'gotas'}`
          : `Apuntado: ${fmtDuration(doneMin)} en «${task.title}». Algo es muchísimo más que nada. +${gained} ${gained === 1 ? 'gota' : 'gotas'}`,
    };
  }
  // proyecto: se recalcula lo que queda (fuera lo futuro sin fijar y se vuelve a repartir)
  s = { ...s, sessions: s.sessions.filter((x) => !(x.taskId === task.id && x.status === 'planned' && !x.pinned && x.date >= ctx.today)) };
  const total = doneMinutes(s, task.id);
  if (total >= task.totalMinutes) {
    const unplaced = { ...s.unplaced };
    delete unplaced[task.id];
    s = { ...s, sessions: s.sessions.filter((x) => !(x.taskId === task.id && x.status === 'planned')), unplaced };
    return { state: s, message: `✦ ¡Has terminado «${task.title}»! +${gained} gotas` };
  }
  s = replanMissing(s, task.id, ctx.today, ctx);
  if (doneMin < s0.duration) s = { ...s, tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, postponed: (t.postponed ?? 0) + 1 } : t)) };
  const pctNow = Math.round((total / Math.max(1, task.totalMinutes)) * 100);
  const gainedPct = Math.max(1, Math.round((doneMin / Math.max(1, task.totalMinutes)) * 100));
  return {
    state: s,
    message:
      doneMin < s0.duration
        ? `¡Bien ahí! +${gainedPct} % en «${task.title}» (llevas un ${pctNow} %). Lo que falta lo coloco en la próxima.`
        : `¡Hecho! +${gainedPct} % en «${task.title}»: ya llevas un ${pctNow} %.`,
  };
}
