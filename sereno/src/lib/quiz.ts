/**
 * El test inicial de Sereno: 6 preguntas rápidas. Cada respuesta te devuelve algo sobre TI
 * (no un dato genérico) y con todo sacamos tu perfil, tus valores y tu plan.
 */
import type { AppState, CategoryId, Profile, ValueGoal } from '../types';
import type { NewTaskInput } from './scheduler';
import { AFICION_SUGGESTIONS, spreadHobbies, type RecurringSuggestion } from './suggestions';
import { RECHARGE_TASK } from './mind';
import { detectCategory, estimateMinutes, parseQuick } from './parse';
import { addDays, todayKey } from './time';
import type { IconName } from '../components/Icons';

export type Dim = 'foco' | 'culpa' | 'ocio' | 'constancia' | 'energia' | 'yo';
export type Priority = 'familia' | 'aficiones' | 'proyecto' | 'yo';

/** Lo que le decimos a la persona justo después de responder (sobre ella) */
export interface Insight {
  title: string;
  text: string;
  /** referencia, si el comentario se apoya en un estudio */
  source?: string;
  /** es un punto fuerte (se celebra) o algo en lo que ayudaremos */
  good?: boolean;
}

export interface QuizOption {
  label: string;
  dims: Partial<Record<Dim, number>>;
  insight: Insight;
  /** frase para explicar su perfil («porque…») */
  reason?: string;
  priority?: Priority;
}

export interface Question {
  id: string;
  icon: IconName;
  kicker: string;
  text: string;
  options: QuizOption[];
}

