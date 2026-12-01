/**
 * Planificador de Sereno.
 *
 * Idea: cada día tiene un "tiempo libre base" (lo que queda tras dormir, rutina de
 * mañana, trabajo + desplazamiento, comidas y el tiempo de desconexión antes de
 * dormir). De ese tiempo libre solo usamos una parte, según la energía del día:
 * es la "capacidad". Las tareas flexibles se trocean en sesiones y se reparten
 * entre hoy y su deadline, priorizando los días con más capacidad sobrante.
 *
 * Todas las funciones son puras: reciben un AppState y devuelven uno nuevo.
 */
import { areaOf } from './areaOf';
import { TASK_COLORS, type AppState, type AreaTarget, type LifeArea, type DayOverride, type DayRecord, type Profile, type Session, type Task, type TimeOfDay, type WorkBreak, type WorkHours } from '../types';
import { addDays, ceilTo, fmtDuration, fmtRelative, fmtTo, minToHm, monthEnd, rangeDays, weekStart, weekday } from './time';

export interface Ctx {
  today: string;
  now: number; // minutos desde las 00:00
}

export interface Interval {
  start: number;
  end: number;
}

export interface Result {
  state: AppState;
  message?: string;
}

export const STEP = 15; // las sesiones empiezan en múltiplos de 15 min
export const BUFFER = 10; // respiro entre una cosa y otra
export const NO_DEADLINE_HORIZON = 13; // días para repartir lo que no tiene fecha
export const GREEN = 0.55; // hasta este % de la capacidad, el día es "tranquilo"

