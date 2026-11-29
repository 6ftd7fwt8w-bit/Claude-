import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState, type Session, type Task } from '../types';
import { personaFor, planFromQuiz, STATEMENTS, type QuizAnswers } from './quiz';
import { autoCoach } from './coach';
import { moveSession } from './scheduler';

const TODAY = '2026-11-28';
const answers = (agree: Record<string, 0 | 1 | 2>, extra: Partial<QuizAnswers> = {}): QuizAnswers => ({
  name: 'Lucía',
  agree,
  hobbies: [],
  routine: { wake: 420, bed: 1410, works: true, workStart: 540, workEnd: 1080, chronotype: 'neutro' },
  ...extra,
});

describe('test de perfil', () => {
  it('todas las frases tienen su dato curioso con fuente', () => {
    for (const s of STATEMENTS) expect(s.fact.source.length).toBeGreaterThan(5);
  });

  it('si se siente culpable y quiere más tiempo en familia: Malabarista culpable, con más horas de familia', () => {
    const a = answers({ culpa: 2, otros: 0, aficiones: 1 }, { familyNow: 'algo', familyMore: 'mucho' });
    expect(personaFor(a).name).toBe('Malabarista culpable');
    const plan = planFromQuiz(a);
    expect(plan.values.find((g) => g.area === 'familia')).toMatchObject({ hours: 6, per: 'semana' });
    expect(plan.profile.weekendFocus).toBe('no');
  });

  it('si se distrae: Talento disperso, con movimiento y recargas para el coach', () => {
    const plan = planFromQuiz(answers({ otros: 2, movil: 2 }));
    expect(plan.persona.id).toBe('foco');
    expect(plan.tasks.some((t) => t.title === 'Moverme / ejercicio')).toBe(true);
  });

  it('aficiones elegidas y proyecto se convierten en tareas', () => {
    const plan = planFromQuiz(answers({ aficiones: 2 }, { hobbies: ['Videojuegos', 'Fotografía'], project: { title: 'Escribir mi libro', minutes: 1200 } }));
    expect(plan.persona.id).toBe('ocio');
    expect(plan.tasks.filter((t) => t.category === 'aficiones').map((t) => t.title)).toEqual(['Videojuegos', 'Fotografía']);
    expect(plan.tasks.find((t) => t.title === 'Escribir mi libro')).toMatchObject({ kind: 'flexible', totalMinutes: 1200, isProject: true });
  });

  it('sin problemas claros: Equilibrista', () => {
    expect(personaFor(answers({ otros: 0, culpa: 0, aficiones: 0 })).id).toBe('equilibrio');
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