export const QUESTIONS: Question[] = [
  {
    id: 'tarde',
    icon: 'sunrise',
    kicker: 'Imagina',
    text: 'Te cancelan un plan y tienes la tarde libre. ¿Qué es lo más probable?',
    options: [
      {
        label: 'Adelanto trabajo o pendientes',
        dims: { ocio: 0.8, yo: 0.6 },
        reason: 'Usas tu tiempo libre para adelantar pendientes',
        insight: {
          title: 'Tu tiempo libre se lo come la lista de pendientes',
          text: 'Te reservaré ratos que no se negocian. Desconectar de verdad te da más energía al día siguiente.',
          source: 'Sonnentag y Fritz, recuperación psicológica',
        },
      },
      {
        label: 'Algo que me encanta',
        dims: {},
        insight: {
          title: '¡Sabes disfrutar!',
          text: 'Lo vamos a proteger: mientras haces algo que disfrutas, el estrés baja un 34 %.',
          source: 'Zawadzki et al., 2015',
          good: true,
        },
      },
      {
        label: 'Miro el móvil y se me pasa',
        dims: { foco: 1, energia: 0.3 },
        reason: 'Tus ratos libres se van en el móvil',
        insight: { title: 'El móvil te roba las tardes', text: 'Es lo más común. Te propondré planes concretos para tus huecos, así no se los lleva la pantalla.' },
      },
      {
        label: 'Me tumbo: estoy agotado/a',
        dims: { energia: 1 },
        reason: 'Llegas agotado/a a tus ratos libres',
        insight: { title: 'Llegas sin batería', text: 'Ajustaré lo que te propongo a tu energía de cada día y protegeré tu descanso.' },
      },
    ],
  },
  {
    id: 'mensaje',
    icon: 'phone',
    kicker: 'Situación',
    text: 'Estás cenando con los tuyos y te llega un mensaje del trabajo.',
    options: [
      {
        label: 'Contesto ya, si no me quedo intranquilo/a',
        dims: { culpa: 1, foco: 0.3 },
        reason: 'Contestas al trabajo incluso cenando con los tuyos',
        insight: {
          title: 'Te cuesta desconectar del trabajo',
          text: 'Marcaremos límites claros: quien separa «ahora trabajo, ahora familia» siente menos culpa y menos conflicto.',
          source: 'Ellen Kossek, gestión de límites',
        },
      },
      {
        label: 'Lo miro, pero respondo luego',
        dims: { culpa: 0.5 },
        reason: 'El trabajo se cuela en tus ratos con los tuyos',
        insight: { title: 'Desconectas a medias', text: 'Vas por buen camino. Te ayudaré a que esos momentos sean solo para los tuyos.' },
      },
      {
        label: 'Ni lo miro: ahora toca estar aquí',
        dims: {},
        insight: { title: '¡Sabes poner límites!', text: 'Eso vale oro. Lo usaremos también para proteger tu tiempo de foco.', good: true },
      },
    ],
  },
  {
    id: 'abandonar',
    icon: 'proyectos',
    kicker: '¿Alguna vez…?',
    text: '¿Has dejado a medias algún proyecto que te ilusionaba?',
    options: [
      {
        label: 'Varias veces',
        dims: { constancia: 1 },
        reason: 'Dejas a medias proyectos que te ilusionan',
        insight: {
          title: 'Arrancas con fuerza, te cuesta rematar',
          text: 'Partiremos tus proyectos en sesiones cortas con el siguiente paso siempre claro. Tener un plan concreto libera la mente.',
          source: 'Masicampo y Baumeister, 2011',
        },
      },
      {
        label: 'Alguna vez, cuando se complicó',
        dims: { constancia: 0.5 },
        reason: 'Algún proyecto se te atasca cuando se complica',
        insight: { title: 'Te frenas cuando se complica', text: 'Si algo se atasca, lo recoloco sin que pierdas el hilo ni el ánimo.' },
      },
      {
        label: 'Casi nunca',
        dims: {},
        insight: { title: '¡Eres constante!', text: 'Con esa constancia podemos ir a por objetivos más grandes.', good: true },
      },
    ],
  },
  {
    id: 'bateria',
    icon: 'moon',
    kicker: 'Sé sincero/a',
    text: 'A las nueve de la noche, tu energía está…',
    options: [
      {
        label: 'En rojo: solo quiero sofá',
        dims: { energia: 1 },
        reason: 'Llegas a la noche sin energía',
        insight: {
          title: 'Tu batería se agota pronto',
          text: 'Protegeré tu descanso y te propondré menos cosas los días flojos. Dormir poco dos semanas afecta como una noche en vela.',
          source: 'Van Dongen et al., 2003',
        },
      },
      {
        label: 'A medias',
        dims: { energia: 0.5 },
        reason: 'Tu energía flojea al final del día',
        insight: { title: 'Energía justa', text: 'Pondré lo importante en tus mejores horas, con pausas cortas para recargar.' },
      },
      {
        label: 'Bien, aún me quedan ganas',
        dims: {},
        insight: { title: '¡Buena energía!', text: 'Aprovecharemos tus tardes para lo que te ilusiona.', good: true },
      },
    ],
  },
  {
    id: 'movil',
    icon: 'clock',
    kicker: 'Haz memoria',
    text: 'Te pones con algo importante. ¿Cuánto tardas en mirar el móvil?',
    options: [
      {
        label: 'Menos de 5 minutos',
        dims: { foco: 1 },
        reason: 'Miras el móvil a los pocos minutos de concentrarte',
        insight: {
          title: 'Tu atención se escapa enseguida',
          text: 'Tras cada interrupción se tarda unos 23 minutos en volver del todo. Tu coach te preparará antes de cada bloque de foco.',
          source: 'Gloria Mark, Universidad de California',
        },
      },
      {
        label: 'Unos 20 minutos',
        dims: { foco: 0.5 },
        reason: 'Tu concentración aguanta unos 20 minutos',
        insight: { title: 'Te concentras, con fugas', text: 'Bloques algo más cortos y una pausa a tiempo te harán rendir más.' },
      },
      {
        label: 'Aguanto una hora o más',
        dims: {},
        insight: { title: '¡Gran concentración!', text: 'La pondremos al servicio de lo que más te importa.', good: true },
      },
    ],
  },
  {
    id: 'prioridad',
    icon: 'star',
    kicker: 'Si pudieras…',
    text: 'Si tuvieras 5 horas más cada semana, ¿para qué serían?',
    options: [
      {
        label: 'Mi familia o mi pareja',
        priority: 'familia',
        dims: { culpa: 0.6 },
        reason: 'Si tuvieras más tiempo, sería para los tuyos',
        insight: {
          title: 'Lo primero, tu gente',
          text: 'Reservaré tiempo de calidad con los tuyos. La calidad pesa más que la cantidad.',
          source: 'Milkie, Nomaguchi y Denny, 2015',
        },
      },
      {
        label: 'Lo que me gusta hacer',
        priority: 'aficiones',
        dims: { ocio: 0.6 },
        reason: 'Echas de menos tiempo para lo que te gusta',
        insight: { title: 'Quieres volver a disfrutar', text: 'Tus aficiones tendrán hueco fijo cada semana, como cualquier cita.' },
      },
      {
        label: 'Un proyecto que llevo tiempo posponiendo',
        priority: 'proyecto',
        dims: { constancia: 0.4 },
        reason: 'Tienes un proyecto que llevas tiempo posponiendo',
        insight: {
          title: 'Tienes algo importante pendiente',
          text: 'Decidir cuándo y dónde lo harás lo cambia todo: el 62 % lo termina, frente al 22 %.',
          source: 'Gollwitzer y Brandstätter, 1997',
        },
      },
      {
        label: 'Para mí: descansar, moverme',
        priority: 'yo',
        dims: { yo: 0.6 },
        reason: 'Necesitas más tiempo para ti',
        insight: { title: 'Necesitas tiempo para ti', text: 'Bloquearé ratos para descansar, moverte y cuidarte. Sin culpa.' },
      },
    ],
  },
];

