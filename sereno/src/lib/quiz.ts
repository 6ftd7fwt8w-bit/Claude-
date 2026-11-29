/**
 * El test inicial de Sereno: en vez de rellenar formularios, unas cuantas frases
 * con las que te identificas (o no) y cuatro preguntas rápidas. Con eso sacamos tu
 * perfil, dónde «cojeas» y ajustamos tu plan. Cada respuesta trae un dato curioso.
 */
import type { AppState, CategoryId, Profile, ValueGoal } from '../types';
import type { NewTaskInput } from './scheduler';
import { AFICION_SUGGESTIONS, spreadHobbies, type RecurringSuggestion } from './suggestions';
import { RECHARGE_TASK } from './mind';
import type { IconName } from '../components/Icons';

export type Dim = 'foco' | 'culpa' | 'ocio' | 'constancia' | 'energia' | 'yo';
export type Agree = 0 | 1 | 2; // no · a veces · sí, total

export interface Curiosity {
  text: string;
  source: string;
}

export interface Statement {
  id: string;
  dim: Dim;
  text: string;
  icon: IconName;
  fact: Curiosity;
}

export const STATEMENTS: Statement[] = [
  {
    id: 'otros',
    dim: 'foco',
    icon: 'run',
    text: 'Veo cómo otros avanzan en sus objetivos teniendo menos tiempo que yo, y yo no lo consigo.',
    fact: {
      text: 'No es falta de tiempo: casi todos calculamos mal. En un estudio, los estudiantes creían que acabarían su trabajo en 34 días y tardaron 55. Se llama «falacia de la planificación».',
      source: 'Buehler, Griffin y Ross, 1994',
    },
  },
  {
    id: 'culpa',
    dim: 'culpa',
    icon: 'familia',
    text: 'Cuando trabajo en mis proyectos me siento culpable por no estar con mi familia (o al revés).',
    fact: {
      text: 'Las personas que marcan límites claros («ahora trabajo, ahora familia») sienten menos conflicto entre ambas cosas. La culpa baja cuando cada cosa tiene su hueco.',
      source: 'Investigación de Ellen Kossek sobre gestión de límites',
    },
  },
  {
    id: 'aficiones',
    dim: 'ocio',
    icon: 'aficiones',
    text: 'No dedico tiempo a mis aficiones porque siempre hay algo más importante que hacer.',
    fact: {
      text: 'Mientras hacían algo de ocio que disfrutaban, las personas de un estudio se sentían un 34 % menos estresadas y un 18 % menos tristes.',
      source: 'Zawadzki et al., 2015 (Psychosomatic Medicine)',
    },
  },
  {
    id: 'terminar',
    dim: 'constancia',
    icon: 'proyectos',
    text: 'Empiezo muchas cosas con ganas, pero me cuesta terminarlas.',
    fact: {
      text: 'Las tareas a medias se quedan rondando la cabeza (efecto Zeigarnik). Basta con apuntar un plan concreto para terminarlas para que dejen de ocupar espacio mental.',
      source: 'Masicampo y Baumeister, 2011',
    },
  },
  {
    id: 'agotado',
    dim: 'energia',
    icon: 'moon',
    text: 'Llego al final del día sin energía para lo que de verdad me importa.',
    fact: {
      text: 'Dormir 6 horas durante dos semanas deteriora la atención tanto como pasar una noche entera sin dormir… y quien lo vive cree que está bien.',
      source: 'Van Dongen et al., 2003 (Sleep)',
    },
  },
  {
    id: 'movil',
    dim: 'foco',
    icon: 'phone',
    text: 'Me pongo a concentrarme y acabo mirando el móvil sin darme cuenta.',
    fact: {
      text: 'Después de una interrupción se tarda de media unos 23 minutos en volver del todo a lo que estabas haciendo.',
      source: 'Gloria Mark, Universidad de California',
    },
  },
  {
    id: 'yo',
    dim: 'yo',
    icon: 'autocuidado',
    text: 'Casi nunca tengo un rato solo para mí.',
    fact: {
      text: 'No hace falta mucho: 20 minutos en un entorno natural bajan de forma notable el cortisol, la hormona del estrés.',
      source: 'Hunter, Gillespie y Chen, 2019 (Frontiers in Psychology)',
    },
  },
];

