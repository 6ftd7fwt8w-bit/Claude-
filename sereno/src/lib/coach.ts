/**
 * El coach de Sereno: mira lo que tienes hoy y propone combinaciones que, según la
 * investigación, te dejan la mente mejor preparada (moverte antes de concentrarte,
 * respirar antes de empezar, un paseo verde después de mucho foco…).
 *
 * Reglas transparentes y con su estudio de referencia. No es consejo médico.
 */
import type { AppState, CategoryId, Session, Task } from '../types';
import { baseBusy, uid, energyFor, mealsFor, moveSession, relaxStart, sessionsOn, type Ctx, type Result } from './scheduler';
import { addDays, fmtDuration, minToHm } from './time';

export type CoachRuleId = 'mover' | 'respirar' | 'paseo' | 'crear' | 'siesta' | 'pausas' | 'movil';

export interface CoachStudy {
  /** cifra corta para el chip (solo si el estudio la da) */
  stat?: string;
  /** qué se ha visto, en una frase */
  finding: string;
  /** referencia */
  source: string;
}

export const STUDIES: Record<CoachRuleId, CoachStudy> = {
  mover: {
    stat: '+ atención',
    finding: 'Tras unos 20 minutos de ejercicio moderado, la atención y la memoria de trabajo mejoran durante un rato. Es de los efectos más estudiados.',
    source: 'Hillman et al., 2009 · meta-análisis de Chang et al., 2012 (79 estudios)',
  },
  respirar: {
    stat: '+16 percentiles',
    finding: 'Dos semanas de práctica breve de atención plena redujeron la mente errante y mejoraron la comprensión lectora en un examen (GRE) de forma equivalente a subir 16 percentiles.',
    source: 'Mrazek et al., 2013 (Psychological Science)',
  },
  paseo: {
    stat: '≈ +20 %',
    finding: 'Un paseo por un parque mejoró cerca de un 20 % la atención dirigida y la memoria de trabajo, frente al mismo paseo por la ciudad.',
    source: 'Berman, Jonides y Kaplan, 2008 (Psychological Science)',
  },
  crear: {
    stat: '≈ +60 %',
    finding: 'Caminar aumentó de media alrededor de un 60 % las ideas creativas frente a estar sentado, y el efecto duraba un rato después.',
    source: 'Oppezzo y Schwartz, 2014 (Universidad de Stanford)',
  },
  siesta: {
    stat: 'hasta 2,5 h',
    finding: 'Una siesta de solo 10 minutos mejoró la alerta y el rendimiento de inmediato, y el efecto duró hasta unas 2 horas y media. Las más largas dejaban más aturdimiento.',
    source: 'Brooks y Lack, 2006 (Sleep)',
  },
  pausas: {
    finding: 'Desconectar brevemente de una tarea larga evita que la atención vaya cayendo; quien hacía micro-pausas mantenía el rendimiento.',
    source: 'Ariga y Lleras, 2011 (Cognition)',
  },
  movil: {
    finding: 'Con el móvil en otra habitación, la gente rindió mejor en pruebas de memoria de trabajo que con el móvil boca abajo sobre la mesa, aunque estuviera apagado.',
    source: 'Ward et al., 2017 (Journal of the Association for Consumer Research)',
  },
};

export interface CoachCombo {
  id: string;
  rule: CoachRuleId;
  /** la sesión que queremos potenciar (foco o creatividad) */
  focus?: { session: Session; task: Task };
  /** lo que la acompaña: una sesión que ya tienes (se mueve) o algo nuevo (se añade) */
  partner?: { title: string; minutes: number; category: CategoryId; session?: Session; start: number; when: 'antes' | 'despues' | 'hueco' };
  /** si no cabía antes, el foco se retrasa a esta hora para hacerle sitio */
  shiftFocusTo?: number;
  /** ya está combinado en tu agenda */
  done: boolean;
  headline: string;
  why: string;
}

const FOCUS: CategoryId[] = ['proyectos', 'trabajo'];
const MOVE_RE = /mover|ejercicio|correr|gimnas|gym|yoga|deporte|nadar|natación|bici|pilates|entren|caminar|baile|bailar/i;
const BREATHE_RE = /medit|respir|recarga|mindful|calma/i;
const WALK_RE = /pase|caminar|aire libre|parque|naturaleza/i;
const CREATIVE_RE = /dibuj|pint|escrib|instrument|guitarra|piano|música|compon|diseñ|foto|manualidad|láminas|ilustr|crea/i;

function isFree(state: AppState, date: string, start: number, minutes: number, ignore: string[] = []): boolean {
  const p = state.profile!;
  if (start < p.wake + p.morningRoutine || start + minutes > Math.min(1440, relaxStart(p))) return false;
  const end = start + minutes;
  if (baseBusy(p, date).some((b) => b.start < end && start < b.end)) return false;
  return !sessionsOn(state.sessions, date).some((s) => !ignore.includes(s.id) && s.start < end && start < s.start + s.duration);
}

const isFocus = (t?: Task) => !!t && FOCUS.includes(t.category) && !t.routine;