export interface QuizAnswers {
  name: string;
  /** opción elegida en cada pregunta */
  picks: Record<string, number>;
  /** escrito con sus palabras */
  project?: string;
  hobbies: string[];
  pending: string[];
  routine: Pick<Profile, 'wake' | 'bed' | 'works' | 'workStart' | 'workEnd' | 'chronotype'>;
}

export const priorityOf = (a: QuizAnswers): Priority | undefined => {
  const q = QUESTIONS.find((x) => x.id === 'prioridad')!;
  const k = a.picks.prioridad;
  return k == null ? undefined : q.options[k]?.priority;
};

export interface Persona {
  id: Dim | 'equilibrio';
  name: string;
  tagline: string;
  icon: IconName;
  /** dónde cojea (0..1 por dimensión) */
  scores: Record<Dim, number>;
  /** en qué le vamos a ayudar */
  help: { icon: IconName; text: string }[];
}

const PERSONAS: Record<Persona['id'], Omit<Persona, 'scores' | 'help'> & { help: Persona['help'] }> = {
  foco: {
    id: 'foco',
    name: 'Talento disperso',
    tagline: 'Tienes ideas y ganas de sobra, pero tu atención se reparte entre demasiadas cosas.',
    icon: 'spark',
    help: [
      { icon: 'clock', text: 'Bloques de foco con hora fija, protegidos de interrupciones.' },
      { icon: 'run', text: 'El coach te pondrá movimiento o calma justo antes, para llegar con la cabeza despejada.' },
      { icon: 'phone', text: 'Recordatorios suaves para dejar el móvil lejos mientras te concentras.' },
    ],
  },
  culpa: {
    id: 'culpa',
    name: 'Malabarista culpable',
    tagline: 'Quieres llegar a todo y a todos, y cuando estás en una cosa te pesa la otra.',
    icon: 'familia',
    help: [
      { icon: 'familia', text: 'Tiempo en familia reservado como una cita sagrada: sin culpa, porque ya está en el plan.' },
      { icon: 'calendar', text: 'Separación clara entre foco y familia para que cada momento sea de verdad.' },
      { icon: 'balance', text: 'Te enseño cada semana cómo vas en lo que te importa, para que veas que sí llegas.' },
    ],
  },
  ocio: {
    id: 'ocio',
    name: 'El que siempre se deja para después',
    tagline: 'Cumples con todo… menos contigo. Lo que te gusta siempre queda para «cuando tenga tiempo».',
    icon: 'aficiones',
    help: [
      { icon: 'aficiones', text: 'Tus aficiones tendrán hueco fijo cada semana, como cualquier otra cita.' },
      { icon: 'leaf', text: 'Cuando quede un hueco libre, te propondré primero algo que te guste.' },
      { icon: 'star', text: 'Celebraremos ese tiempo como un logro, no como un capricho.' },
    ],
  },
  constancia: {
    id: 'constancia',
    name: 'Arrancador nato',
    tagline: 'Empiezas con fuerza, pero el camino largo se hace cuesta arriba.',
    icon: 'proyectos',
    help: [
      { icon: 'proyectos', text: 'Tus proyectos se dividen en sesiones cortas y pasos pequeños: siempre sabrás lo siguiente.' },
      { icon: 'check', text: 'Progreso visible y celebraciones en cada hito para mantener las ganas.' },
      { icon: 'clock', text: 'Si un día no puede ser, lo recoloco sin que se pierda nada.' },
    ],
  },
  energia: {
    id: 'energia',
    name: 'Batería en reserva',
    tagline: 'Das mucho durante el día y llegas sin energía a lo que más te importa.',
    icon: 'moon',
    help: [
      { icon: 'moon', text: 'Tu descanso y tu hora de dormir quedan protegidos: nunca pondré tareas ahí.' },
      { icon: 'flame', text: 'Cada mañana me dices tu energía y ajusto cuánto te propongo.' },
      { icon: 'bienestar', text: 'Recargas cortas repartidas en el día (y una siesta de 10 min si la necesitas).' },
    ],
  },
  yo: {
    id: 'yo',
    name: 'Cuidador sin tiempo para sí',
    tagline: 'Cuidas de todo y de todos, pero tu propio tiempo es lo primero que sacrificas.',
    icon: 'autocuidado',
    help: [
      { icon: 'autocuidado', text: 'Un rato solo para ti reservado cada semana, aunque sea corto.' },
      { icon: 'leaf', text: 'Paseos y momentos al aire libre para bajar el estrés.' },
      { icon: 'balance', text: 'Te avisaré si una semana se te olvida cuidarte.' },
    ],
  },
  equilibrio: {
    id: 'equilibrio',
    name: 'Equilibrista',
    tagline: 'Llevas bastante bien el equilibrio. Ahora toca sacarle el máximo partido.',
    icon: 'balance',
    help: [
      { icon: 'spark', text: 'El coach combinará tus tareas para rendir más con el mismo tiempo.' },
      { icon: 'clock', text: 'Tus proyectos en tus mejores horas, según tu ritmo.' },
      { icon: 'star', text: 'Seguimiento semanal de lo que te importa, para que nada se descuide.' },
    ],
  },
};

