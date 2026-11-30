import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState, type Task } from '../types';
import { addTask, doneMinutes, type Ctx } from './scheduler';
import { logProgress } from './kinds';
import { AUTO_RULES, STUDIES } from './coach';
import { addDays, weekday } from './time';
import { detect, toInput } from '../components/SimpleAdd';

const TODAY = '2026-11-30';
const ctx: Ctx = { today: TODAY, now: 8 * 60 };
const base = (): AppState => ({ ...emptyState(), profile: { ...DEFAULT_PROFILE, works: false, name: 'P', createdAt: TODAY } });

describe('¿cuánto tiempo le has dedicado?', () => {
  it('en un proyecto, lo dedicado suma y lo que falta se recoloca', () => {
    const r0 = addTask(base(), { title: 'Crear una app', category: 'proyectos', kind: 'flexible', totalMinutes: 240, sessionMinutes: 60, deadline: addDays(TODAY, 30), isProject: true }, ctx);
    const t = r0.state.tasks[0] as Task;
    const first = r0.state.sessions.filter((x) => x.taskId === t.id).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0];
    const r = logProgress(r0.state, first.id, 20, ctx);
    expect(doneMinutes(r.state, t.id)).toBe(20);
    const planned = r.state.sessions.filter((x) => x.taskId === t.id && x.status === 'planned').reduce((m, x) => m + x.duration, 0);
    expect(planned).toBe(220);
    expect(r.message).toMatch(/llevas un 8 %/);
  });

  it('dedicar más de lo previsto descuenta de las próximas', () => {
    const r0 = addTask(base(), { title: 'Crear una app', category: 'proyectos', kind: 'flexible', totalMinutes: 240, sessionMinutes: 60, deadline: addDays(TODAY, 30), isProject: true }, ctx);
    const t = r0.state.tasks[0] as Task;
    const first = r0.state.sessions.filter((x) => x.taskId === t.id).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0];
    const r = logProgress(r0.state, first.id, 120, ctx);
    const planned = r.state.sessions.filter((x) => x.taskId === t.id && x.status === 'planned').reduce((m, x) => m + x.duration, 0);
    expect(planned).toBe(120);
  });

  it('en un hábito cuenta como hecho con el tiempo real; 0 lo recoloca', () => {
    const r0 = addTask(base(), { title: 'Abdominales', category: 'bienestar', kind: 'habito', totalMinutes: 30, timesPerWeek: 2 }, ctx);
    const s = r0.state.sessions[0];
    const r = logProgress(r0.state, s.id, 10, ctx);
    const after = r.state.sessions.find((x) => x.id === s.id)!;
    expect(after.status).toBe('done');
    expect(after.duration).toBe(10);
    expect(r.state.drops).toBeGreaterThan(r0.state.drops);
    const r2 = logProgress(r0.state, s.id, 0, ctx);
    expect(r2.state.sessions.find((x) => x.id === s.id)).toBeUndefined();
  });
});

describe('sin respirar en el coach', () => {
  it('no hay regla de respirar', () => {
    expect(AUTO_RULES).not.toContain('respirar');
    expect(Object.keys(STUDIES)).not.toContain('respirar');
  });
});

describe('proyectos en días concretos', () => {
  it('solo coloca sesiones en los días marcados', () => {
    const r = addTask(base(), { title: 'Maqueta', category: 'aficiones', kind: 'flexible', totalMinutes: 300, sessionMinutes: 60, days: [2, 4], isProject: true }, ctx);
    const ss = r.state.sessions.filter((x) => x.taskId === r.state.tasks[0].id);
    expect(ss.length).toBeGreaterThan(0);
    for (const x of ss) expect([2, 4]).toContain(weekday(x.date));
  });
});

describe('añadir: detecto qué tipo de cosa es', () => {
  const st = base();
  it('cita médica con hora → una vez, a esa hora', () => {
    const f = detect('Médico el jueves a las 10:30', st);
    expect(f.kind).toBe('una');
    expect(f.at).toBe(10 * 60 + 30);
    expect(toInput(f, TODAY).kind).toBe('evento');
  });
  it('gimnasio lunes y miércoles → se repite esos días', () => {
    const f = detect('Gimnasio lunes y miércoles a las 19', st);
    expect(f.kind).toBe('repite');
    expect(f.days.sort()).toEqual([1, 3]);
    const t = toInput(f, TODAY);
    expect(t.kind).toBe('habito');
    expect(t.days).toEqual([1, 3]);
    expect(t.fixedStart).toBe(19 * 60);
  });
  it('3 veces por semana → se repite sin días fijos', () => {
    const f = detect('Correr 3 veces por semana', st);
    expect(f.kind).toBe('repite');
    expect(toInput(f, TODAY).timesPerWeek).toBe(3);
  });
  it('algo de muchas horas → proyecto', () => {
    const f = detect('Preparar la mudanza 10 horas', st);
    expect(f.kind).toBe('proyecto');
    expect(toInput(f, TODAY).totalMinutes).toBe(600);
  });
});

describe('títulos limpios al añadir', () => {
  it('quita los días del título', () => {
    expect(detect('Gimnasio lunes y miércoles a las 19', { ...emptyState(), profile: { ...DEFAULT_PROFILE, name: 'P' } }).title).toBe('Gimnasio');
  });
});