/** Las combinaciones del día, de más a menos útiles (máx. 4) */
export function coachCombos(state: AppState, date: string, ctx: Ctx): CoachCombo[] {
  const p = state.profile;
  if (!p) return [];
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  const day = sessionsOn(state.sessions, date)
    .filter((s) => s.status === 'planned' && (date !== ctx.today || s.start >= ctx.now))
    .sort((a, b) => a.start - b.start);
  const withTask = day.map((session) => ({ session, task: tasks.get(session.taskId)! })).filter((x) => x.task);
  const focus = withTask.filter((x) => isFocus(x.task) && x.session.duration >= 30);
  const creative = withTask.filter((x) => !isFocus(x.task) && CREATIVE_RE.test(x.task.title) && x.session.duration >= 30);
  const used = new Set<string>();
  const out: CoachCombo[] = [];
  const endsRightBefore = (a: Session, b: Session) => b.start - (a.start + a.duration) >= 0 && b.start - (a.start + a.duration) <= 15;

  const pair = (rule: CoachRuleId, target: { session: Session; task: Task }, re: RegExp, fresh: { title: string; minutes: number; category: CategoryId }, after = false) => {
    const mine = withTask.find((x) => !used.has(x.session.id) && x.session.id !== target.session.id && re.test(x.task.title));
    const minutes = mine?.session.duration ?? fresh.minutes;
    let start = after ? target.session.start + target.session.duration : target.session.start - minutes;
    let shiftFocusTo: number | undefined;
    const done = !!mine && (after ? endsRightBefore(target.session, mine.session) : endsRightBefore(mine.session, target.session));
    const ignore = mine ? [mine.session.id] : [];
    if (!done && !isFree(state, date, start, minutes, ignore)) {
      // plan B: lo hago justo al empezar y retraso un poco el foco (si después hay sitio)
      const later = target.session.start + minutes;
      if (after || target.session.pinned || target.task.kind === 'evento') return;
      if (!isFree(state, date, target.session.start, minutes, [...ignore, target.session.id])) return;
      if (!isFree(state, date, later, target.session.duration, [...ignore, target.session.id])) return;
      start = target.session.start;
      shiftFocusTo = later;
    }
    if (mine) used.add(mine.session.id);
    used.add(target.session.id);
    const title = mine?.task.title ?? fresh.title;
    const t = target.task.title;
    const headline = {
      mover: `${title} justo antes de «${t}»`,
      respirar: `${fmtDuration(minutes)} de calma antes de «${t}»`,
      paseo: `Un paseo verde después de «${t}»`,
      crear: `Camina un poco antes de «${t}»`,
      siesta: '',
      pausas: '',
      movil: '',
    }[rule];
    const why = {
      mover: 'Llegas con el cuerpo activado y la cabeza más despierta: la atención mejora durante un rato después de moverte.',
      respirar: 'Bajar revoluciones unos minutos antes reduce la mente errante y te ayuda a entrar en concentración.',
      paseo: 'Después de mucho foco, la naturaleza recarga la atención mejor que cualquier pantalla.',
      crear: 'Caminar suelta las ideas: llegarás a tu rato creativo con más chispa.',
      siesta: '',
      pausas: '',
      movil: '',
    }[rule];
    out.push({
      id: `${rule}:${target.session.id}`,
      rule,
      focus: target,
      partner: { title, minutes, category: mine?.task.category ?? fresh.category, session: mine?.session, start, when: after ? 'despues' : 'antes' },
      shiftFocusTo,
      done,
      headline,
      why,
    });
  };

  // 1) moverte antes del primer bloque de foco
  if (focus[0]) pair('mover', focus[0], MOVE_RE, { title: 'Activarte: 20 min de movimiento', minutes: 20, category: 'bienestar' });
  // 2) respirar antes del siguiente bloque de foco (o del primero si no cupo moverse)
  const nextFocus = focus.find((f) => !used.has(f.session.id));
  if (nextFocus) pair('respirar', nextFocus, BREATHE_RE, { title: 'Respirar antes de concentrarte', minutes: 10, category: 'bienestar' });
  // 3) caminar antes de lo creativo
  if (creative[0]) pair('crear', creative[0], WALK_RE, { title: 'Caminar 15 min para soltar ideas', minutes: 15, category: 'bienestar' });
  // 4) paseo verde después de un día de mucho foco
  const focusMin = focus.reduce((a, f) => a + f.session.duration, 0);
  const lastFocus = focus[focus.length - 1];
  if (lastFocus && focusMin >= 90 && !out.some((c) => c.focus?.session.id === lastFocus.session.id && c.rule === 'paseo')) {
    pair('paseo', lastFocus, WALK_RE, { title: 'Paseo por un parque', minutes: 20, category: 'bienestar' }, true);
  }
  // 5) siesta corta tras comer si vas con poca energía
  if (energyFor(state, date) <= 50) {
    const lunch = mealsFor(p, date).lunch;
    const start = lunch.end;
    if ((date !== ctx.today || start > ctx.now) && isFree(state, date, start, 15)) {
      out.push({
        id: `siesta:${date}`,
        rule: 'siesta',
        partner: { title: 'Siesta corta (10 min)', minutes: 15, category: 'autocuidado', start, when: 'hueco' },
        done: false,
        headline: `Siesta de 10 minutos a las ${minToHm(start)}`,
        why: 'Hoy vas con poca energía. Una siesta cortita (no más de 20 min) te despeja sin dejarte aturdido.',
      });
    }
  }
  // 6) consejos sin acción: pausas en foco largo y el móvil lejos
  const long = focus.find((f) => f.session.duration >= 100);
  if (long) {
    out.push({
      id: `pausas:${long.session.id}`,
      rule: 'pausas',
      focus: long,
      done: false,
      headline: `Haz una micro-pausa a mitad de «${long.task.title}»`,
      why: `Son ${fmtDuration(long.session.duration)} seguidos: levántate 5 minutos hacia las ${minToHm(long.session.start + Math.round(long.session.duration / 2))}, bebe agua y estira.`,
    });
  }
  if (focus.length) {
    out.push({
      id: `movil:${date}`,
      rule: 'movil',
      focus: focus[0],
      done: false,
      headline: 'Durante tu foco, el móvil en otra habitación',
      why: 'No basta con ponerlo boca abajo: tenerlo a la vista ya consume atención.',
    });
  }
  return out.slice(0, 4);
}