export const DIM_LABEL: Record<Dim, string> = {
  foco: 'Concentración',
  culpa: 'Conciliación',
  ocio: 'Tiempo para lo que te gusta',
  constancia: 'Constancia',
  energia: 'Energía',
  yo: 'Tiempo para ti',
};

/** Puntúa cada dimensión de 0 (bien) a 1 (aquí cojeas): lo que suman tus respuestas sobre lo máximo posible */
export function scoreDims(a: QuizAnswers): Record<Dim, number> {
  const got: Record<Dim, number> = { foco: 0, culpa: 0, ocio: 0, constancia: 0, energia: 0, yo: 0 };
  const max: Record<Dim, number> = { foco: 0, culpa: 0, ocio: 0, constancia: 0, energia: 0, yo: 0 };
  for (const q of QUESTIONS) {
    const pick = a.picks[q.id];
    if (pick == null) continue;
    for (const d of Object.keys(got) as Dim[]) {
      const top = Math.max(0, ...q.options.map((o) => o.dims[d] ?? 0));
      if (!top) continue;
      max[d] += top;
      got[d] += q.options[pick]?.dims[d] ?? 0;
    }
  }
  const out = {} as Record<Dim, number>;
  for (const k of Object.keys(got) as Dim[]) out[k] = max[k] ? Math.min(1, got[k] / max[k]) : 0;
  return out;
}

