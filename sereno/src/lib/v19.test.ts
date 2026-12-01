import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState, type Task } from '../types';
import { addTask, type Ctx } from './scheduler';
import { PROJECT_COLOR, URGENCY_COLOR, colorOf, postponeWithProgress, urgencyOf } from './kinds';
import { buildPlan, dutyTasks, profileWithDuties } from './onboard';
import { addDays } from './time';

const TODAY = '2026-11-30';
const ctx: Ctx = { today: TODAY, now: 8 * 60 };
const base = (): AppState => ({ ...emptyState(), profile: { ...DEFAULT_PROFILE, works: false, name: 'P', createdAt: TODAY } });
const proj = (s: AppState, total: number, deadline?: string) => {
  const r = addTask(s, { title: 'Crear una app', category: 'proyectos', kind: 'flexible', totalMinutes: total, sessionMinutes: 60, deadline, isProject: true, role: 'aspiracion' }, ctx);
  return { state: r.state, task: r.state.tasks[r.state.tasks.length - 1] as Task };
};

describe('semáforo de proyectos', () => {
  it('con mucho margen va en verde; con poco, en rojo', () => {
    const a = proj(base(), 10 * 60, addDays(TODAY, 60));
    expect(urgencyOf(a.state, a.task, TODAY).level).toBe('verde');
    const b = proj(base(), 20 * 60, addDays(TODAY, 4));
    expect(urgencyOf(b.state, b.task, TODAY).level).toBe('rojo');
    // los proyectos van siempre en azul; la urgencia va en su punto de color
    expect(colorOf(b.state, b.task, TODAY)).toBe(PROJECT_COLOR);
    expect(URGENCY_COLOR.rojo).toBe('#E0574A');
  });

  it('cada dos aplazamientos sube un nivel', () => {
    const a = proj(base(), 10 * 60, addDays(TODAY, 60));
    const t = { ...a.task, postponed: 4 };
    expect(urgencyOf({ ...a.state, tasks: [t] }, t, TODAY).level).toBe('naranja');
  });
});

describe('aplazar preguntando cuánto has avanzado', () => {
  it('la mitad hecha cuenta como progreso y lo que falta se recoloca', () => {
    const a = proj(base(), 4 * 60, addDays(TODAY, 30));
    const first = a.state.sessions.filter((x) => x.taskId === a.task.id).sort((x, y) => x.date.localeCompare(y.date) || x.start - y.start)[0];
    const r = postponeWithProgress(a.state, first.id, 0.5, ctx);
    // la sesión puede haberse alargado para aprovechar el hueco: la mitad de lo que dure
    const half = Math.max(5, Math.round((first.duration * 0.5) / 5) * 5);
    expect(r.message).toMatch(new RegExp(`\\+${Math.max(1, Math.round((half / 240) * 100))} %`));
    expect(urgencyOf(r.state, r.state.tasks[0], TODAY).pct).toBeCloseTo(half / 240, 2);
    const planned = r.state.sessions.filter((x) => x.taskId === a.task.id && x.status === 'planned').reduce((m, x) => m + x.duration, 0);
    expect(planned).toBe(240 - half);
    expect(r.state.tasks[0].postponed).toBe(1);
  });
});

describe('montaje inicial', () => {
  it('las rocas van a su hora y el trabajo es horario; sin trabajo, no hay trabajo', () => {
    const duties = [
      { title: 'Llevar a los niños al cole', days: [1, 2, 3, 4, 5], start: 510, end: 540, category: 'familia' as const },
      { title: 'Cenar', days: [1, 2, 3, 4, 5, 6, 0], start: 1260, end: 1305, category: 'hogar' as const },
    ];
    const p = profileWithDuties({ ...DEFAULT_PROFILE, name: 'Pablo' }, duties);
    expect(p.works).toBe(false);
    expect(p.dinnerDuration).toBe(0);
    const st = buildPlan(null, p, dutyTasks(duties), ctx);
    const cole = st.tasks.find((t) => t.title.startsWith('Llevar'))!;
    expect(cole.role).toBe('obligacion');
    expect(st.sessions.filter((s) => s.taskId === cole.id).every((s) => s.start === 510)).toBe(true);
  });
});

describe('retos escritos a mano', async () => {
  it('«Abdominales 2 días por semana» se entiende sin ensuciar el título', async () => {
    const { parseQuick } = await import('./parse');
    const q = parseQuick('Abdominales 2 veces por semana', TODAY);
    expect(q).toMatchObject({ title: 'Abdominales', timesPerWeek: 2 });
  });
});