/** Aplica una combinación: mueve lo que ya tenías o añade lo nuevo, justo antes o después */
export function applyCombo(state: AppState, c: CoachCombo, ctx: Ctx): Result {
  const part = c.partner;
  if (!part || c.done) return { state };
  const date = c.focus?.session.date ?? c.id.split(':')[1];
  let base = state;
  if (c.shiftFocusTo != null && c.focus) base = moveSession(base, c.focus.session.id, date, c.shiftFocusTo, ctx).state;
  const later = c.shiftFocusTo != null && c.focus ? ` («${c.focus.task.title}» pasa a las ${minToHm(c.shiftFocusTo)})` : '';
  if (part.session) {
    const r = moveSession(base, part.session.id, date, part.start, ctx);
    return { state: r.state, message: `Combinado: «${part.title}» a las ${minToHm(part.start)}${c.focus ? `, ${part.when === 'antes' ? 'justo antes de' : 'justo después de'} «${c.focus.task.title}»` : ''}${later}.` };
  }
  // lo nuevo se coloca tal cual (fijado), sin que el planificador reordene el resto del día
  const task: Task = {
    id: uid(),
    title: part.title,
    category: part.category,
    kind: 'flexible',
    totalMinutes: part.minutes,
    sessionMinutes: part.minutes,
    deadline: date,
    createdAt: ctx.today,
  };
  const session: Session = { id: uid(), taskId: task.id, date, start: part.start, duration: part.minutes, status: 'planned', pinned: true };
  const r = { state: { ...base, tasks: [...base.tasks, task], sessions: [...base.sessions, session] } };
  return { state: r.state, message: `Añadido: «${part.title}» a las ${minToHm(part.start)}${c.focus ? `, ${part.when === 'antes' ? 'justo antes de' : 'justo después de'} «${c.focus.task.title}»` : ''}${later}.` };
}

/** Pares ya combinados en la agenda (para dibujar el «combo» en la línea del día) */
export function comboLinks(state: AppState, date: string, ctx: Ctx): Map<string, CoachRuleId> {
  const links = new Map<string, CoachRuleId>();
  for (const c of coachCombos(state, date, { ...ctx, now: 0 })) if (c.done && c.partner?.session && c.focus) links.set(c.partner.when === 'antes' ? c.focus.session.id : c.partner.session.id, c.rule);
  return links;
}

/** Lo que el coach combina solo (la siesta y los consejos se quedan como sugerencia) */
export const AUTO_RULES: CoachRuleId[] = ['mover', 'respirar', 'crear', 'paseo'];

/**
 * Coach automático: aplica las combinaciones de los próximos días sin que tengas que pulsar nada.
 * Cada combinación se aplica una sola vez: si luego la mueves, el coach respeta tu decisión.
 */
export function autoCoach(state: AppState, ctx: Ctx, days = 7): { state: AppState; applied: CoachCombo[] } {
  if (!state.profile || state.profile.autoCoach === false) return { state, applied: [] };
  let s = state;
  const seen = new Set(state.coachApplied ?? []);
  const applied: CoachCombo[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(ctx.today, i);
    for (let guard = 0; guard < 4; guard++) {
      // solo mueve lo que ya tienes o añade cosas cortas (≤ 15 min); lo demás queda como sugerencia
      const next = coachCombos(s, date, ctx).find(
        (c) => c.partner && !c.done && AUTO_RULES.includes(c.rule) && !seen.has(c.id) && (!!c.partner.session || c.partner.minutes <= 15),
      );
      if (!next) break;
      s = applyCombo(s, next, ctx).state;
      seen.add(next.id);
      applied.push(next);
    }
  }
  if (!applied.length) return { state, applied };
  return { state: { ...s, coachApplied: [...seen].slice(-300) }, applied };
}