/** Las frases de sus respuestas que explican su perfil */
export function reasonsFor(a: QuizAnswers, dims: Dim[]): string[] {
  const chosen = QUESTIONS.map((q) => (a.picks[q.id] != null ? q.options[a.picks[q.id]] : undefined)).filter((o): o is QuizOption => !!o?.reason);
  const weight = (o: QuizOption) => Math.max(0, ...dims.map((d, k) => (o.dims[d] ?? 0) * (dims.length - k)));
  return chosen
    .sort((x, y) => weight(y) - weight(x))
    .slice(0, 3)
    .map((o) => o.reason!);
}

export function personaFor(a: QuizAnswers): Persona {
  const scores = scoreDims(a);
  const ranked = (Object.keys(scores) as Dim[]).sort((x, y) => scores[y] - scores[x]);
  const top = scores[ranked[0]] >= 0.5 ? ranked[0] : 'equilibrio';
  const base = PERSONAS[top];
  const help = [...base.help];
  // el cuarto punto: lo segundo donde más cojea, o el coach
  const second = ranked.find((d) => d !== top && scores[d] >= 0.4);
  help.push(second ? PERSONAS[second].help[0] : { icon: 'spark', text: 'Tu coach combinará tus tareas para que rindas más con el mismo tiempo.' });
  return { ...base, scores, help: help.slice(0, 4) };
}

export interface ValueLine {
  area: ValueGoal['area'];
  hours: number;
  why: string;
  boosted: boolean;
}

export interface QuizPlan {
  profile: Partial<Profile>;
  tasks: NewTaskInput[];
  values: ValueGoal[];
  /** valores explicados («porque…») */
  valueLines: ValueLine[];
  persona: Persona;
  /** por qué ese perfil (sacado de sus respuestas) */
  reasons: string[];
  /** lo que ya está preparado en su plan */
  prepared: { icon: IconName; category: CategoryId; title: string; detail: string }[];
}

