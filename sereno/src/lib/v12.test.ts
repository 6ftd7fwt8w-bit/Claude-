import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState, type Session, type Task } from '../types';
import type { Ctx } from './scheduler';
import { applyCombo, coachCombos, comboLinks, STUDIES } from './coach';

const TODAY = '2026-11-28'; // sábado: sin trabajo
const ctx: Ctx = { today: TODAY, now: 8 * 60 };

const task = (id: string, title: string, category: Task['category'], kind: Task['kind'] = 'habito'): Task => ({
  id,
  title,
  category,
  kind,
  totalMinutes: 60,
  sessionMinutes: 60,
  createdAt: TODAY,
});
const session = (id: string, taskId: string, start: number, duration: number): Session => ({ id, taskId, date: TODAY, start, duration, status: 'planned' });

function base(tasks: Task[], sessions: Session[], energy = 60): AppState {
  return {
    ...emptyState(),
    profile: { ...DEFAULT_PROFILE, name: 'T', createdAt: TODAY, works: false },
    tasks,
    sessions,
    energy: { [TODAY]: energy },
  };
}

describe('coach: combinaciones con base científica', () => {
  it('propone moverte justo antes de tu bloque de foco y lo combina', () => {
    const s = base(
      [task('p', 'Láminas Shei', 'proyectos', 'flexible'), task('m', 'Moverme / ejercicio', 'bienestar')],
      [session('sp', 'p', 11 * 60, 60), session('sm', 'm', 18 * 60, 30)],
    );
    const combos = coachCombos(s, TODAY, ctx);
    const mover = combos.find((c) => c.rule === 'mover')!;
    expect(mover).toBeTruthy();
    expect(mover.partner).toMatchObject({ session: { id: 'sm' }, start: 10 * 60 + 30, when: 'antes' });
    expect(mover.done).toBe(false);
    const r = applyCombo(s, mover, ctx);
    expect(r.state.sessions.find((x) => x.id === 'sm')).toMatchObject({ start: 10 * 60 + 30 });
    expect(r.message).toMatch(/justo antes de «Láminas Shei»/);
    // ya combinado: aparece como hecho y se dibuja en la línea del día
    expect(coachCombos(r.state, TODAY, ctx).find((c) => c.rule === 'mover')?.done).toBe(true);
    expect(comboLinks(r.state, TODAY, ctx).get('sp')).toBe('mover');
  });

  it('si no tienes ejercicio ese día, te propone añadir 20 min de movimiento', () => {
    const s = base([task('p', 'Estudiar', 'proyectos', 'flexible')], [session('sp', 'p', 11 * 60, 60)]);
    const mover = coachCombos(s, TODAY, ctx).find((c) => c.rule === 'mover')!;
    expect(mover.partner).toMatchObject({ minutes: 20, start: 10 * 60 + 40 });
    const r = applyCombo(s, mover, ctx);
    const added = r.state.tasks.find((t) => t.title.startsWith('Activarte'))!;
    expect(r.state.sessions.find((x) => x.taskId === added.id)).toMatchObject({ start: 10 * 60 + 40, duration: 20 });
  });

  it('después de mucho foco, un paseo verde (≈ +20 % de atención, Berman 2008)', () => {
    const s = base([task('p', 'Proyecto', 'proyectos', 'flexible')], [session('a', 'p', 10 * 60, 60), session('b', 'p', 16 * 60, 60)]);
    const paseo = coachCombos(s, TODAY, ctx).find((c) => c.rule === 'paseo')!;
    expect(paseo.partner).toMatchObject({ when: 'despues', start: 17 * 60 });
    expect(STUDIES.paseo.source).toMatch(/Berman/);
  });

  it('con poca energía sugiere una siesta de 10 minutos después de comer', () => {
    const s = base([], [], 40);
    expect(coachCombos(s, TODAY, ctx).some((c) => c.rule === 'siesta')).toBe(true);
    expect(coachCombos(base([], [], 80), TODAY, ctx).some((c) => c.rule === 'siesta')).toBe(false);
  });

  it('antes de algo creativo, caminar', () => {
    const s = base([task('d', 'Dibujar o pintar', 'aficiones')], [session('sd', 'd', 17 * 60, 60)]);
    expect(coachCombos(s, TODAY, ctx).find((c) => c.rule === 'crear')?.partner?.start).toBe(16 * 60 + 45);
  });

  it('si justo antes no cabe (vuelves del trabajo), retrasa un poco el foco para meter el movimiento', () => {
    const MON = '2026-11-30';
    const s: AppState = {
      ...base([task('p', 'Láminas', 'proyectos', 'flexible')], []),
      sessions: [{ id: 'sp', taskId: 'p', date: MON, start: 18 * 60 + 30, duration: 60, status: 'planned' }],
      profile: { ...DEFAULT_PROFILE, name: 'T', createdAt: TODAY, works: true, commute: 30 },
    };
    const c = coachCombos(s, MON, { today: MON, now: 8 * 60 }).find((x) => x.rule === 'mover')!;
    expect(c).toMatchObject({ shiftFocusTo: 18 * 60 + 50, partner: { start: 18 * 60 + 30 } });
    const r = applyCombo(s, c, { today: MON, now: 8 * 60 });
    expect(r.state.sessions.find((x) => x.id === 'sp')?.start).toBe(18 * 60 + 50);
    expect(r.message).toMatch(/pasa a las 18:50/);
  });
});
