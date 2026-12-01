/** Monta la semana inicial con lo que la persona cuenta en la encuesta (rocas, retos y banalidades). */
import type { AppState, CategoryId, Profile } from '../types';
import { emptyState } from '../types';
import { addTask, type Ctx, type NewTaskInput } from './scheduler';

export interface Duty {
  title: string;
  days: number[];
  start: number;
  end: number;
  category: CategoryId;
  /** jornada partida: la segunda parte (p. ej. de 8 a 14 y de 16 a 20) */
  split?: { start: number; end: number };
  /** pausas dentro del trabajo (p. ej. de 11 a 11:30): ahí caben cosas cortas */
  breaks?: { start: number; end: number }[];
}

export const isWorkDuty = (t: string) => /trabaj|oficina|clases|estudi|universidad|instituto/i.test(t);

/** Perfil con las rocas que son horario (trabajo) y sin comidas duplicadas */
export function profileWithDuties(p: Profile, duties: Duty[]): Profile {
  const work = duties.find((d) => isWorkDuty(d.title));
  const eatsLunch = duties.some((d) => /comer|comida|almorz/i.test(d.title));
  const eatsDinner = duties.some((d) => /\bcena|cenar/i.test(d.title));
  // jornada partida: la comida va en el hueco entre las dos partes
  const second = work?.split && work.split.start > work.end ? work.split : undefined;
  const gap = second ? second.start - work!.end : 0;
  const lunch = second && gap >= 30 && !eatsLunch ? { lunch: work!.end, lunchDuration: Math.min(90, gap) } : {};
  return {
    ...p,
    works: !!work,
    ...(work
      ? {
          workDays: work.days,
          workStart: work.start,
          workEnd: work.end,
          work2: second,
          breaks: (work.breaks ?? []).filter((b) => b.end > b.start).map((b) => ({ start: b.start, duration: b.end - b.start })),
        }
      : { work2: undefined }),
    commute: 0,
    lunchDuration: eatsLunch ? 0 : p.lunchDuration,
    dinnerDuration: eatsDinner ? 0 : p.dinnerDuration,
    ...lunch,
  };
}

export function dutyTasks(duties: Duty[]): NewTaskInput[] {
  const work = duties.find((d) => isWorkDuty(d.title));
  return duties
    .filter((d) => d !== work)
    .flatMap((d) => (d.split && d.split.end > d.split.start ? [d, { ...d, start: d.split.start, end: d.split.end, split: undefined }] : [d]))
    .map((d) => ({
      title: d.title,
      category: d.category,
      kind: 'habito',
      // si acaba pasada la medianoche (turno de noche), la contamos hasta las 24:00
      totalMinutes: Math.max(10, d.end > d.start ? d.end - d.start : 1440 - d.start),
      timesPerWeek: d.days.length,
      days: d.days,
      fixedStart: d.start,
      routine: true,
      role: 'obligacion',
    }));
}

/** Coloca todo: primero las rocas, luego lo recurrente y por último los proyectos en los huecos */
export function buildPlan(base: AppState | null, p: Profile, tasks: NewTaskInput[], ctx: Ctx): AppState {
  let st: AppState = { ...(base ?? emptyState()), profile: { ...p, createdAt: ctx.today }, lastOpen: ctx.today };
  const order = (t: NewTaskInput) => (t.role === 'obligacion' ? 0 : t.kind === 'habito' ? 1 : 2);
  for (const t of [...tasks].sort((a, b) => order(a) - order(b))) st = addTask(st, t, ctx).state;
  return st;
}
