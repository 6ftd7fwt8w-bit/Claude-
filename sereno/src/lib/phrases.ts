export const DAILY_PHRASES = [
  'Hoy no hace falta comerse el mundo. Con un bocado vale.',
  'Tu sofá te echa de menos, pero tus proyectos más.',
  'Plan del día: hacerlo bien, no hacerlo todo.',
  'Si no te mueves, te mueven. Hoy decides tú.',
  'Primero lo importante. El móvil, para luego.',
  'Pequeños pasos, grandes cambios. Y un café entre medias.',
  'Organizado y con estilo: así da gusto.',
  'Menos «el lunes empiezo», más «hoy le doy un rato».',
  'Tu yo del futuro ya te está aplaudiendo.',
  'Las rocas, en su sitio. Lo demás, a tu ritmo.',
  'No es falta de tiempo: es que ahora lo tienes ordenado.',
  'Descansar también cuenta. Y mucho.',
  'Hoy toca brillar. O al menos no estrellarse.',
  'Un rato bien aprovechado vale más que un día a medias.',
  'Tus banalidades también son sagradas. Palabra.',
  'Respira. Lo tienes todo bajo control (y si no, lo recoloco yo).',
  'A tope, pero sin quemarse. Ese es el plan.',
  'Hoy, versión mejorada de ti. Sin parches.',
  'Lo que no se planifica, se queda en «algún día».',
  'Despacito y con buena letra: así se llega lejos.',
];

export const DONE_PHRASES = [
  '¡Toma ya! Una menos.',
  '¡Máquina! Tu bonsái estrena hoja.',
  'Hecho y bien hecho. Así se hace.',
  '¡Boom! Tachado de la lista.',
  'Esto va como un tiro.',
  'Tu yo del futuro te manda un abrazo.',
  '¡Eso es! Paso a paso se llega a todo.',
  '¡Crack! Una hoja más para tu bonsái.',
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function phraseOfDay(date: string): string {
  return DAILY_PHRASES[hash(date) % DAILY_PHRASES.length];
}

export function randomDonePhrase(): string {
  return DONE_PHRASES[Math.floor(Math.random() * DONE_PHRASES.length)];
}