let idCounter = 0;
export function uid(): string {
  idCounter += 1;
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${idCounter}`;
}

// ---------------------------------------------------------------- tiempo libre

export function bedEff(p: Profile): number {
  // si se acuesta después de medianoche, el día "acaba" a las 24:00
  return p.bed <= p.wake ? 1440 : p.bed;
}

/** hora de acostarse contada desde las 00:00 del día (01:30 → 25:30) */
export function bedAbs(p: Profile): number {
  return p.bed <= p.wake ? p.bed + 1440 : p.bed;
}

/** cuándo empieza la desconexión (puede ser > 24:00 si te acuestas muy tarde) */
export function relaxStart(p: Profile): number {
  return bedAbs(p) - p.relaxMinutes;
}

export function isWorkDay(p: Profile, date: string): boolean {
  return p.works && p.workDays.includes(weekday(date));
}

/** horario de trabajo de ese día (o null si no se trabaja) */
export function workHours(p: Profile, date: string): WorkHours | null {
  const ov = p.dayOverrides?.[date];
  if (ov?.noWork) return null;
  const usual = p.workByDay?.[weekday(date)] ?? { start: p.workStart, end: p.workEnd };
  if (ov && (ov.workStart != null || ov.workEnd != null)) return { start: ov.workStart ?? usual.start, end: ov.workEnd ?? usual.end };
  if (!isWorkDay(p, date)) return null;
  return usual;
}

/** comida y cena de ese día (con los cambios de ese día, si los hay) */
export function mealsFor(p: Profile, date: string): { lunch: Interval; dinner: Interval } {
  const ov = p.dayOverrides?.[date] ?? {};
  const l = ov.lunch ?? p.lunch;
  const d = ov.dinner ?? p.dinner;
  return {
    lunch: { start: l, end: l + (ov.lunchDuration ?? p.lunchDuration) },
    dinner: { start: d, end: d + (ov.dinnerDuration ?? p.dinnerDuration) },
  };
}

export function isRemote(p: Profile, date: string): boolean {
  return (p.remoteDays ?? []).includes(weekday(date));
}

/** pausas de ese día: las elegidas para ese día o, si trabaja, las habituales */
export function breaksFor(p: Profile, date: string): WorkBreak[] {
  return p.breaksOn?.[date] ?? (isWorkDay(p, date) ? (p.breaks ?? []) : []);
}

export function baseBusy(p: Profile, date: string): Interval[] {
  const busy: Interval[] = [{ start: 0, end: p.wake + p.morningRoutine }];
  const w = workHours(p, date);
  if (w) {
    const commute = isRemote(p, date) ? 0 : p.commute;
    const work = { start: w.start - commute, end: w.end + commute };
    // las pausas abren pequeños huecos dentro de la jornada
    const gaps = breaksFor(p, date).map((b) => ({ start: b.start, end: b.start + b.duration }));
    busy.push(...complement(gaps, work.start, work.end));
    // jornada partida: la segunda parte también es roca
    if (p.work2 && p.work2.end > p.work2.start) busy.push({ start: p.work2.start, end: p.work2.end + commute });
  }
  const meals = mealsFor(p, date);
  busy.push(meals.lunch, meals.dinner);
  busy.push({ start: Math.min(1440, Math.max(0, relaxStart(p))), end: 1440 });
  return busy;
}

export function complement(busy: Interval[], from = 0, to = 1440): Interval[] {
  const sorted = busy
    .map((b) => ({ start: Math.max(from, b.start), end: Math.min(to, b.end) }))
    .filter((b) => b.end > b.start)
    .sort((a, b) => a.start - b.start);
  const free: Interval[] = [];
  let cursor = from;
  for (const b of sorted) {
    if (b.start > cursor) free.push({ start: cursor, end: b.start });
    cursor = Math.max(cursor, b.end);
  }
  if (cursor < to) free.push({ start: cursor, end: to });
  return free;
}

export function baseFreeMinutes(p: Profile, date: string): number {
  return complement(baseBusy(p, date)).reduce((acc, i) => acc + (i.end - i.start), 0);
}

export function energyFor(state: AppState, date: string): number {
  return state.energy[date] ?? state.profile?.defaultEnergy ?? 60;
}

/** con energía normal (60 % o más) se puede usar casi todo el tiempo libre; con menos, se aligera */
export function energyFactor(energy: number): number {
  const e = Math.max(10, Math.min(100, energy));
  return e >= 60 ? 1 : e / 60;
}

/** lo que queda libre de verdad cada día, pase lo que pase (para respirar entre cosas) */
export const FREE_RESERVE = 30;

export function capacity(state: AppState, date: string): number {
  const p = state.profile;
  if (!p) return 0;
  let c = Math.max(0, baseFreeMinutes(p, date) * energyFactor(energyFor(state, date)) - FREE_RESERVE);
  if (p.gentleWeekends && !isWorkDay(p, date)) c *= 0.75;
  return Math.round(c);
}

export function sessionsOn(sessions: Session[], date: string): Session[] {
  return sessions.filter((s) => s.date === date).sort((a, b) => a.start - b.start);
}

export function plannedMinutes(sessions: Session[], date: string): number {
  // lo de trabajo dentro del horario laboral no ocupa tu tiempo libre
  return sessions.reduce((acc, s) => (s.date === date && !s.inWork ? acc + s.duration : acc), 0);
}

const FOCUS_CATS: Task['category'][] = ['proyectos', 'trabajo'];

/** ¿se planifica dentro del horario laboral? (modo autónomo) */
export function inWorkMode(p: Profile, task: Task): boolean {
  return !!p.planWork && task.category === 'trabajo' && task.kind !== 'evento';
}

/** franja permitida ese día para lo que pide foco el fin de semana (si se eligió una franja) */
function weekendRange(p: Profile, task: Task, date: string): Interval | null {
  if (p.weekendFocus !== 'franja' || task.allowWeekend || !FOCUS_CATS.includes(task.category) || task.kind !== 'flexible') return null;
  const slots = (p.weekendSlots ?? []).filter((s) => s.day === weekday(date));
  if (!slots.length) return null;
  return { start: Math.min(...slots.map((s) => TIME_RANGES[s.part].start)), end: Math.max(...slots.map((s) => TIME_RANGES[s.part].end)) };
}

/** huecos dentro del horario laboral de ese día (para el modo autónomo) */
function workWindows(p: Profile, date: string, sessions: Session[], notBefore: number): Interval[] {
  const w = workHours(p, date);
  if (!w) return [];
  const busy = [
    ...breaksFor(p, date).map((b) => ({ start: b.start, end: b.start + b.duration })),
    ...sessionsOn(sessions, date).map((s) => ({ start: s.start - 5, end: s.start + s.duration + 5 })),
    { start: 0, end: notBefore },
  ];
  return complement(busy, w.start, w.end);
}

export type Level = 'libre' | 'verde' | 'naranja' | 'rojo';

export interface DayLoad {
  planned: number;
  capacity: number;
  ratio: number;
  level: Level;
}

export function dayLoad(state: AppState, date: string): DayLoad {
  const planned = plannedMinutes(state.sessions, date);
  const cap = capacity(state, date);
  const ratio = planned / Math.max(cap, 1);
  let level: Level = 'rojo';
  if (planned === 0) level = 'libre';
  else if (ratio <= GREEN + 0.001) level = 'verde';
  else if (ratio <= 0.9) level = 'naranja';
  return { planned, capacity: cap, ratio, level };
}

// ---------------------------------------------------------------- huecos

function notBeforeFor(date: string, ctx: Ctx): number {
  return date === ctx.today ? ceilTo(ctx.now + 5, STEP) : 0;
}

export function freeWindows(p: Profile, date: string, sessions: Session[], notBefore = 0): Interval[] {
  const busy = [
    ...baseBusy(p, date),
    ...sessionsOn(sessions, date).map((s) => ({ start: s.start - BUFFER, end: s.start + s.duration + BUFFER })),
  ];
  if (notBefore > 0) busy.push({ start: 0, end: notBefore });
  return complement(busy);
}

export const TIME_RANGES: Record<TimeOfDay, Interval> = {
  manana: { start: 0, end: 14 * 60 },
  tarde: { start: 14 * 60, end: 20 * 60 + 30 },
  noche: { start: 19 * 60, end: 1440 },
  cualquiera: { start: 0, end: 1440 },
};

export function findSlot(
  p: Profile,
  date: string,
  sessions: Session[],
  duration: number,
  notBefore = 0,
  preferLate = false,
  range: Interval = TIME_RANGES.cualquiera,
): number | null {
  const windows = freeWindows(p, date, sessions, notBefore)
    .map((w) => ({ start: Math.max(w.start, range.start), end: Math.min(w.end, range.end) }))
    .filter((w) => w.end > w.start);
  const ordered = preferLate ? [...windows].reverse() : windows;
  // primero, con aire: que no quede pegada a otra tarea tuya (antes o después)
  const mine = sessions.filter((x) => x.date === date);
  const touches = (m: number, side: 'end' | 'start') => mine.some((x) => Math.abs((side === 'end' ? x.start + x.duration : x.start) - m) <= BUFFER + 5);
  for (const w of ordered) {
    const a = touches(w.start, 'end') ? COMFY_GAP : 0;
    const b = touches(w.end, 'start') ? COMFY_GAP : 0;
    const s = ceilTo(w.start + a, STEP);
    if (s + duration <= w.end - b) return s;
  }
  for (const w of ordered) {
    const s = ceilTo(w.start, STEP);
    if (s + duration <= w.end) return s;
  }
  return null;
}

/** margen cómodo entre una cosa y otra cuando hay sitio de sobra */
const COMFY_GAP = 20;
/** el deporte, que no sea a última hora (cuesta dormir después) */
const SPORTY = /cinta|correr|running|gym|gimnas|deporte|entren|nadar|natación|bici|pilates|crossfit|pesas|spinning|ejercicio|abdominal|zumba|boxeo/i;
const SPORT_LATEST = 21 * 60 + 30;

export function splitChunks(total: number, size: number): number[] {
  const sz = Math.max(15, size);
  const n = Math.floor(total / sz);
  const rest = total - n * sz;
  const arr: number[] = Array(n).fill(sz);
  if (rest > 0) {
    if (rest < 20 && arr.length) arr[arr.length - 1] += rest;
    else arr.push(rest);
  }
  return arr;
}

const WEEKEND = [0, 6];

/** ¿puede ir esta tarea este día? (entre semana / fin de semana / proyectos en finde) */
export function dayAllowed(p: Profile, task: Task, date: string): boolean {
  const weekend = WEEKEND.includes(weekday(date));
  // días marcados (L, X, V…): solo esos días, sea proyecto o algo que se repite
  if (task.days?.length) return task.days.includes(weekday(date));
  if (task.dayType === 'weekdays') return !weekend;
  if (task.dayType === 'weekends') return weekend;
  const focus = task.kind === 'flexible' && (task.category === 'proyectos' || task.category === 'trabajo');
  if (weekend && p.weekendFocus === 'no' && !task.allowWeekend && focus) return false;
  if (weekend && p.weekendFocus === 'franja' && !task.allowWeekend && focus) {
    return (p.weekendSlots ?? []).some((s) => s.day === weekday(date));
  }
  return true;
}

/** la vida social y el autocuidado, por la tarde; los proyectos, cuando mejor te concentras */
export function prefersLate(p: Profile, task: Task): boolean {
  if (task.timeOfDay === 'tarde' || task.timeOfDay === 'noche') return true;
  if (task.timeOfDay === 'manana') return false;
  if (task.category === 'social' || task.category === 'autocuidado') return true;
  // el ocio y las banalidades, como premio después del esfuerzo
  if (task.role === 'banalidad' || task.category === 'aficiones') return true;
  if (task.category === 'proyectos' || task.category === 'trabajo') return p.chronotype === 'noche';
  return false;
}

interface PlaceResult {
  sessions: Session[];
  placed: Session[];
  unplaced: number;
}

/** Coloca trozos de una tarea en los días dados, buscando equilibrio. */
export function placeChunks(
  state: AppState,
  task: Task,
  chunks: number[],
  days: string[],
  ctx: Ctx,
  maxPerDay?: number,
): PlaceResult {
  const p = state.profile;
  let sessions = state.sessions.slice();
  const placed: Session[] = [];
  let unplaced = 0;
  if (!p || days.length === 0) return { sessions, placed, unplaced: chunks.reduce((a, b) => a + b, 0) };
  // entre semana / fin de semana (si no queda ningún día válido antes de la fecha, se usan todos)
  const allowed = days.filter((d) => dayAllowed(p, task, d));
  if (allowed.length) days = allowed;

  // modo autónomo: el trabajo va dentro del horario laboral, por orden, sin gastar tiempo libre
  if (inWorkMode(p, task)) {
    for (const chunk of chunks) {
      let s: Session | null = null;
      for (const d of days) {
        const nb = notBeforeFor(d, ctx);
        const win = workWindows(p, d, sessions, nb).find((w) => ceilTo(w.start, STEP) + chunk <= w.end);
        if (win) {
          s = { id: uid(), taskId: task.id, date: d, start: ceilTo(win.start, STEP), duration: chunk, status: 'planned', inWork: true };
          break;
        }
      }
      if (s) {
        sessions = [...sessions, s];
        placed.push(s);
      } else unplaced += chunk;
    }
    return { sessions, placed, unplaced };
  }
  const preferLate = prefersLate(p, task);
  const taskById = new Map(state.tasks.map((t) => [t.id, t]));
  const myArea = areaOf(task);
  // el ocio sin culpa, repartido: como mucho uno al día si se puede
  const areaWeight = myArea === 'banalidades' || myArea === 'ocio' ? 6 : 2;
  const baseRange = TIME_RANGES[task.timeOfDay ?? 'cualquiera'];
  const range = {
    start: task.after != null ? Math.max(baseRange.start, task.after) : baseRange.start,
    end: Math.min(task.before ?? baseRange.end, baseRange.end, task.before == null && SPORTY.test(task.title) ? SPORT_LATEST : 1440),
  };

  for (const chunk of chunks) {
    const scored = days
      .map((d, i) => {
        const load = plannedMinutes(sessions, d);
        const cap = capacity({ ...state, sessions }, d);
        const same = sessions.filter((s) => s.taskId === task.id && s.date === d).length;
        // cuántas cosas de la misma área hay ya ese día (para no llenar un día de lo mismo)
        const sameArea = sessions.filter((s) => s.date === d && s.taskId !== task.id && areaOf(taskById.get(s.taskId)) === myArea).length;
        // que no caiga días seguidos: mejor repartido por la semana
        const adj = sessions.filter((s) => s.taskId === task.id && (s.date === addDays(d, -1) || s.date === addDays(d, 1))).length;
        return {
          d,
          i,
          sameArea,
          adj,
          rem: cap - load,
          green: cap * GREEN - load, // margen antes de que el día deje de ser "tranquilo"
          same,
          ratio: (load + chunk) / Math.max(cap, 1),
        };
      })
      .filter((x) => maxPerDay == null || x.same < maxPerDay);

    const tryDays = (list: typeof scored): Session | null => {
      for (const x of list) {
        // a hora fija: esa hora, aunque coincida con otra cosa (lo ha decidido la persona)
        const start =
          task.fixedStart != null
            ? task.role === 'obligacion' || task.fixedStart >= notBeforeFor(x.d, ctx)
              ? task.fixedStart
              : null
            : findSlot(p, x.d, sessions, chunk, notBeforeFor(x.d, ctx), preferLate, weekendRange(p, task, x.d) ?? range);
        if (start != null) {
          return { id: uid(), taskId: task.id, date: x.d, start, duration: chunk, status: 'planned', ...(task.fixedStart != null ? { pinned: true } : {}) };
        }
      }
      return null;
    };

    // 1º: el día más cercano donde cabe y el día sigue siendo "verde" (empezar pronto, sin agobio)
    let s = tryDays(
      scored.filter((x) => x.green >= chunk).sort((a, b) => a.i + a.same * 3 + a.adj * 3 + a.sameArea * areaWeight - (b.i + b.same * 3 + b.adj * 3 + b.sameArea * areaWeight)),
    );
    // 2º: donde quepa sin pasarse de la capacidad, el que más hueco tenga
    if (!s) s = tryDays(scored.filter((x) => x.rem >= chunk).sort((a, b) => b.rem - b.same * 120 - b.adj * 90 - b.sameArea * 60 - (a.rem - a.same * 120 - a.adj * 90 - a.sameArea * 60)));
    // 3º: si no cabe, el día menos cargado que tenga un hueco (el día se pondrá naranja/rojo)
    if (!s) s = tryDays([...scored].sort((a, b) => a.ratio - b.ratio || a.i - b.i));

    if (s) {
      sessions = [...sessions, s];
      placed.push(s);
    } else {
      unplaced += chunk;
    }
  }
  return { sessions, placed, unplaced };
}

// ---------------------------------------------------------------- tareas

export function doneMinutes(state: AppState, taskId: string): number {
  return state.sessions.reduce((a, s) => (s.taskId === taskId && s.status === 'done' ? a + s.duration : a), 0);
}

function flexibleWindow(task: Task, from: string): string[] {
  if (task.startDate && task.startDate > from) from = task.startDate;
  let last = addDays(from, task.isProject ? ROLLING_WEEKS * 7 - 1 : NO_DEADLINE_HORIZON);
  if (task.deadline) last = task.deadline >= from ? task.deadline : from;
  return rangeDays(from, last);
}

/** proyectos sin fecha: se planifican las próximas semanas a su ritmo; el resto, más adelante (no es un problema) */
export const ROLLING_WEEKS = 4;
export const DEFAULT_PER_WEEK = 3;

/** Planifica los minutos que le falten a una tarea flexible a partir de `from`. */
export function replanMissing(state: AppState, taskId: string, from: string, ctx: Ctx): AppState {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || task.kind !== 'flexible' || task.archived) return state;
  const planned = state.sessions.reduce(
    (a, s) => (s.taskId === taskId && s.status === 'planned' ? a + s.duration : a),
    0,
  );
  const missing = task.totalMinutes - doneMinutes(state, taskId) - planned;
  const unplaced = { ...state.unplaced };
  if (missing <= 0) {
    delete unplaced[taskId];
    return { ...state, unplaced };
  }
  let chunks = splitChunks(missing, task.sessionMinutes);
  const days = flexibleWindow(task, from);
  if (!task.deadline && task.isProject) {
    // a su ritmo: N sesiones por semana en las próximas semanas, contando las que ya hay
    const pace = task.perWeek ?? DEFAULT_PER_WEEK;
    const already = state.sessions.filter((x) => x.taskId === taskId && x.status === 'planned' && x.date >= days[0] && x.date <= days[days.length - 1]).length;
    chunks = chunks.slice(0, Math.max(0, pace * ROLLING_WEEKS - already));
    if (!chunks.length) {
      delete unplaced[taskId];
      return { ...state, unplaced };
    }
    // repartidas: como mucho una sesión al día y respetando el ritmo de cada semana
    let s2 = state;
    let short = 0;
    for (let w = 0; w < ROLLING_WEEKS && chunks.length; w++) {
      const wd = days.slice(w * 7, w * 7 + 7);
      if (!wd.length) break;
      const inWeek = s2.sessions.filter((x) => x.taskId === taskId && x.status === 'planned' && wd.includes(x.date)).length;
      const take = chunks.splice(0, Math.max(0, Math.min(pace - inWeek, areaRoom(s2, task, wd[0]))));
      if (!take.length) continue;
      const r = placeChunks(s2, task, take, wd, ctx, 1);
      s2 = { ...s2, sessions: r.sessions };
      short += r.unplaced;
    }
    if (short > 0) unplaced[taskId] = short;
    else delete unplaced[taskId];
    return { ...s2, unplaced };
  }
  const res = placeChunks(state, task, chunks, days, ctx);
  if (res.unplaced > 0) unplaced[taskId] = res.unplaced;
  else delete unplaced[taskId];
  return { ...state, sessions: res.sessions, unplaced };
}

/** lo que se puede estirar para aprovechar un hueco: aficiones, banalidades, retos y tiempo para ti */
function stretchy(t?: Task): boolean {
  if (!t || t.fixedStart != null || t.role === 'obligacion' || t.routine) return false;
  if (t.kind === 'flexible') return !!t.isProject;
  return t.kind === 'habito' && (t.role === 'banalidad' || t.role === 'aspiracion' || t.category === 'aficiones' || t.category === 'autocuidado');
}

/** si un proyecto se ha alargado, quito de sus últimas sesiones lo que ya no hace falta */
function trimProject(state: AppState, task: Task): AppState {
  const need = Math.max(0, task.totalMinutes - doneMinutes(state, task.id));
  const mine = state.sessions.filter((x) => x.taskId === task.id && x.status === 'planned' && !x.pinned).sort((a, b) => b.date.localeCompare(a.date) || b.start - a.start);
  let planned = state.sessions.filter((x) => x.taskId === task.id && x.status === 'planned').reduce((a, x) => a + x.duration, 0);
  const drop = new Set<string>();
  const shrink = new Map<string, number>();
  for (const x of mine) {
    if (planned <= need) break;
    const over = planned - need;
    if (x.duration <= over && x.base == null) {
      drop.add(x.id);
      planned -= x.duration;
    } else {
      const d = Math.max(15, x.duration - over);
      shrink.set(x.id, d);
      planned -= x.duration - d;
    }
  }
  if (!drop.size && !shrink.size) return state;
  return { ...state, sessions: state.sessions.filter((x) => !drop.has(x.id)).map((x) => (shrink.has(x.id) ? { ...x, duration: shrink.get(x.id)! } : x)) };
}

/** vuelve cada sesión estirada a su mínimo (antes de recolocar nada) */
export function unstretch(state: AppState, ctx: Ctx): AppState {
  if (!state.sessions.some((x) => x.base != null && x.status === 'planned' && x.date >= ctx.today)) return state;
  return {
    ...state,
    sessions: state.sessions.map((x) => {
      if (x.base == null || x.status !== 'planned' || x.date < ctx.today) return x;
      const { base, baseStart, ...rest } = x;
      return { ...rest, duration: base, start: baseStart ?? rest.start };
    }),
  };
}

/** minutos que aún caben este mes en el área de la tarea (si tiene objetivo o límite) */
function areaMinutesLeft(state: AppState, task: Task, date: string): number {
  const area = areaOf(task);
  const lim = state.areaTargets?.[area];
  if (!lim) return Infinity;
  const month = date.slice(0, 7);
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  const used = state.sessions.filter((x) => x.date.slice(0, 7) === month && areaOf(tasks.get(x.taskId)) === area).reduce((a, x) => a + x.duration, 0);
  return Math.max(0, lim.hours * 60 - used);
}

/**
 * El mínimo es eso, un mínimo: si esa tarde sobra hueco, lo alargo (hasta el doble, +90 min como mucho)
 * para que quede libre solo un margen de media hora y el resto sea para lo que te gusta.
 */
export function stretchFill(state: AppState, ctx: Ctx): AppState {
  const p = state.profile;
  if (!p) return state;
  let s = state;
  const tasks = new Map(s.tasks.map((t) => [t.id, t]));
  const MAX_EXTRA = 120;
  const bounds = (t: Task, w: Interval, nb: number) => ({
    end: Math.min(w.end - BUFFER, t.before ?? 1440, SPORTY.test(t.title) ? SPORT_LATEST : 1440),
    start: Math.max(w.start, t.after ?? 0, nb),
  });
  const update = (id: string, patch: Partial<Session>) => {
    s = { ...s, sessions: s.sessions.map((o) => (o.id === id ? { ...o, ...patch } : o)) };
  };
  for (const d of rangeDays(ctx.today, addDays(ctx.today, 13))) {
    const nb = notBeforeFor(d, ctx);
    const ids = s.sessions
      .filter((x) => x.date === d && x.status === 'planned' && !x.pinned && !x.fixed && x.start >= nb && stretchy(tasks.get(x.taskId)))
      .sort((a, b) => a.start - b.start)
      .map((x) => x.id);
    if (!ids.length) continue;
    const freeNow = () => freeWindows(p, d, s.sessions, nb).reduce((a, w) => a + (w.end - w.start), 0);
    // 1) lo que está metido en un hueco sin sitio para crecer, al hueco más grande de ese día
    for (const id of ids) {
      const x = s.sessions.find((o) => o.id === id)!;
      const t = tasks.get(x.taskId)!;
      const wins = freeWindows(p, d, s.sessions.filter((o) => o.id !== id), nb);
      const room = (w: Interval) => {
        const b = bounds(t, w, nb);
        return b.end - b.start;
      };
      const cur = wins.find((w) => w.start <= x.start && w.end >= x.start + x.duration);
      if (cur && room(cur) >= x.duration + 15) continue;
      const best = wins.filter((w) => room(w) >= x.duration + 15).sort((a, b) => room(b) - room(a))[0];
      if (!best) continue;
      const st = ceilTo(bounds(t, best, nb).start, STEP);
      update(id, { start: st, baseStart: x.baseStart ?? x.start, base: x.base ?? x.duration });
    }
    // 2) por turnos de 15 min, hasta que solo quede libre el margen de media hora
    for (let round = 0, grew = true; grew && round < 40; round++) {
      grew = false;
      for (const id of ids) {
        if (freeNow() - 15 < FREE_RESERVE) break;
        const x = s.sessions.find((o) => o.id === id)!;
        const t = tasks.get(x.taskId)!;
        const base = x.base ?? x.duration;
        if (x.duration - base >= MAX_EXTRA || areaMinutesLeft(s, t, d) < 15) continue;
        const win = freeWindows(p, d, s.sessions.filter((o) => o.id !== id), nb).find((w) => w.start <= x.start && w.end >= x.start + x.duration);
        if (!win) continue;
        const b = bounds(t, win, nb);
        const common = { base, baseStart: x.baseStart ?? x.start };
        if (x.start + x.duration + 15 <= b.end) update(id, { ...common, duration: x.duration + 15 });
        else if (x.start - 15 >= b.start) update(id, { ...common, start: x.start - 15, duration: x.duration + 15 });
        else continue;
        grew = true;
      }
    }
  }
  for (const t of s.tasks.filter((x) => x.kind === 'flexible' && x.isProject && !x.archived)) s = trimProject(s, t);
  return s;
}

/** Asegura que cada hábito tenga sus N sesiones esta semana y la siguiente. */
export function ensureHabits(state: AppState, ctx: Ctx): AppState {
  let s = unstretch(state, ctx);
  const ws0 = weekStart(ctx.today);
  for (const habit of s.tasks.filter((t) => t.kind === 'habito' && !t.archived)) {
    if (habit.timesPerMonth) {
      s = ensureMonthly(s, habit, ctx);
      continue;
    }
    for (const ws of [ws0, addDays(ws0, 7)]) {
      const we = addDays(ws, 6);
      const mine = [...s.sessions, ...(s.skipped ?? []).map((k) => ({ ...k, id: '', start: 0, duration: 0, status: 'done' as const }))].filter(
        (x) => x.taskId === habit.id && x.date >= ws && x.date <= we,
      );
      // días marcados: si hay tantas veces como días, son fijos; si hay menos, son los días en los que PUEDE caer
      const allowedDays = habit.days?.length ? habit.days : null;
      const target = allowedDays ? Math.min(allowedDays.length, habit.timesPerWeek ?? allowedDays.length) : (habit.timesPerWeek ?? 1);
      const fixedDays = allowedDays && target >= allowedDays.length ? allowedDays : null;
      const need = target - mine.length;
      if (need <= 0) continue;
      const from = ws < ctx.today ? ctx.today : ws;
      const daysLeft = rangeDays(from, we).filter((d) => !allowedDays || (allowedDays.includes(weekday(d)) && !mine.some((x) => x.date === d)));
      // no repartimos lo que ya no da tiempo de la semana: proporcional a los días que quedan
      const pool = allowedDays ? allowedDays.length : 7;
      const fair = fixedDays ? Math.min(need, daysLeft.length) : ws === ws0 ? Math.min(need, daysLeft.length, Math.ceil((target * daysLeft.length) / pool)) : Math.min(need, daysLeft.length);
      if (fair <= 0) continue;
      const room = Math.min(fair, areaRoom(s, habit, from));
      if (room <= 0) continue;
      const res = placeChunks(s, habit, Array(room).fill(habit.totalMinutes), daysLeft, ctx, 1);
      s = { ...s, sessions: res.sessions };
    }
  }
  return stretchFill(s, ctx);
}

/**
 * Si el área de esta tarea tiene un límite al mes (p. ej. banalidades: 10 h),
 * cuántas sesiones más caben ese mes sin pasarse.
 */
function areaRoom(state: AppState, task: Task, date: string): number {
  const area = areaOf(task);
  const lim = state.areaTargets?.[area];
  // tu reparto manda: ni el objetivo ni el límite se sobrepasan al planificar
  if (!lim) return Infinity;
  const month = date.slice(0, 7);
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  const used = state.sessions.filter((x) => x.date.slice(0, 7) === month && areaOf(tasks.get(x.taskId)) === area).reduce((a, x) => a + x.duration, 0);
  const size = task.kind === 'flexible' ? task.sessionMinutes : task.totalMinutes;
  return Math.max(0, Math.floor((lim.hours * 60 - used) / Math.max(5, size)));
}

/** Cambia todos los objetivos de golpe (una preferencia) y recoloca lo recurrente. */
export function setAreaTargets(state: AppState, targets: Partial<Record<LifeArea, AreaTarget>>, preset: string | undefined, ctx: Ctx): Result {
  const areas = new Set([...Object.keys(state.areaTargets ?? {}), ...Object.keys(targets)]);
  const movable = (t: Task) => (t.kind === 'habito' && !t.routine && t.role !== 'obligacion') || (t.kind === 'flexible' && !t.deadline);
  const ids = new Set(state.tasks.filter((t) => movable(t) && areas.has(areaOf(t))).map((t) => t.id));
  let s: AppState = {
    ...state,
    areaTargets: { ...(state.areaTargets?.trabajo ? { trabajo: state.areaTargets.trabajo } : {}), ...targets },
    areaPreset: preset,
    sessions: state.sessions.filter((x) => !(ids.has(x.taskId) && x.status === 'planned' && !x.pinned && x.date >= ctx.today)),
  };
  // con el nuevo reparto: primero lo recurrente y luego los proyectos sin fecha, sin pasarse de cada área
  s = ensureHabits(s, ctx);
  for (const t of s.tasks.filter((x) => ids.has(x.id) && x.kind === 'flexible')) s = replanMissing(s, t.id, ctx.today, ctx);
  s = ensureHabits(s, ctx);
  return { state: s, message: 'Listo: tus preferencias ya marcan cómo repartir tu tiempo libre.' };
}

/** Fija (o quita) el objetivo o límite de un área y recoloca lo recurrente de esa área. */
export function setAreaTarget(state: AppState, area: LifeArea, target: AreaTarget | null, ctx: Ctx): Result {
  const areaTargets = { ...(state.areaTargets ?? {}) };
  if (target) areaTargets[area] = target;
  else delete areaTargets[area];
  const ids = new Set(state.tasks.filter((t) => t.kind === 'habito' && areaOf(t) === area).map((t) => t.id));
  let s: AppState = {
    ...state,
    areaTargets,
    areaPreset: undefined,
    sessions: state.sessions.filter((x) => !(ids.has(x.taskId) && x.status === 'planned' && !x.pinned && x.date >= ctx.today)),
  };
  s = ensureHabits(s, ctx);
  return {
    state: s,
    message: target
      ? target.kind === 'max'
        ? `Hecho: como mucho ${target.hours} h al mes. Lo recurrente de esa área ya respeta el límite.`
        : `Objetivo guardado: al menos ${target.hours} h al mes. Te iré enseñando cómo vas.`
      : 'Quitado. Esa área va a su aire.',
  };
}

/** Hábitos mensuales: N veces al mes, repartidas a lo largo del mes (este y el siguiente). */
function ensureMonthly(state: AppState, habit: Task, ctx: Ctx): AppState {
  let s = state;
  const thisMonth = `${ctx.today.slice(0, 7)}-01`;
  for (const ms of [thisMonth, addDays(monthEnd(thisMonth), 1)]) {
    const me = monthEnd(ms);
    const mine = [...s.sessions, ...(s.skipped ?? []).map((k) => ({ ...k, id: '', start: 0, duration: 0, status: 'done' as const }))].filter(
      (x) => x.taskId === habit.id && x.date >= ms && x.date <= me,
    );
    const need = (habit.timesPerMonth ?? 1) - mine.length;
    if (need <= 0) continue;
    const days = rangeDays(ms < ctx.today ? ctx.today : ms, me).filter((d) => !mine.some((x) => x.date === d));
    if (!days.length) continue;
    // en el mes en curso, solo lo que da tiempo de forma razonable
    const fair = ms === thisMonth ? Math.min(need, Math.ceil(((habit.timesPerMonth ?? 1) * days.length) / rangeDays(ms, me).length)) : need;
    // un trozo de mes para cada vez, para que queden repartidas
    const size = Math.ceil(days.length / fair);
    for (let i = 0; i < fair; i++) {
      const seg = days.slice(i * size, (i + 1) * size);
      if (!seg.length) break;
      if (areaRoom(s, habit, seg[0]) <= 0) break;
      const res = placeChunks(s, habit, [habit.totalMinutes], seg, ctx, 1);
      s = { ...s, sessions: res.sessions };
    }
  }
  return s;
}

export interface NewTaskInput {
  title: string;
  category: Task['category'];
  kind: Task['kind'];
  totalMinutes: number;
  sessionMinutes?: number;
  deadline?: string;
  date?: string;
  start?: number;
  timesPerWeek?: number;
  routine?: boolean;
  timeOfDay?: TimeOfDay;
  icon?: string;
  days?: number[];
  timesPerMonth?: number;
  fixedStart?: number;
  after?: number;
  before?: number;
  dayType?: Task['dayType'];
  notes?: string;
  steps?: Task['steps'];
  isProject?: boolean;
  startDate?: string;
  perWeek?: number;
  role?: Task['role'];
}

/** color libre para un proyecto o afición nuevos */
function pickColor(state: AppState, category: Task['category']): string | undefined {
  if (category !== 'proyectos' && category !== 'aficiones') return undefined;
  const used = new Set(state.tasks.filter((t) => !t.archived && t.color).map((t) => t.color));
  return TASK_COLORS.find((c) => !used.has(c)) ?? TASK_COLORS[state.tasks.length % TASK_COLORS.length];
}

export function addTask(state: AppState, input: NewTaskInput, ctx: Ctx): Result {
  const r = addTaskCore(unstretch(state, ctx), input, ctx);
  return { ...r, state: stretchFill(r.state, ctx) };
}

function addTaskCore(state: AppState, input: NewTaskInput, ctx: Ctx): Result {
  const task: Task = {
    id: uid(),
    title: input.title.trim() || 'Sin título',
    category: input.category,
    kind: input.kind,
    totalMinutes: Math.max(5, Math.round(input.totalMinutes)),
    sessionMinutes: Math.max(15, Math.round(input.sessionMinutes ?? Math.min(60, input.totalMinutes))),
    deadline: input.kind === 'flexible' ? input.deadline : undefined,
    date: input.kind === 'evento' ? input.date : undefined,
    start: input.kind === 'evento' ? input.start : undefined,
    timesPerWeek: input.kind === 'habito' ? Math.max(1, Math.min(7, input.timesPerWeek ?? 1)) : undefined,
    routine: input.kind === 'habito' && input.routine ? true : undefined,
    timeOfDay: input.kind !== 'evento' && input.timeOfDay && input.timeOfDay !== 'cualquiera' ? input.timeOfDay : undefined,
    days: input.kind !== 'evento' && input.days?.length ? [...input.days].sort() : undefined,
    timesPerMonth: input.kind === 'habito' && input.timesPerMonth && !input.days?.length ? input.timesPerMonth : undefined,
    icon: input.icon,
    fixedStart: input.kind !== 'evento' ? input.fixedStart : undefined,
    after: input.kind !== 'evento' && input.fixedStart == null ? input.after : undefined,
    before: input.kind !== 'evento' && input.fixedStart == null ? input.before : undefined,
    dayType: input.dayType && input.dayType !== 'any' ? input.dayType : undefined,
    notes: input.notes?.trim() || undefined,
    steps: input.steps?.length ? input.steps : undefined,
    color: pickColor(state, input.category),
    isProject: input.kind === 'flexible' ? input.isProject : undefined,
    startDate: input.kind === 'flexible' && input.startDate && input.startDate > ctx.today ? input.startDate : undefined,
    perWeek: input.kind === 'flexible' ? input.perWeek : undefined,
    role: input.role,
    createdAt: ctx.today,
  };
  let s: AppState = { ...state, tasks: [...state.tasks, task] };

  if (task.kind === 'evento') {
    const ev: Session = {
      id: uid(),
      taskId: task.id,
      date: task.date ?? ctx.today,
      start: task.start ?? 18 * 60,
      duration: task.totalMinutes,
      status: 'planned',
      fixed: true,
    };
    s = { ...s, sessions: [...s.sessions, ev] };
    const { state: s2, note: extra } = resolveConflicts(s, ev, ctx);
    return { state: s2, message: `Apuntado ${fmtRelative(ev.date, ctx.today)} de ${minToHm(ev.start)} a ${minToHm(ev.start + ev.duration)}.${extra}` };
  }

  if (task.kind === 'habito') {
    s = ensureHabits(s, ctx);
    const next = firstPlanned(s, task.id);
    return {
      state: s,
      message: next
        ? `${task.routine ? 'Cotidiana añadida' : 'Hábito creado'}: ${task.timesPerMonth ? `${task.timesPerMonth}× al mes` : task.timesPerWeek === 7 ? 'cada día' : `${task.timesPerWeek}× por semana`}. La primera vez, ${fmtRelative(next.date, ctx.today)} a las ${minToHm(next.start)}.`
        : 'Hábito creado. Esta semana ya no queda hueco, empezamos la que viene',
    };
  }

  s = replanMissing(s, task.id, ctx.today, ctx);
  const mine = s.sessions.filter((x) => x.taskId === task.id);
  const next = firstPlanned(s, task.id);
  const left = s.unplaced[task.id];
  let message = next
    ? mine.length === 1
      ? `Propuesta: ${fmtRelative(next.date, ctx.today)} a las ${minToHm(next.start)}.`
      : `Repartido en ${mine.length} sesiones. La primera, ${fmtRelative(next.date, ctx.today)} a las ${minToHm(next.start)}.`
    : 'No he encontrado hueco.';
  if (left) message += ` Ojo: faltan ${Math.round(left / 6) / 10} h que no caben antes del deadline.`;
  return { state: s, message };
}

export function firstPlanned(state: AppState, taskId: string, from?: string): Session | undefined {
  return state.sessions
    .filter((x) => x.taskId === taskId && x.status === 'planned' && (!from || x.date >= from))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0];
}

/** Si un evento fijo pisa sesiones flexibles, las recolocamos. */
function resolveConflicts(state: AppState, ev: Session, ctx: Ctx): { state: AppState; moved: number; note: string } {
  const clash = state.sessions.filter(
    (x) =>
      x.id !== ev.id &&
      x.date === ev.date &&
      !x.fixed &&
      x.status === 'planned' &&
      x.start < ev.start + ev.duration + BUFFER &&
      ev.start < x.start + x.duration + BUFFER,
  );
  if (!clash.length) return { state, moved: 0, note: '' };
  const ids = new Set(clash.map((c) => c.id));
  const from = ev.date < ctx.today ? ctx.today : ev.date;
  let s: AppState = { ...state, sessions: state.sessions.filter((x) => !ids.has(x.id)) };
  // lo que puso Sereno por su cuenta (sugerencias del coach) se quita; lo tuyo se recoloca
  const byCoach = (c: Session) => !!state.tasks.find((t) => t.id === c.taskId)?.coach;
  const mine = clash.filter((c) => !byCoach(c));
  for (const c of mine) s = rehome(s, c, from, ctx);
  const removed = clash.length - mine.length;
  return { state: s, moved: clash.length, note: movedNote(state, s, mine, from, ctx) + (removed ? ' He quitado una sugerencia mía que estaba ahí.' : '') };
}

/** «Compra» → viernes 19:45, … (para que se entienda qué ha cambiado) */
function movedNote(before: AppState, after: AppState, moved: Session[], from: string, ctx: Ctx): string {
  const parts = [...new Set(moved.map((m) => m.taskId))].map((taskId) => {
    const t = before.tasks.find((x) => x.id === taskId);
    const next = firstPlanned(after, taskId, from);
    return next ? `«${t?.title}» ${fmtTo(next.date, ctx.today)} a las ${minToHm(next.start)}` : `«${t?.title}» (esta semana ya no cabe)`;
  });
  return parts.length ? ` Para hacerle sitio he movido ${parts.join(', ')}.` : '';
}

/** Recoloca una sesión ya retirada del estado a partir del día `from`. */
function rehome(state: AppState, removed: Session, from: string, ctx: Ctx): AppState {
  const task = state.tasks.find((t) => t.id === removed.taskId);
  if (!task) return state;
  if (task.kind === 'flexible') return replanMissing(state, task.id, from, ctx);
  if (task.kind === 'habito') {
    const we = addDays(weekStart(removed.date), 6);
    if (from > we) return state;
    const res = placeChunks(state, task, [removed.duration], rangeDays(from, we), ctx, 1);
    return { ...state, sessions: res.sessions };
  }
  return state;
}

// ---------------------------------------------------------------- acciones del día

export function completeSession(state: AppState, id: string): Result {
  const s0 = state.sessions.find((x) => x.id === id);
  if (!s0) return { state };
  const gained = 1 + Math.floor(s0.duration / 30);
  let sessions = state.sessions.map((x) =>
    x.id === id ? { ...x, status: 'done' as const, completedAt: new Date().toISOString() } : x,
  );
  let s: AppState = { ...state, sessions, drops: state.drops + gained };
  const task = s.tasks.find((t) => t.id === s0.taskId);
  if (task?.kind === 'flexible' && doneMinutes(s, task.id) >= task.totalMinutes) {
    // ¡objetivo cumplido! quitamos lo que quedara planificado
    sessions = s.sessions.filter((x) => !(x.taskId === task.id && x.status === 'planned'));
    const unplaced = { ...s.unplaced };
    delete unplaced[task.id];
    s = { ...s, sessions, unplaced };
    return { state: s, message: `✦ ¡Has terminado «${task.title}»! +${gained} gotas` };
  }
  return { state: s, message: `+${gained} gotas` };
}

export function uncompleteSession(state: AppState, id: string): Result {
  const s0 = state.sessions.find((x) => x.id === id);
  if (!s0 || s0.status !== 'done') return { state };
  const lost = 1 + Math.floor(s0.duration / 30);
  return {
    state: {
      ...state,
      drops: Math.max(0, state.drops - lost),
      sessions: state.sessions.map((x) => (x.id === id ? { ...x, status: 'planned' as const, completedAt: undefined } : x)),
    },
  };
}

/** "Hoy no puedo": la sesión vuelve a la bolsa y se recoloca a partir de mañana. */
export function postponeSession(state: AppState, id: string, ctx: Ctx): Result {
  const s0 = state.sessions.find((x) => x.id === id);
  if (!s0) return { state };
  const task = state.tasks.find((t) => t.id === s0.taskId);
  let s: AppState = { ...state, sessions: state.sessions.filter((x) => x.id !== id) };
  if (!task || task.kind === 'evento') return { state: s, message: 'Evento quitado del calendario.' };
  const from = addDays(s0.date < ctx.today ? ctx.today : s0.date, 1);
  s = rehome(s, s0, from, ctx);
  const next = firstPlanned(s, task.id, from);
  if (!next) {
    return {
      state: s,
      message:
        task.kind === 'habito'
          ? 'Esta semana ya no hay hueco. No pasa nada: la semana que viene volvemos'
          : 'No encuentro hueco antes del deadline. ¿Ampliamos la fecha?',
    };
  }
  return { state: s, message: `Sin culpa Lo he movido ${fmtTo(next.date, ctx.today)} a las ${minToHm(next.start)}.` };
}

/** «Descartar hoy»: no se ha hecho y no quiero moverlo. */
export function skipSession(state: AppState, id: string, ctx: Ctx): Result {
  const s0 = state.sessions.find((x) => x.id === id);
  if (!s0) return { state };
  const task = state.tasks.find((t) => t.id === s0.taskId);
  let s: AppState = { ...state, sessions: state.sessions.filter((x) => x.id !== id) };
  if (!task || task.kind === 'evento') return { state: s, message: 'Quitado del calendario.' };
  if (task.kind === 'habito') {
    s = { ...s, skipped: [...(s.skipped ?? []).filter((k) => k.date >= addDays(ctx.today, -60)), { taskId: task.id, date: s0.date }] };
    return { state: s, message: `Descartado por hoy. «${task.title}» vuelve en su próximo día, sin recolocarlo.` };
  }
  // proyecto: lo de hoy no se recoloca hoy; lo que falte se reparte en las próximas sesiones
  s = { ...s, tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, postponed: (t.postponed ?? 0) + 1 } : t)) };
  s = replanMissing(s, task.id, addDays(s0.date < ctx.today ? ctx.today : s0.date, 1), ctx);
  return { state: s, message: `Descartado por hoy. Lo que falta de «${task.title}» lo repartiré en las próximas sesiones.` };
}

/** «Ponlo este día»: trae (o añade) una sesión de algo que ya tienes a ese día, en el mejor hueco. */
export function scheduleOne(state: AppState, taskId: string, date: string, ctx: Ctx, at?: { start: number; max: number }): Result {
  const p = state.profile;
  const task = state.tasks.find((t) => t.id === taskId);
  if (!p || !task) return { state };
  const next = state.sessions
    .filter((x) => x.taskId === taskId && x.status === 'planned' && x.date !== date && x.date >= ctx.today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0];
  const want = next?.base ?? next?.duration ?? (task.kind === 'flexible' ? Math.min(task.sessionMinutes, task.totalMinutes) : task.totalMinutes);
  // en un hueco concreto: todo el hueco (menos un margen) si es algo que se puede alargar
  const dur = at ? Math.max(15, Math.min(at.max - BUFFER, Math.max(want, at.max - FREE_RESERVE))) : want;
  const others = state.sessions.filter((x) => x.id !== next?.id);
  const start = at ? at.start : findSlot(p, date, others, dur, notBeforeFor(date, ctx), prefersLate(p, task));
  if (start == null) return { state, message: `Ese día no queda un hueco de ${fmtDuration(dur)}. Prueba otro día.` };
  const msg = `Hecho: «${task.title}» ${fmtTo(date, ctx.today)} a las ${minToHm(start)}.`;
  if (next) {
    const { base: _b, baseStart: _bs, ...clean } = next;
    return { state: { ...state, sessions: [...others, { ...clean, date, start, duration: dur, pinned: true }] }, message: msg };
  }
  return { state: { ...state, sessions: [...state.sessions, { id: uid(), taskId, date, start, duration: dur, status: 'planned', pinned: true }] }, message: msg };
}

/** «Muévelo tú»: lo coloco donde mejor cuadre (si puede ser, hoy más tarde; si no, los próximos días). */
export function autoMove(state: AppState, id: string, ctx: Ctx): Result {
  const s0 = state.sessions.find((x) => x.id === id);
  const p = state.profile;
  if (!s0 || !p) return { state };
  const task = state.tasks.find((t) => t.id === s0.taskId);
  if (!task) return { state };
  const from = s0.date < ctx.today ? ctx.today : s0.date;
  const others = state.sessions.filter((x) => x.id !== id);
  const days = rangeDays(from, addDays(from, 13)).filter((d) => dayAllowed(p, task, d));
  if (task.kind === 'evento' || task.role === 'obligacion' || task.kind === 'habito') {
    // hábitos y rocas: al siguiente hueco libre en un día permitido que no tenga ya otra vez esa tarea
    for (const d of days) {
      if (d !== s0.date && others.some((x) => x.taskId === task.id && x.date === d)) continue;
      const nb = d === s0.date ? Math.max(notBeforeFor(d, ctx), s0.start + 15) : notBeforeFor(d, ctx);
      const start = findSlot(p, d, others, s0.duration, nb, false, TIME_RANGES[task.timeOfDay ?? 'cualquiera']);
      if (start == null) continue;
      const moved = { ...s0, date: d, start, pinned: false };
      if (task.kind === 'evento') {
        return {
          state: { ...state, sessions: [...others, moved], tasks: state.tasks.map((t) => (t.id === task.id ? { ...t, date: d, start } : t)) },
          message: `Movido ${fmtTo(d, ctx.today)} a las ${minToHm(start)}.`,
        };
      }
      return { state: { ...state, sessions: [...others, moved] }, message: `Movido ${fmtTo(d, ctx.today)} a las ${minToHm(start)}.` };
    }
    return { state, message: 'No encuentro un hueco libre en los próximos días. Prueba a moverlo a mano.' };
  }
  let s: AppState = { ...state, sessions: others };
  s = replanMissing(s, task.id, from, ctx);
  const next = s.sessions.filter((x) => x.taskId === task.id && x.status === 'planned' && !state.sessions.some((o) => o.id === x.id)).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0];
  return { state: s, message: next ? `Movido ${fmtTo(next.date, ctx.today)} a las ${minToHm(next.start)}.` : 'Lo he devuelto a la bolsa: lo colocaré en cuanto haya hueco.' };
}

/** Si la energía del día baja, quitamos peso moviendo lo que tenga margen. */
export function lightenDay(state: AppState, date: string, ctx: Ctx): { state: AppState; moved: number } {
  let s = state;
  let moved = 0;
  for (let guard = 0; guard < 20; guard++) {
    if (plannedMinutes(s.sessions, date) <= capacity(s, date)) break;
    const candidates = sessionsOn(s.sessions, date)
      .filter((x) => x.status === 'planned' && !x.fixed && !x.pinned)
      .map((x) => ({ x, task: s.tasks.find((t) => t.id === x.taskId) }))
      .filter(({ task }) => task && (task.kind === 'habito' || !task.deadline || task.deadline > date))
      .sort((a, b) => (b.task?.deadline ?? '9999').localeCompare(a.task?.deadline ?? '9999'));
    const pick = candidates[0];
    if (!pick) break;
    s = { ...s, sessions: s.sessions.filter((x) => x.id !== pick.x.id) };
    s = rehome(s, pick.x, addDays(date, 1), ctx);
    moved++;
  }
  return { state: s, moved };
}

export function setEnergy(state: AppState, date: string, value: number, ctx: Ctx): Result {
  let s: AppState = { ...state, energy: { ...state.energy, [date]: value } };
  const { state: s2, moved: lightened } = lightenDay(s, date, ctx);
  s = s2;
  let moved = lightened;
  // con poca batería, fuera lo que cansa (proyectos, deporte…) que quede hoy; con mucha, adelanto cosas
  const demanding = (t?: Task) => !!t && t.role !== 'obligacion' && t.role !== 'banalidad' && t.kind !== 'evento' && (t.category === 'proyectos' || t.category === 'trabajo' || SPORTY.test(t.title) || t.category === 'gestiones');
  const later = (x: Session) => x.date === date && x.status === 'planned' && !x.pinned && !x.fixed && (date !== ctx.today || x.start >= ctx.now);
  if (value <= 40) {
    const keep = value <= 20 ? 0 : 60;
    let kept = 0;
    for (const x of sessionsOn(s.sessions, date).filter(later)) {
      const t = s.tasks.find((y) => y.id === x.taskId);
      if (!demanding(t)) continue;
      if (kept + x.duration <= keep) {
        kept += x.duration;
        continue;
      }
      s = { ...s, sessions: s.sessions.filter((y) => y.id !== x.id) };
      s = rehome(s, x, addDays(date, 1), ctx);
      moved++;
    }
    return {
      state: s,
      message: moved ? `Gracias por escucharte. He aligerado tu día: ${moved} ${moved === 1 ? 'cosa pasa' : 'cosas pasan'} a otros días.` : 'Gracias por escucharte. Hoy ya no te quedaba nada pesado: lo justo y con calma.',
    };
  }
  if (value >= 80 && date === ctx.today) {
    const titles: string[] = [];
    const budget = value >= 95 ? 150 : 90;
    let used = 0;
    for (let k = 0; k < 4 && used < budget; k++) {
      const r = pullForward(s, ctx);
      if (r.state === s) break;
      const pulled = r.state.sessions.find((x) => x.date === ctx.today && !s.sessions.some((o) => o.id === x.id && o.date === ctx.today));
      s = r.state;
      if (pulled) {
        used += pulled.duration;
        titles.push(s.tasks.find((t) => t.id === pulled.taskId)?.title ?? '');
      }
    }
    return {
      state: s,
      message: titles.length ? `¡Con esa energía! He adelantado a hoy: ${titles.join(', ')}.` : '¡Qué buena energía! Hoy no tengo nada que quepa adelantar. Disfruta.',
    };
  }
  return { state: s, message: moved ? `He reajustado tu día (${moved} ${moved === 1 ? 'movida' : 'movidas'}).` : 'Perfecto, tu día está equilibrado.' };
}

/** "Tengo un hueco": trae a hoy la siguiente sesión flexible más urgente. */
export function pullForward(state: AppState, ctx: Ctx): Result {
  const p = state.profile;
  if (!p) return { state };
  const future = state.sessions
    .filter((x) => x.status === 'planned' && !x.fixed && !x.pinned && x.date > ctx.today)
    .map((x) => ({ x, task: state.tasks.find((t) => t.id === x.taskId) }))
    .filter(({ task }) => task?.kind === 'flexible' && dayAllowed(p, task, ctx.today))
    .sort(
      (a, b) =>
        (a.task?.deadline ?? '9999').localeCompare(b.task?.deadline ?? '9999') ||
        a.x.date.localeCompare(b.x.date),
    );
  for (const { x, task } of future) {
    const others = state.sessions.filter((o) => o.id !== x.id);
    const start = findSlot(p, ctx.today, others, x.duration, notBeforeFor(ctx.today, ctx));
    if (start != null) {
      return {
        state: { ...state, sessions: [...others, { ...x, date: ctx.today, start }] },
        message: `Adelantado: «${task?.title}» hoy a las ${minToHm(start)}`,
      };
    }
  }
  return { state, message: 'Ahora mismo no hay nada que adelantar que quepa hoy. ¡Disfruta del rato libre!' };
}

export function archiveTask(state: AppState, taskId: string): AppState {
  const unplaced = { ...state.unplaced };
  delete unplaced[taskId];
  return {
    ...state,
    tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, archived: true } : t)),
    sessions: state.sessions.filter((x) => !(x.taskId === taskId && x.status === 'planned')),
    unplaced,
  };
}

/** Al abrir la app un día nuevo: lo no hecho de días pasados vuelve a planificarse. */
const FOCUS: Task['category'][] = ['proyectos', 'trabajo'];
const RECHARGE: Task['category'][] = ['bienestar', 'autocuidado', 'social', 'aficiones', 'familia', 'pareja'];

/** Resumen de un día a partir de sus sesiones (antes de recolocar lo no hecho) */
export function recordDay(state: AppState, date: string): DayRecord {
  const cat = new Map(state.tasks.map((t) => [t.id, t.category]));
  const day = sessionsOn(state.sessions, date);
  const focus = day.filter((x) => FOCUS.includes(cat.get(x.taskId)!));
  const am = (x: Session) => x.start < 14 * 60;
  return {
    energy: energyFor(state, date),
    planned: day.length,
    done: day.filter((x) => x.status === 'done').length,
    focusPlanned: focus.length,
    focusDone: focus.filter((x) => x.status === 'done').length,
    focusPlannedAm: focus.filter(am).length,
    focusPlannedPm: focus.filter((x) => !am(x)).length,
    focusDoneAm: focus.filter((x) => x.status === 'done' && am(x)).length,
    focusDonePm: focus.filter((x) => x.status === 'done' && !am(x)).length,
    rechargeMinutes: day.filter((x) => x.status === 'done' && RECHARGE.includes(cat.get(x.taskId)!)).reduce((a, x) => a + x.duration, 0),
  };
}

export function rollover(state: AppState, ctx: Ctx): { state: AppState; moved: number } {
  // antes de recolocar nada, guardamos cómo fueron los días que han pasado
  const history = { ...(state.history ?? {}) };
  const firstDay = addDays(ctx.today, -30);
  for (const d of new Set(state.sessions.filter((x) => x.date < ctx.today && x.date >= firstDay).map((x) => x.date))) {
    if (!history[d]) history[d] = recordDay(state, d);
  }
  state = { ...state, history };
  const overdue = state.sessions.filter((x) => x.status === 'planned' && !x.fixed && x.date < ctx.today);
  const ids = new Set(overdue.map((x) => x.id));
  let s: AppState = { ...state, sessions: state.sessions.filter((x) => !ids.has(x.id)), lastOpen: ctx.today };
  const flexIds = [...new Set(overdue.map((x) => x.taskId))].filter(
    (id) => s.tasks.find((t) => t.id === id)?.kind === 'flexible',
  );
  for (const id of sortByUrgency(s, flexIds)) s = replanMissing(s, id, ctx.today, ctx);
  // proyectos sin fecha: se va ampliando su ventana de semanas
  for (const t of s.tasks.filter((x) => x.kind === 'flexible' && !x.archived && !x.deadline && x.isProject)) s = replanMissing(s, t.id, ctx.today, ctx);
  s = ensureHabits(s, ctx);
  const moved = overdue.filter((x) => flexIds.includes(x.taskId)).length;
  return { state: s, moved };
}

function sortByUrgency(state: AppState, ids: string[]): string[] {
  const dl = (id: string) => state.tasks.find((t) => t.id === id)?.deadline ?? '9999';
  return [...ids].sort((a, b) => dl(a).localeCompare(dl(b)));
}

/** Vuelve a colocar todo lo pendiente desde cero (p. ej. al cambiar el horario). */
export function replanAll(state: AppState, ctx: Ctx): AppState {
  let s: AppState = {
    ...state,
    sessions: state.sessions.filter((x) => x.status === 'done' || x.fixed || (x.pinned && x.date >= ctx.today)),
    unplaced: {},
  };
  s = ensureHabits(s, ctx);
  const flex = s.tasks.filter((t) => t.kind === 'flexible' && !t.archived).map((t) => t.id);
  for (const id of sortByUrgency(s, flex)) s = replanMissing(s, id, ctx.today, ctx);
  return s;
}

// ---------------------------------------------------------------- edición manual

/** Mover una sesión a mano: queda "fijada" y el planificador la respeta. */
export function moveSession(state: AppState, id: string, date: string, start: number, ctx: Ctx): Result {
  const s0 = state.sessions.find((x) => x.id === id);
  if (!s0) return { state };
  const task = state.tasks.find((t) => t.id === s0.taskId);
  const moved: Session = { ...s0, date, start, pinned: !s0.fixed, status: s0.status };
  const others = state.sessions.filter((x) => x.id !== id);
  let s: AppState = { ...state, sessions: [...others, moved] };
  if (task?.kind === 'evento') {
    s = { ...s, tasks: s.tasks.map((t) => (t.id === task.id ? { ...t, date, start } : t)) };
  }
  const clash = others.find(
    (x) => x.date === date && x.start < start + moved.duration && start < x.start + x.duration,
  );
  const p = s.profile;
  const inBusy =
    p && baseBusy(p, date).some((b) => b.start < start + moved.duration && start < b.end && b.start > 0 && b.end < 1440);
  let message = `Movido ${fmtTo(date, ctx.today)} a las ${minToHm(start)} •`;
  // lo que choque y se pueda mover, lo recoloco yo (así mover una roca no deja nada encima)
  const bumped = others.filter((x) => x.date === date && x.status === 'planned' && !x.pinned && !x.fixed && x.start < start + moved.duration && start < x.start + x.duration);
  if (bumped.length) {
    for (const b of bumped) s = autoMove(s, b.id, ctx).state;
    const names = bumped.map((b) => s.tasks.find((t) => t.id === b.taskId)?.title).filter(Boolean);
    return { state: s, message: `${message} He recolocado ${names.map((n) => `«${n}»`).join(', ')} para hacerle sitio.` };
  }
  if (clash) {
    const other = s.tasks.find((t) => t.id === clash.taskId);
    message += ` Ojo: coincide con «${other?.title ?? 'otra cosa'}».`;
  } else if (inBusy) message += ' Ojo: cae en tu horario de trabajo o comidas.';
  if (task?.deadline && date > task.deadline) message += ' Queda después de la fecha límite.';
  return { state: s, message };
}

export interface TaskPatch {
  title?: string;
  category?: Task['category'];
  totalMinutes?: number;
  sessionMinutes?: number;
  deadline?: string | null;
  date?: string;
  start?: number;
  timesPerWeek?: number;
  timeOfDay?: TimeOfDay;
  /** null = sin días concretos */
  days?: number[] | null;
  /** null = no es mensual */
  timesPerMonth?: number | null;
  /** null = sin hora fija */
  fixedStart?: number | null;
  /** null = sin "a partir de" */
  after?: number | null;
  before?: number | null;
  allowWeekend?: boolean;
  dayType?: Task['dayType'];
  notes?: string;
  steps?: Task['steps'];
  color?: string;
  icon?: string;
  /** null = empieza ya */
  startDate?: string | null;
  role?: Task['role'];
  perWeek?: number;
}

/** Editar una tarea. Si cambia algo de planificación, se recoloca lo pendiente. */
export function editTask(state: AppState, taskId: string, patch: TaskPatch, ctx: Ctx): Result {
  const old = state.tasks.find((t) => t.id === taskId);
  if (!old) return { state };
  const task: Task = {
    ...old,
    title: patch.title?.trim() || old.title,
    category: patch.category ?? old.category,
    totalMinutes: Math.max(5, Math.round(patch.totalMinutes ?? old.totalMinutes)),
    sessionMinutes: Math.max(15, Math.round(patch.sessionMinutes ?? old.sessionMinutes)),
    deadline: patch.deadline === null ? undefined : (patch.deadline ?? old.deadline),
    date: patch.date ?? old.date,
    start: patch.start ?? old.start,
    // si tenía días fijos (tantas veces como días) y cambias los días, las veces siguen a los días
    timesPerWeek:
      patch.timesPerWeek ??
      (patch.days?.length && old.days?.length && (old.timesPerWeek ?? old.days.length) >= old.days.length ? patch.days.length : old.timesPerWeek),
    timeOfDay: patch.timeOfDay ? (patch.timeOfDay === 'cualquiera' ? undefined : patch.timeOfDay) : old.timeOfDay,
    days: patch.days === null ? undefined : patch.days?.length ? [...patch.days].sort() : old.days,
    timesPerMonth: patch.timesPerMonth === null ? undefined : (patch.timesPerMonth ?? old.timesPerMonth),
    fixedStart: patch.fixedStart === null ? undefined : (patch.fixedStart ?? old.fixedStart),
    after: patch.after === null ? undefined : (patch.after ?? old.after),
    before: patch.before === null ? undefined : (patch.before ?? old.before),
    startDate: patch.startDate === null ? undefined : (patch.startDate ?? old.startDate),
    perWeek: patch.perWeek ?? old.perWeek,
    role: patch.role ?? old.role,
    allowWeekend: patch.allowWeekend ?? old.allowWeekend,
    dayType: patch.dayType ? (patch.dayType === 'any' ? undefined : patch.dayType) : old.dayType,
    notes: patch.notes !== undefined ? patch.notes.trim() || undefined : old.notes,
    steps: patch.steps !== undefined ? (patch.steps.length ? patch.steps : undefined) : old.steps,
    color: patch.color ?? old.color ?? pickColor(state, patch.category ?? old.category),
    icon: patch.icon ?? old.icon,
  };
  let s: AppState = { ...state, tasks: state.tasks.map((t) => (t.id === taskId ? task : t)) };
  const changed = (k: keyof Task) => task[k] !== old[k];

  if (task.kind === 'evento') {
    const ev = s.sessions.find((x) => x.taskId === taskId && x.fixed);
    if (ev && (changed('date') || changed('start') || changed('totalMinutes'))) {
      const nev = { ...ev, date: task.date ?? ev.date, start: task.start ?? ev.start, duration: task.totalMinutes };
      s = { ...s, sessions: s.sessions.map((x) => (x.id === ev.id ? nev : x)) };
      s = resolveConflicts(s, nev, ctx).state;
    }
    return { state: s, message: 'Guardado' };
  }

  if (
    task.kind === 'habito' &&
    (changed('timesPerWeek') || changed('timesPerMonth') || changed('totalMinutes') || changed('timeOfDay') || changed('fixedStart') || changed('after') || changed('before') || changed('dayType') || JSON.stringify(task.days) !== JSON.stringify(old.days))
  ) {
    s = {
      ...s,
      sessions: s.sessions.filter((x) => !(x.taskId === taskId && x.status === 'planned' && x.date >= ctx.today)),
    };
    s = ensureHabits(s, ctx);
    return { state: s, message: task.routine ? 'Cotidiana actualizada y recolocada ↻' : 'Hábito actualizado y recolocado ↻' };
  }

  if (
    task.kind === 'flexible' &&
    (changed('totalMinutes') || changed('sessionMinutes') || changed('deadline') || changed('fixedStart') || changed('after') || changed('before') || changed('timeOfDay') || changed('dayType') || changed('allowWeekend') || changed('startDate') || changed('perWeek') || JSON.stringify(task.days) !== JSON.stringify(old.days))
  ) {
    s = {
      ...s,
      sessions: s.sessions.filter((x) => !(x.taskId === taskId && x.status === 'planned' && !x.pinned)),
    };
    s = replanMissing(s, taskId, ctx.today, ctx);
    const next = firstPlanned(s, taskId, ctx.today);
    if (doneMinutes(s, taskId) >= task.totalMinutes) {
      s = { ...s, sessions: s.sessions.filter((x) => !(x.taskId === taskId && x.status === 'planned')) };
      return { state: s, message: '¡Con este cambio ya está conseguido! ✦' };
    }
    return {
      state: s,
      message: next
        ? `Recolocado. Lo siguiente: ${fmtRelative(next.date, ctx.today)} a las ${minToHm(next.start)}.`
        : 'Guardado, pero no encuentro hueco antes de la fecha límite.',
    };
  }
  return { state: s, message: 'Guardado' };
}

// ---------------------------------------------------------------- calendario externo

export interface ExternalEvent {
  uid: string;
  title: string;
  date: string;
  start: number;
  duration: number;
}

/**
 * Importa citas de otro calendario (.ics o calendario del iPhone) como eventos fijos.
 * Las que ya existían se actualizan; lo flexible que pisen se recoloca.
 */
export function importEvents(
  state: AppState,
  events: ExternalEvent[],
  source: 'ics' | 'ios',
  ctx: Ctx,
  guessCategory: (title: string) => Task['category'],
): Result {
  let s = state;
  let added = 0;
  let moved = 0;
  for (const e of events) {
    if (e.date < ctx.today || e.duration <= 0) continue;
    const externalId = `${e.uid}@${e.date}`;
    const existing = s.tasks.find((t) => t.externalId === externalId && !t.archived);
    if (existing) {
      const ev = s.sessions.find((x) => x.taskId === existing.id);
      if (ev && (ev.start !== e.start || ev.duration !== e.duration)) {
        s = editTask(s, existing.id, { start: e.start, totalMinutes: e.duration }, ctx).state;
      }
      continue;
    }
    const task: Task = {
      id: uid(),
      title: e.title || 'Cita',
      category: guessCategory(e.title),
      kind: 'evento',
      totalMinutes: Math.min(e.duration, 1440 - e.start),
      sessionMinutes: e.duration,
      date: e.date,
      start: e.start,
      createdAt: ctx.today,
      source,
      externalId,
    };
    const ev: Session = {
      id: uid(),
      taskId: task.id,
      date: e.date,
      start: e.start,
      duration: task.totalMinutes,
      status: 'planned',
      fixed: true,
    };
    s = { ...s, tasks: [...s.tasks, task], sessions: [...s.sessions, ev] };
    const r = resolveConflicts(s, ev, ctx);
    s = r.state;
    moved += r.moved;
    added++;
  }
  const extra = moved ? ` He recolocado ${moved} ${moved === 1 ? 'sesión' : 'sesiones'} que coincidían.` : '';
  return {
    state: s,
    message: added ? `He traído ${added} ${added === 1 ? 'cita' : 'citas'} de tu calendario ▦.${extra}` : 'Tu calendario ya estaba al día ▦',
  };
}

// ---------------------------------------------------------------- presupuesto del día (lo que ve el usuario)

export interface DayBudget {
  /** tiempo libre real: el día menos sueño, rutina, trabajo, comidas y desconexión */
  free: number;
  /** lo que te recomiendo usar como mucho, según tu energía */
  recommended: number;
  /** minutos con cosas (hechas o pendientes) dentro de tu tiempo libre */
  used: number;
  done: number;
  pending: number;
  /** lo que queda libre de verdad */
  left: number;
  energy: number;
  level: Level;
}

function overlap(a: Interval, b: Interval): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

export function dayBudget(state: AppState, date: string): DayBudget {
  const p = state.profile!;
  const free = complement(baseBusy(p, date));
  const inFree = (s: Session) => free.reduce((a, w) => a + overlap(w, { start: s.start, end: s.start + s.duration }), 0);
  const day = sessionsOn(state.sessions, date);
  const done = day.filter((x) => x.status === 'done').reduce((a, x) => a + inFree(x), 0);
  const pending = day.filter((x) => x.status === 'planned').reduce((a, x) => a + inFree(x), 0);
  const freeMin = free.reduce((a, w) => a + w.end - w.start, 0);
  return {
    free: freeMin,
    recommended: capacity(state, date),
    used: done + pending,
    done,
    pending,
    left: Math.max(0, freeMin - done - pending),
    energy: energyFor(state, date),
    level: dayLoad(state, date).level,
  };
}

// ---------------------------------------------------------------- pausas del día (teletrabajo)

/** Guarda las pausas de un día y coloca en ellas lo corto que encaje (meditar, estirar…). */
export function setDayBreaks(state: AppState, date: string, breaks: WorkBreak[], ctx: Ctx): Result {
  const p = state.profile;
  if (!p) return { state };
  let s: AppState = {
    ...state,
    profile: {
      ...p,
      breaksOn: Object.fromEntries(
        Object.entries({ ...(p.breaksOn ?? {}), [date]: breaks }).filter(([d]) => d >= addDays(ctx.today, -7)),
      ),
    },
  };
  const r = fillBreaks(s, date, ctx);
  s = r.state;
  return { state: s, message: r.message ?? (breaks.length ? 'Pausas guardadas ◔' : 'Hoy sin pausas, entendido.') };
}

/** Mueve a las pausas libres de ese día las sesiones cortas que quepan (prioriza bienestar). */
export function fillBreaks(state: AppState, date: string, ctx: Ctx): Result {
  const p = state.profile;
  if (!p) return { state };
  let s = state;
  const placed: string[] = [];
  const weight = (c: Task['category']) => (c === 'bienestar' ? 0 : c === 'autocuidado' ? 1 : 2);
  for (const b of breaksFor(p, date)) {
    if (date === ctx.today && b.start < ctx.now) continue;
    const taken = s.sessions.some((x) => x.date === date && x.start < b.start + b.duration && b.start < x.start + x.duration);
    if (taken) continue;
    const ws = weekStart(date);
    const we = addDays(ws, 6);
    const candidates = s.sessions
      .filter((x) => x.status === 'planned' && !x.fixed && !x.pinned && x.duration <= b.duration && x.date >= ctx.today && x.date <= we)
      .map((x) => ({ x, t: s.tasks.find((t) => t.id === x.taskId)! }))
      .filter(({ x, t }) => t && (x.date === date || t.kind === 'habito') && (!t.timeOfDay || t.timeOfDay === 'cualquiera' || overlap(TIME_RANGES[t.timeOfDay], { start: b.start, end: b.start + b.duration }) > 0))
      // un hábito solo una vez por día
      .filter(({ x, t }) => x.date === date || !s.sessions.some((o) => o.taskId === t.id && o.date === date))
      .sort((a, z) => weight(a.t.category) - weight(z.t.category) || (a.x.date === date ? -1 : 1));
    const pick = candidates[0];
    if (!pick) continue;
    s = { ...s, sessions: s.sessions.map((x) => (x.id === pick.x.id ? { ...x, date, start: b.start } : x)) };
    placed.push(`«${pick.t.title}» a las ${minToHm(b.start)}`);
  }
  return {
    state: s,
    message: placed.length ? `He puesto ${placed.join(' y ')} en tus pausas ◔` : undefined,
  };
}

// ---------------------------------------------------------------- progreso de un proyecto

export interface ProjectStatus {
  done: number;
  total: number;
  pct: number;
  /** % que "tocaría" llevar hoy si se avanza a ritmo constante */
  expected: number | null;
  sessionsDone: number;
  sessionsLeft: number;
  next?: Session;
  phrase: string;
  stage: string;
  mood: 'done' | 'start' | 'ahead' | 'ontrack' | 'behind' | 'risk' | 'free';
  /** minutos hechos por semana (últimas 6 semanas, de la más antigua a la actual) */
  weekly: { week: string; minutes: number }[];
}

const STAGES = ['◌', '◔', '◑', '◕', '●'];

export function projectStatus(state: AppState, taskId: string, today: string): ProjectStatus {
  const task = state.tasks.find((t) => t.id === taskId)!;
  const mine = state.sessions.filter((x) => x.taskId === taskId);
  const done = doneMinutes(state, taskId);
  const pct = Math.min(1, done / Math.max(1, task.totalMinutes));
  let expected: number | null = null;
  if (task.deadline) {
    const span = Math.max(1, (Date.parse(task.deadline) - Date.parse(task.createdAt)) / 86400000 + 1);
    const elapsed = Math.max(0, (Date.parse(today) - Date.parse(task.createdAt)) / 86400000);
    expected = Math.min(1, elapsed / span);
  }
  const left = state.unplaced[taskId] ?? 0;
  let mood: ProjectStatus['mood'];
  let phrase: string;
  if (pct >= 1) {
    mood = 'done';
    phrase = '¡Conseguido! Mira todo lo que has construido, sesión a sesión ✦';
  } else if (done === 0) {
    mood = 'start';
    phrase = 'Todo gran proyecto empieza con una primera sesión. La tuya ya tiene hueco.';
  } else if (left > 0) {
    mood = 'risk';
    phrase = task.deadline
      ? 'Así no llega a tiempo. ¿Ampliamos la fecha o reducimos horas? Sin presión, lo ajustamos.'
      : 'Me está costando hacerle hueco a este ritmo. Mira las opciones de abajo y lo ajustamos.';
  } else if (expected == null) {
    mood = 'free';
    phrase = pct < 0.25 ? 'Arrancando: ya has plantado la semilla' : pct < 0.5 ? 'Echando raíces. La constancia hace el resto.' : pct < 0.75 ? 'Creciendo fuerte. Ya has pasado la mitad ' : '¡Ya casi lo tienes! El último empujón.';
  } else if (pct >= expected + 0.1) {
    mood = 'ahead';
    phrase = '¡Vas por delante del plan! Puedes ir con calma';
  } else if (pct >= expected - 0.1) {
    mood = 'ontrack';
    phrase = 'Vas a buen ritmo. Paso a paso llegas de sobra.';
  } else {
    mood = 'behind';
    phrase = 'Vas un poco por detrás, pero el plan cuadra. Una sesión cada vez.';
  }
  const ws = weekStart(today);
  const weekly = Array.from({ length: 6 }, (_, i) => {
    const w = addDays(ws, -7 * (5 - i));
    const we = addDays(w, 6);
    return { week: w, minutes: mine.filter((x) => x.status === 'done' && x.date >= w && x.date <= we).reduce((a, x) => a + x.duration, 0) };
  });
  return {
    done,
    total: task.totalMinutes,
    pct,
    expected,
    sessionsDone: mine.filter((x) => x.status === 'done').length,
    sessionsLeft: mine.filter((x) => x.status === 'planned').length,
    next: firstPlanned(state, taskId, today),
    phrase,
    stage: STAGES[Math.min(4, Math.floor(pct * 4))],
    mood,
    weekly,
  };
}

// ---------------------------------------------------------------- recarga antes del foco

/**
 * Reserva 10 minutos de recarga (respirar, pasear) justo antes de una sesión de foco.
 * Usa el margen que ya hay antes de cada sesión; si no cabe, busca otro hueco ese día.
 */
export function addRechargeBefore(state: AppState, sessionId: string, ctx: Ctx): Result {
  const target = state.sessions.find((x) => x.id === sessionId);
  const p = state.profile;
  if (!target || !p) return { state };
  const focusTask = state.tasks.find((t) => t.id === target.taskId);
  const task: Task = {
    id: uid(),
    title: `Recarga antes de «${focusTask?.title ?? 'tu sesión'}»`,
    category: 'bienestar',
    kind: 'flexible',
    totalMinutes: 10,
    sessionMinutes: 10,
    deadline: target.date,
    icon: '○',
    createdAt: ctx.today,
  };
  const start = target.start - 10;
  const others = state.sessions.filter((x) => x.date === target.date && x.id !== target.id);
  const clash = others.some((x) => x.start < target.start && start < x.start + x.duration);
  const busy = baseBusy(p, target.date).some((b) => b.start < target.start && start < b.end);
  const past = target.date === ctx.today && start < ctx.now;
  let s: AppState = { ...state, tasks: [...state.tasks, task] };
  if (!clash && !busy && !past) {
    const session: Session = { id: uid(), taskId: task.id, date: target.date, start, duration: 10, status: 'planned', pinned: true };
    s = { ...s, sessions: [...s.sessions, session] };
    return { state: s, message: `○ 10 min de recarga a las ${minToHm(start)}, justo antes de «${focusTask?.title}». Llegarás con la cabeza más clara.` };
  }
  // plan B: el hueco libre más cercano ANTES de la sesión; si no hay, cualquiera de ese día
  const windows = freeWindows(p, target.date, state.sessions, target.date === ctx.today ? ceilTo(ctx.now + 5, STEP) : 0);
  const before = windows
    .map((w) => ({ start: Math.min(w.end, target.start) - 10, w }))
    .filter(({ start: st, w }) => st >= w.start)
    .sort((x, y) => y.start - x.start)[0];
  if (before) {
    const session: Session = { id: uid(), taskId: task.id, date: target.date, start: before.start, duration: 10, status: 'planned', pinned: true };
    s = { ...s, sessions: [...s.sessions, session] };
    return { state: s, message: `○ Justo antes no cabía: he reservado 10 min de recarga a las ${minToHm(before.start)}, antes de «${focusTask?.title}».` };
  }
  s = replanMissing(s, task.id, target.date, ctx);
  const placed = firstPlanned(s, task.id);
  return {
    state: s,
    message: placed ? `○ He reservado 10 min de recarga a las ${minToHm(placed.start)}.` : 'Hoy no queda hueco para la recarga. Levántate y estira un minuto antes de empezar.',
  };
}

// ---------------------------------------------------------------- ajustes de un día concreto

/** "Hoy le he dedicado menos (o más)": cambia la duración de esa sesión y recoloca lo que falte. */
export function setSessionDuration(state: AppState, id: string, minutes: number, ctx: Ctx): Result {
  const s0 = state.sessions.find((x) => x.id === id);
  if (!s0) return { state };
  const duration = Math.max(5, Math.round(minutes));
  let s: AppState = { ...state, sessions: state.sessions.map((x) => (x.id === id ? { ...x, duration } : x)) };
  const task = s.tasks.find((t) => t.id === s0.taskId);
  if (task?.kind !== 'flexible') return { state: s, message: `Ajustado a ${fmtDuration(duration)} solo para este día.` };
  // proyectos: se recalcula lo que queda (quitamos lo futuro y lo volvemos a repartir)
  s = { ...s, sessions: s.sessions.filter((x) => !(x.taskId === task.id && x.status === 'planned' && !x.pinned && x.id !== id && x.date >= ctx.today)) };
  s = replanMissing(s, task.id, ctx.today, ctx);
  const diff = s0.duration - duration;
  const next = firstPlanned(s, task.id, ctx.today);
  return {
    state: s,
    message:
      diff > 0
        ? `Ajustado a ${fmtDuration(duration)}. Los ${fmtDuration(diff)} que faltan los he recolocado${next ? ` (siguiente: ${fmtRelative(next.date, ctx.today)} a las ${minToHm(next.start)})` : ''}.`
        : `Ajustado a ${fmtDuration(duration)}. He quitado tiempo de las próximas sesiones para compensar.`,
  };
}

/** Poner una sesión justo después de otra (p. ej. la ducha después del ejercicio). */
export function moveAfter(state: AppState, id: string, afterId: string, ctx: Ctx): Result {
  const other = state.sessions.find((x) => x.id === afterId);
  if (!other) return { state };
  return moveSession(state, id, other.date, other.start + other.duration, ctx);
}

export function setSessionNote(state: AppState, id: string, note: string): AppState {
  return { ...state, sessions: state.sessions.map((x) => (x.id === id ? { ...x, note: note.trim() || undefined } : x)) };
}

/** Qué pasos del proyecto tocan en cada sesión: por orden, llenando cada sesión con lo que quepa. */
export function stepsPlan(state: AppState, taskId: string, today: string): Map<string, NonNullable<Task['steps']>> {
  const task = state.tasks.find((t) => t.id === taskId);
  const out = new Map<string, NonNullable<Task['steps']>>();
  const pending = (task?.steps ?? []).filter((st) => !st.done);
  if (!pending.length) return out;
  const sessions = state.sessions
    .filter((x) => x.taskId === taskId && x.status === 'planned' && x.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  let k = 0;
  for (const sess of sessions) {
    const list: NonNullable<Task['steps']> = [];
    let room = sess.duration;
    while (k < pending.length) {
      const need = pending[k].minutes ?? 30;
      if (list.length && need > room) break;
      list.push(pending[k]);
      room -= need;
      k++;
    }
    if (list.length) out.set(sess.id, list);
    if (k >= pending.length) break;
  }
  return out;
}

/** Lo que podría ir en un hueco libre: sesiones futuras que caben (lo más urgente primero). */
export function gapCandidates(state: AppState, date: string, gapStart: number, minutes: number, ctx: Ctx): { session: Session; task: Task }[] {
  return state.sessions
    .filter((x) => x.status === 'planned' && !x.fixed && x.duration <= minutes && (x.date > date || (x.date === date && x.start > gapStart)))
    .map((x) => ({ session: x, task: state.tasks.find((t) => t.id === x.taskId)! }))
    .filter(({ session }) => !session.pinned)
    .filter(
      ({ task }) =>
        task &&
        !task.archived &&
        task.kind !== 'evento' &&
        task.fixedStart == null &&
        dayAllowed(state.profile!, task, date) &&
        // respeta el momento del día (la ducha de noche no va a las 8 de la mañana)
        (!task.timeOfDay || overlap(TIME_RANGES[task.timeOfDay], { start: gapStart, end: gapStart + minutes }) > 0),
    )
    // una por tarea (la más próxima)
    .sort((a, b) => (a.task.deadline ?? '9999').localeCompare(b.task.deadline ?? '9999') || a.session.date.localeCompare(b.session.date))
    .filter((c, i, arr) => arr.findIndex((o) => o.task.id === c.task.id) === i)
    .filter(({ session }) => session.date >= ctx.today)
    .slice(0, 6);
}

// ---------------------------------------------------------------- rutina distinta un día

/** Cambiar la comida, la cena o el trabajo solo un día. Lo que choque se recoloca. null = volver a lo de siempre. */
export function setDayOverride(state: AppState, date: string, patch: DayOverride | null, ctx: Ctx): Result {
  const p = state.profile;
  if (!p) return { state };
  const all = { ...(p.dayOverrides ?? {}) };
  if (patch === null) delete all[date];
  else all[date] = { ...(all[date] ?? {}), ...patch };
  // limpiamos días viejos
  for (const d of Object.keys(all)) if (d < addDays(ctx.today, -14)) delete all[d];
  let s: AppState = { ...state, profile: { ...p, dayOverrides: all } };
  const busy = baseBusy(s.profile!, date).filter((b) => b.start > 0 && b.end < 1440);
  const clash = s.sessions.filter(
    (x) => x.date === date && x.status === 'planned' && !x.fixed && !x.pinned && !x.inWork && busy.some((b) => b.start < x.start + x.duration && x.start < b.end),
  );
  if (clash.length) {
    const ids = new Set(clash.map((c) => c.id));
    const before = s;
    s = { ...s, sessions: s.sessions.filter((x) => !ids.has(x.id)) };
    for (const c of clash) s = rehome(s, c, date < ctx.today ? ctx.today : date, ctx);
    return { state: s, message: `Cambiado solo para este día.${movedNote(before, s, clash, date, ctx)}` };
  }
  return { state: s, message: patch === null ? 'Vuelve a tu rutina de siempre para este día.' : 'Cambiado solo para este día' };
}

// ---------------------------------------------------------------- conflictos: no cabe antes de la fecha

export type ConflictFix = 'finde' | 'ampliar' | 'cortas' | 'reducir' | 'ritmo' | 'despues';

export interface Conflict {
  missing: number;
  options: { id: ConflictFix; label: string }[];
}

/** ¿Esta tarea no cabe antes de su fecha? Y qué se puede hacer. */
export function conflictOf(state: AppState, taskId: string): Conflict | null {
  const t = state.tasks.find((x) => x.id === taskId);
  const missing = state.unplaced[taskId] ?? 0;
  if (!t || t.archived || missing <= 0) return null;
  const p = state.profile!;
  const options: Conflict['options'] = [];
  const weekendBlocked =
    t.dayType === 'weekdays' || ((p.weekendFocus === 'no' || p.weekendFocus === 'franja') && !t.allowWeekend && (t.category === 'proyectos' || t.category === 'trabajo'));
  if (weekendBlocked) options.push({ id: 'finde', label: '▦ Usar también el fin de semana' });
  if (t.sessionMinutes > 60) options.push({ id: 'cortas', label: `Me está costando acoplar sesiones de ${fmtDuration(t.sessionMinutes)}. ¿Las hacemos de 1 h?` });
  else if (t.sessionMinutes > 30) options.push({ id: 'cortas', label: 'Sesiones más cortas (30 min) para aprovechar huecos' });
  if (t.deadline) options.push({ id: 'ampliar', label: '◷ Ampliar la fecha una semana' });
  if (!t.deadline) {
    if ((t.perWeek ?? DEFAULT_PER_WEEK) > 1) options.push({ id: 'ritmo', label: 'Ir más suave: una sesión menos por semana' });
    options.push({ id: 'despues', label: 'Empezar el mes que viene' });
  } else options.push({ id: 'reducir', label: ` Dejarlo en lo que cabe (${fmtDuration(Math.max(15, t.totalMinutes - missing))})` });
  return { missing, options };
}

export function fixConflict(state: AppState, taskId: string, fix: ConflictFix, ctx: Ctx): Result {
  const t = state.tasks.find((x) => x.id === taskId);
  if (!t) return { state };
  const patch: TaskPatch =
    fix === 'finde'
      ? { dayType: 'any', allowWeekend: true }
      : fix === 'ampliar'
        ? { deadline: addDays(t.deadline ?? ctx.today, 7) }
        : fix === 'cortas'
          ? { sessionMinutes: t.sessionMinutes > 60 ? 60 : 30 }
          : fix === 'ritmo'
            ? { perWeek: Math.max(1, (t.perWeek ?? DEFAULT_PER_WEEK) - 1) }
            : fix === 'despues'
              ? { startDate: addDays(monthEnd(ctx.today), 1) }
              : { totalMinutes: Math.max(15, t.totalMinutes - (state.unplaced[taskId] ?? 0)) };
  const r = editTask(state, taskId, patch, ctx);
  const still = r.state.unplaced[taskId] ?? 0;
  return {
    state: r.state,
    message: still ? `Mejor, pero aún faltan ${fmtDuration(still)}. Prueba otra opción.` : `¡Resuelto! «${t.title}» ya cabe`,
  };
}