/** Convierte las respuestas en tu plan: valores explicados, proyecto, aficiones y pendientes */
export function planFromQuiz(a: QuizAnswers, today = todayKey()): QuizPlan {
  const persona = personaFor(a);
  const s = persona.scores;
  const prio = priorityOf(a);
  const lines: ValueLine[] = [];
  const tasks: NewTaskInput[] = [];
  const prepared: QuizPlan['prepared'] = [];
  const line = (area: ValueGoal['area'], hours: number, why: string, boosted = false) => lines.push({ area, hours: Math.round(hours * 2) / 2, why, boosted });

  // familia
  const famBoost = prio === 'familia' ? 1.5 : s.culpa >= 0.5 ? 1.25 : 1;
  line(
    'familia',
    Math.round(4 * famBoost),
    prio === 'familia' ? 'es a lo que más tiempo quieres dar' : s.culpa >= 0.5 ? 'para que estés con los tuyos sin culpa' : 'para no descuidar a los tuyos',
    famBoost > 1,
  );
  // tiempo para ti
  const me = 2 + (s.yo >= 0.5 ? 1 : 0) + (prio === 'yo' ? 1 : 0);
  line('autocuidado', me, me > 2 ? 'eres quien menos tiempo se dedica' : 'un rato para ti cada semana', me > 2);
  // bienestar
  const wb = s.energia >= 0.5 || prio === 'yo' ? 3 : 2;
  line('bienestar', wb, s.energia >= 0.5 ? 'para recargar tu energía' : 'para que el cuerpo acompañe', wb > 2);
  // aficiones
  const hobbyHours = 2 + (s.ocio >= 0.5 ? 1.5 : 0) + (prio === 'aficiones' ? 1 : 0);
  line('aficiones', hobbyHours, hobbyHours > 2 ? 'lo que te gusta siempre se queda para después' : 'para seguir disfrutando', hobbyHours > 2);
  // proyecto
  const project = a.project?.trim();
  let projectMinutes = 0;
  if (project) {
    const q = parseQuick(project, today);
    projectMinutes = q.totalMinutes ?? 20 * 60;
    const title = q.title || project;
    line('proyectos', Math.max(2, Math.round(projectMinutes / 60 / 6)), `para avanzar en «${title}» sin agobios`, true);
    tasks.push({
      title,
      category: q.category && ['proyectos', 'trabajo', 'aficiones'].includes(q.category) ? q.category : 'proyectos',
      kind: 'flexible',
      totalMinutes: projectMinutes,
      sessionMinutes: s.constancia >= 0.5 ? 45 : 60,
      deadline: q.deadline,
      isProject: true,
    });
    prepared.push({ icon: 'proyectos', category: 'proyectos', title, detail: `sesiones de ${s.constancia >= 0.5 ? '45 min' : '1 h'} en tus mejores horas` });
  }
  line('social', 2, 'para no perder el contacto con los tuyos');
  line('pareja', 2, 'tiempo de calidad en pareja');

  // aficiones con sus palabras
  const picked: RecurringSuggestion[] = a.hobbies
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => {
      const known = AFICION_SUGGESTIONS.find((x) => x.title.toLowerCase() === h.toLowerCase());
      if (known) return known;
      const cat = detectCategory(h) ?? 'aficiones';
      return { title: h.charAt(0).toUpperCase() + h.slice(1), icon: '', category: cat, minutes: 60, times: 1, timeOfDay: 'cualquiera' as const };
    });
  for (const h of spreadHobbies(picked, hobbyHours * 60)) {
    tasks.push({ title: h.title, category: h.category, kind: 'habito', totalMinutes: h.minutes, timesPerWeek: h.times, timeOfDay: h.timeOfDay, dayType: h.dayType });
    prepared.push({ icon: 'aficiones', category: h.category, title: h.title, detail: `${h.times}× por semana` });
  }

  // pendientes con sus palabras: los coloco esta semana
  for (const raw of a.pending.map((x) => x.trim()).filter(Boolean)) {
    const q = parseQuick(raw, today);
    const title = q.title || raw;
    const category = q.category ?? detectCategory(raw) ?? 'gestiones';
    const minutes = q.totalMinutes ?? estimateMinutes(title, category).minutes;
    tasks.push({ title, category, kind: 'flexible', totalMinutes: minutes, sessionMinutes: Math.min(60, minutes), deadline: q.deadline ?? addDays(today, 6) });
    prepared.push({ icon: 'check', category, title, detail: 'esta semana' });
  }

  // apoyos según dónde cojea
  if (s.foco >= 0.5 || project) tasks.push({ title: 'Moverme / ejercicio', category: 'bienestar', kind: 'habito', totalMinutes: 20, timesPerWeek: 3 });
  if (s.energia >= 0.5 || s.foco >= 0.5) tasks.push(RECHARGE_TASK);

  const profile: Partial<Profile> = {
    ...a.routine,
    name: a.name,
    defaultEnergy: s.energia >= 0.5 ? 50 : 60,
    relaxMinutes: s.energia >= 0.5 ? 90 : 60,
    weekendFocus: s.culpa >= 0.5 ? 'no' : 'poco',
    gentleWeekends: true,
  };
  const ranked = (Object.keys(s) as Dim[]).sort((x, y) => s[y] - s[x]);
  const values: ValueGoal[] = lines.map((l) => ({ area: l.area, hours: l.hours, per: 'semana' }));
  return {
    profile,
    tasks,
    values,
    valueLines: lines.sort((x, y) => Number(y.boosted) - Number(x.boosted)),
    persona,
    reasons: reasonsFor(a, ranked),
    prepared,
  };
}

/** Gotas por respuesta (se usan para regar el bonsái) */
export const DROPS_PER_ANSWER = 10;

export type PersonaState = NonNullable<AppState['persona']>;
