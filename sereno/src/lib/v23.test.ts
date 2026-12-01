import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState } from '../types';
import { addTask, editTask, setAreaTarget, type Ctx } from './scheduler';
import { areaMinutes, areaOf, targetStatus } from './areas';
import { addDays, weekStart, weekday } from './time';
import { retoToTask } from '../components/Welcome';

const TODAY = '2026-11-30'; // lunes
const ctx: Ctx = { today: TODAY, now: 8 * 60 };
const base = (): AppState => ({ ...emptyState(), profile: { ...DEFAULT_PROFILE, works: false, name: 'P', createdAt: TODAY } });
const week = (s: AppState, id: string) => s.sessions.filter((x) => x.taskId === id && x.date >= weekStart(TODAY) && x.date <= addDays(weekStart(TODAY), 6));

describe('días en los que puede caer', () => {
  it('3 veces por semana entre L–V: 3 sesiones, solo esos días', () => {
    const r = addTask(base(), { title: 'Inglés', category: 'proyectos', kind: 'habito', totalMinutes: 30, timesPerWeek: 3, days: [1, 2, 3, 4, 5] }, ctx);
    const ss = week(r.state, r.state.tasks[0].id);
    expect(ss.length).toBe(3);
    for (const x of ss) expect([1, 2, 3, 4, 5]).toContain(weekday(x.date));
  });
  it('editar de 5 a 3 veces se refleja', () => {
    let s = addTask(base(), { title: 'Ejercicio', category: 'bienestar', kind: 'habito', totalMinutes: 30, timesPerWeek: 5 }, ctx).state;
    const id = s.tasks[0].id;
    expect(week(s, id).length).toBe(5);
    s = editTask(s, id, { timesPerWeek: 3 }, ctx).state;
    expect(week(s, id).length).toBe(3);
  });
  it('el reto de la encuesta respeta las veces aunque marques más días', () => {
    const t = retoToTask({ title: 'Nadar', freq: 'semana', times: 3, minutes: 45, when: 'any', days: [1, 2, 3, 4, 5], pref: 'cualquiera', from: 0, to: 0, hours: 0, deadline: TODAY, category: 'bienestar' });
    expect(t.timesPerWeek).toBe(3);
    expect(t.days).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('franja preferida y deporte', () => {
  it('«de 7 a 9» coloca la tarea en esa franja', () => {
    const r = addTask(base(), { title: 'Leer', category: 'autocuidado', kind: 'habito', totalMinutes: 30, timesPerWeek: 3, after: 7 * 60 + 45, before: 9 * 60 }, ctx);
    for (const x of r.state.sessions) {
      expect(x.start).toBeGreaterThanOrEqual(7 * 60 + 45);
      expect(x.start + x.duration).toBeLessThanOrEqual(9 * 60);
    }
  });
  it('el deporte no acaba más tarde de las 21:30', () => {
    let s: AppState = { ...base(), profile: { ...base().profile!, bed: 60, wake: 9 * 60 } };
    // llenamos el día hasta las 20:00 para empujarlo hacia la noche
    s = addTask(s, { title: 'Bloque', category: 'gestiones', kind: 'evento', totalMinutes: 10 * 60, date: TODAY, start: 10 * 60 }, ctx).state;
    const r = addTask(s, { title: 'Andar en la cinta', category: 'bienestar', kind: 'habito', totalMinutes: 45, timesPerWeek: 7 }, ctx);
    for (const x of r.state.sessions.filter((y) => y.taskId === r.state.tasks[1].id)) expect(x.start + x.duration).toBeLessThanOrEqual(21 * 60 + 30);
  });
});

describe('áreas de la vida y límites', () => {
  it('cada tarea cae en su área', () => {
    expect(areaOf({ category: 'familia' })).toBe('relaciones');
    expect(areaOf({ category: 'aficiones', role: 'banalidad' })).toBe('banalidades');
    expect(areaOf({ category: 'bienestar' })).toBe('salud');
  });
  it('un límite de banalidades al mes recorta lo planificado', () => {
    let s = addTask(base(), { title: 'Videojuegos', category: 'aficiones', kind: 'habito', totalMinutes: 120, timesPerWeek: 5, role: 'banalidad' }, ctx).state;
    const [from, to] = ['2026-11-01', '2026-12-31'];
    expect(areaMinutes(s, from, to, 'plan', TODAY).banalidades).toBeGreaterThanOrEqual(10 * 120);
    s = setAreaTarget(s, 'banalidades', { kind: 'max', hours: 4 }, ctx).state;
    const dec = areaMinutes(s, '2026-12-01', '2026-12-31', 'plan', TODAY).banalidades;
    expect(dec).toBeLessThanOrEqual(4 * 60);
    expect(targetStatus(5 * 60, { kind: 'max', hours: 4 })?.over).toBe(true);
  });
});