/** Datos curiosos para las preguntas rápidas */
export const QUICK_FACTS: Record<'aficiones' | 'familia' | 'proyecto' | 'paraTi' | 'horario', Curiosity> = {
  aficiones: {
    text: 'Aprender algo nuevo y exigente como afición (fotografía, un instrumento…) mejoró la memoria de adultos en solo tres meses.',
    source: 'Park et al., 2014 (Psychological Science)',
  },
  familia: {
    text: 'La calidad pesa más que la cantidad: en un estudio con más de 1.600 familias, el número de horas de las madres con sus hijos no predijo cómo les iba a los niños; el tiempo de calidad, sí.',
    source: 'Milkie, Nomaguchi y Denny, 2015',
  },
  proyecto: {
    text: 'Decidir cuándo y dónde lo harás marca la diferencia: el 62 % de quienes lo decidieron acabaron la tarea, frente al 22 % de quienes no.',
    source: 'Gollwitzer y Brandstätter, 1997',
  },
  paraTi: {
    text: 'Tomarte tiempo para ti no es egoísta: descansar de verdad (desconectar del trabajo) se asocia a más energía y mejor rendimiento al día siguiente.',
    source: 'Sonnentag y Fritz, sobre recuperación psicológica',
  },
  horario: {
    text: 'Curioso: las ideas creativas surgen más fácilmente en tu hora menos buena del día, cuando tu mente filtra menos.',
    source: 'Wieth y Zacks, 2011 (Thinking & Reasoning)',
  },
};

export type FamilyNow = 'poco' | 'algo' | 'bastante' | 'mucho';
export type WantMore = 'mucho' | 'poco' | 'no';
export type MeTime = 'nada' | 'poco' | 'algo' | 'mucho';

export interface QuizAnswers {
  name: string;
  agree: Record<string, Agree>;
  hobbies: string[];
  familyNow?: FamilyNow;
  familyMore?: WantMore;
  project?: { title: string; minutes: number; deadline?: string };
  meTime?: MeTime;
  routine: Pick<Profile, 'wake' | 'bed' | 'works' | 'workStart' | 'workEnd' | 'chronotype'>;
}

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

/** Puntúa cada dimensión de 0 (bien) a 1 (aquí cojeas) */
export function scoreDims(a: QuizAnswers): Record<Dim, number> {
  const acc: Record<Dim, number[]> = { foco: [], culpa: [], ocio: [], constancia: [], energia: [], yo: [] };
  for (const st of STATEMENTS) {
    const v = a.agree[st.id];
    if (v != null) acc[st.dim].push(v / 2);
  }
  if (a.familyMore) acc.culpa.push(a.familyMore === 'mucho' ? 1 : a.familyMore === 'poco' ? 0.5 : 0);
  if (a.meTime) acc.yo.push({ nada: 1, poco: 0.7, algo: 0.3, mucho: 0 }[a.meTime]);
  const out = {} as Record<Dim, number>;
  for (const k of Object.keys(acc) as Dim[]) out[k] = acc[k].length ? acc[k].reduce((x, y) => x + y, 0) / acc[k].length : 0;
  return out;
}

export function personaFor(a: QuizAnswers): Persona {
  const scores = scoreDims(a);
  const ranked = (Object.keys(scores) as Dim[]).sort((x, y) => scores[y] - scores[x]);
  const top = scores[ranked[0]] >= 0.5 ? ranked[0] : 'equilibrio';
  const base = PERSONAS[top];
  const help = [...base.help];
  // un apoyo extra por la segunda cosa donde más cojea
  const second = ranked.find((d) => d !== top && scores[d] >= 0.5);
  if (second) help.push(PERSONAS[second].help[0]);
  return { ...base, scores, help: help.slice(0, 4) };
}

const FAMILY_WEEKLY: Record<FamilyNow, number> = { poco: 2, algo: 4, bastante: 8, mucho: 12 };

export interface QuizPlan {
  profile: Partial<Profile>;
  tasks: NewTaskInput[];
  values: ValueGoal[];
  persona: Persona;
  /** frases para la pantalla final («He ajustado…») */
  adjustments: { icon: IconName; text: string }[];
}

