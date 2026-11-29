import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState, type Session, type Task } from '../types';
import { personaFor, planFromQuiz, QUESTIONS, type QuizAnswers } from './quiz';
import { autoCoach } from './coach';
import { moveSession } from './scheduler';

const TODAY = '2026-11-28';
const pick = (choices: Record<string, string>): Record<string, number> =>
  Object.fromEntries(Object.entries(choices).map(([id, label]) => [id, QUESTIONS.find((q) => q.id === id)!.options.findIndex((o) => o.label.startsWith(label))]));
const answers = (choices: Record<string, string>, extra: Partial<QuizAnswers> = {}): QuizAnswers => ({
  name: 'Lucía',
  picks: pick(choices),
  hobbies: [],
  pending: [],
  routine: { wake: 420, bed: 1410, works: true, workStart: 540, workEnd: 1080, chronotype: 'neutro' },
  ...extra,
});

describe('test de perfil', () => {
  it('6 preguntas, y cada respuesta tiene su comentario personal', () => {
    expect(QUESTIONS).toHaveLength(6);
    for (const q of QUESTIONS) for (const o of q.options) expect(o.insight.title.length).toBeGreaterThan(5);
  });

  it('contesta al trabajo cenando y daría más tiempo a su familia: Malabarista culpable, con el porqué y valores explicados', () => {
    const a = answers({ tarde: 'Algo que me encanta', bateria: 'Bien', movil: 'Aguanto', abandonar: 'Casi nunca', mensaje: 'Contesto ya', prioridad: 'Mi familia' });
    const plan = planFromQuiz(a, TODAY);
    expect(plan.persona.name).toBe('Malabarista culpable');
    expect(plan.reasons[0]).toMatch(/trabajo incluso cenando/);
    const fam = plan.valueLines.find((l) => l.area === 'familia')!;
    expect(fam).toMatchObject({ hours: 6, boosted: true });
    expect(fam.why).toMatch(/más tiempo quieres dar/);
    expect(plan.persona.help).toHaveLength(4);
    expect(plan.profile.weekendFocus).toBe('no');
  });

  it('mira el móvil enseguida: Talento disperso, con movimiento para el coach', () => {
    const plan = planFromQuiz(answers({ movil: 'Menos de 5', tarde: 'Miro el móvil' }), TODAY);
    expect(plan.persona.id).toBe('foco');
    expect(plan.tasks.some((t) => t.title === 'Moverme / ejercicio')).toBe(true);
  });

  it('lo que escribe con sus palabras se convierte en proyecto, aficiones y pendientes categorizados', () => {
    const plan = planFromQuiz(
      answers({ tarde: 'Adelanto', prioridad: 'Lo que me gusta' }, { project: 'Escribir mi libro 30h', hobbies: ['tocar la guitarra', 'Fotografía'], pending: ['Renovar el DNI'] }),
      TODAY,
    );
    expect(plan.tasks.find((t) => t.isProject)).toMatchObject({ title: 'Escribir mi libro', totalMinutes: 1800 });
    expect(plan.tasks.filter((t) => t.kind === 'habito' && t.category === 'aficiones').map((t) => t.title)).toEqual(['Tocar la guitarra', 'Fotografía']);
    expect(plan.tasks.find((t) => t.title === 'Renovar el DNI')).toMatchObject({ kind: 'flexible', category: 'gestiones' });
    expect(plan.prepared.length).toBe(4);
  });

  it('sin problemas claros: Equilibrista', () => {
    expect(personaFor(answers({ tarde: 'Algo que me encanta', abandonar: 'Casi nunca', mensaje: 'Ni lo miro', bateria: 'Bien', movil: 'Aguanto' })).id).toBe('equilibrio');
  });
});

describe('coach automático', () => {
  const task = (id: string, title: string, category: Task['category'], kind: Task['kind'] = 'habito'): Task => ({ id, title, category, kind, totalMinutes: 60, sessionMinutes: 60, createdAt: TODAY });
  const ses = (id: string, taskId: string, start: number, duration: number): Session => ({ id, taskId, date: TODAY, start, duration, status: 'planned' });
  const base = (): AppState => ({
    ...emptyState(),
    profile: { ...DEFAULT_PROFILE, name: 'T', createdAt: TODAY, works: false },
    tasks: [task('p', 'Láminas', 'proyectos', 'flexible'), task('m', 'Moverme / ejercicio', 'bienestar')],
    sessions: [ses('sp', 'p', 11 * 60, 60), ses('sm', 'm', 18 * 60, 30)],
    energy: { [TODAY]: 70 },
  });
  const ctx = { today: TODAY, now: 8 * 60 };

  it('combina solo y una sola vez: si luego lo mueves, respeta tu decisión', () => {
    const r = autoCoach(base(), ctx);
    expect(r.applied.length).toBeGreaterThan(0);
    expect(r.state.sessions.find((x) => x.id === 'sm')?.start).toBe(10 * 60 + 30);
    // la persona lo vuelve a mover por la tarde: el coach no lo deshace
    const moved = moveSession(r.state, 'sm', TODAY, 18 * 60, ctx).state;
    const again = autoCoach(moved, ctx);
    expect(again.state.sessions.find((x) => x.id === 'sm')?.start).toBe(18 * 60);
  });

  it('se puede apagar', () => {
    const s = base();
    s.profile = { ...s.profile!, autoCoach: false };
    expect(autoCoach(s, ctx).applied).toHaveLength(0);
  });
});