/** Convierte las respuestas en tu plan: valores, hábitos, aficiones y proyecto */
export function planFromQuiz(a: QuizAnswers): QuizPlan {
  const persona = personaFor(a);
  const s = persona.scores;
  const values: ValueGoal[] = [];
  const adjustments: QuizPlan['adjustments'] = [];
  const tasks: NewTaskInput[] = [];
  const goal = (area: CategoryId, hours: number, per: 'semana' | 'mes' = 'semana') => {
    values.push({ area: area as ValueGoal['area'], hours: Math.round(hours * 2) / 2, per });
  };

  // familia: lo que tienes ahora y si quieres más
  const famNow = FAMILY_WEEKLY[a.familyNow ?? 'algo'];
  const famMult = a.familyMore === 'mucho' ? 1.5 : a.familyMore === 'poco' ? 1.25 : 1;
  const fam = Math.max(2, Math.round(famNow * famMult));
  goal('familia', fam);
  if (famMult > 1) adjustments.push({ icon: 'familia', text: `Familia: de unas ${famNow} h a ${fam} h a la semana, reservadas como citas.` });

  // tiempo para ti
  const me = { nada: 2, poco: 2, algo: 3, mucho: 3 }[a.meTime ?? 'poco'] + (s.yo >= 0.5 ? 1 : 0);
  goal('autocuidado', me);
  if (s.yo >= 0.5) adjustments.push({ icon: 'autocuidado', text: `${me} h a la semana solo para ti, aunque sea en ratos cortos.` });

  // bienestar y vida social, siempre presentes
  goal('bienestar', s.energia >= 0.5 ? 3 : 2.5);
  goal('social', 2);
  goal('pareja', 2);

  // aficiones elegidas, con las horas repartidas
  const hobbyHours = s.ocio >= 0.5 ? 4 : 2.5;
  goal('aficiones', hobbyHours);
  const picked: RecurringSuggestion[] = a.hobbies.map(
    (h) => AFICION_SUGGESTIONS.find((x) => x.title === h) ?? { title: h, icon: '', category: 'aficiones', minutes: 60, times: 1, timeOfDay: 'cualquiera' },
  );
  const hobbies = spreadHobbies(picked, hobbyHours * 60);
  for (const h of hobbies)
    tasks.push({ title: h.title, category: 'aficiones', kind: 'habito', totalMinutes: h.minutes, timesPerWeek: h.times, timeOfDay: h.timeOfDay, dayType: h.dayType });
  if (hobbies.length) adjustments.push({ icon: 'aficiones', text: `${hobbies.map((h) => h.title).join(', ')}: ${hobbyHours} h a la semana repartidas en tus ratos libres.` });

  // proyecto
  if (a.project?.title) {
    goal('proyectos', Math.max(2, Math.round(a.project.minutes / 60 / 4)));
    tasks.push({
      title: a.project.title,
      category: 'proyectos',
      kind: 'flexible',
      totalMinutes: a.project.minutes,
      sessionMinutes: s.constancia >= 0.5 ? 45 : 60,
      deadline: a.project.deadline,
      isProject: true,
    });
    adjustments.push({
      icon: 'proyectos',
      text: `«${a.project.title}» en sesiones de ${s.constancia >= 0.5 ? '45 min (cortas, para no perder fuelle)' : '1 h'}, en tus mejores horas.`,
    });
  }

  // apoyos según dónde cojea
  if (s.foco >= 0.5 || a.project?.title) {
    tasks.push({ title: 'Moverme / ejercicio', category: 'bienestar', kind: 'habito', totalMinutes: 20, timesPerWeek: 3 });
    adjustments.push({ icon: 'run', text: '20 min de movimiento 3 veces por semana, que el coach colocará justo antes de tu foco.' });
  }
  if (s.energia >= 0.5 || s.foco >= 0.5) {
    tasks.push(RECHARGE_TASK);
    adjustments.push({ icon: 'bienestar', text: 'Recargas de 10 minutos para respirar o pasear entre bloques.' });
  }

  const profile: Partial<Profile> = {
    ...a.routine,
    name: a.name,
    // con poca energía, propongo menos carga y más desconexión
    defaultEnergy: s.energia >= 0.5 ? 50 : 60,
    relaxMinutes: s.energia >= 0.5 ? 90 : 60,
    weekendFocus: s.culpa >= 0.5 ? 'no' : 'poco',
    gentleWeekends: true,
  };
  if (s.energia >= 0.5) adjustments.push({ icon: 'moon', text: '1 h 30 min de desconexión protegida cada noche y días menos cargados.' });
  if (s.culpa >= 0.5) adjustments.push({ icon: 'calendar', text: 'Fines de semana libres de proyectos, para estar con los tuyos sin culpa.' });

  return { profile, tasks, values, persona, adjustments: adjustments.slice(0, 5) };
}

/** Gotas que gana por completar el test (las usa en su bonsái) */
export const DROPS_PER_ANSWER = 5;

export function quizDrops(answered: number): number {
  return answered * DROPS_PER_ANSWER;
}

export type PersonaState = NonNullable<AppState['persona']>;
