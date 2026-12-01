import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState } from '../types';
import { addTask, type Ctx } from './scheduler';
import { AREA_COLOR, PROJECT_COLOR, colorOf } from './kinds';

const TODAY = '2026-12-01';
const ctx: Ctx = { today: TODAY, now: 8 * 60 };
const base = (): AppState => ({ ...emptyState(), profile: { ...DEFAULT_PROFILE, works: false, name: 'P', createdAt: TODAY } });

describe('colores', () => {
  it('el ejercicio (salud) y un proyecto no comparten color', () => {
    let s = addTask(base(), { title: 'Hacer ejercicio', category: 'bienestar', kind: 'habito', totalMinutes: 30, timesPerWeek: 3 }, ctx).state;
    s = addTask(s, { title: 'Crear una app', category: 'proyectos', kind: 'flexible', totalMinutes: 600, sessionMinutes: 60, isProject: true }, ctx).state;
    expect(colorOf(s, s.tasks[0], TODAY)).toBe(AREA_COLOR.salud);
    expect(colorOf(s, s.tasks[1], TODAY)).toBe(PROJECT_COLOR);
    expect(AREA_COLOR.salud).not.toBe(PROJECT_COLOR);
  });
  it('todas las áreas tienen un color distinto', () => {
    const cols = Object.values(AREA_COLOR);
    expect(new Set(cols).size).toBe(cols.length);
  });
});

describe('añadir algo puntual', () => {
  it('lo que choca se recoloca y lo que puso Sereno se quita', () => {
    let s = addTask(base(), { title: 'Paseo de recarga', category: 'bienestar', kind: 'flexible', totalMinutes: 20, sessionMinutes: 20, deadline: TODAY }, ctx).state;
    s = { ...s, tasks: s.tasks.map((t) => ({ ...t, coach: true })) };
    const sug = s.sessions[0];
    s = addTask(s, { title: 'Médico', category: 'autocuidado', kind: 'evento', totalMinutes: 60, date: sug.date, start: sug.start }, ctx).state;
    expect(s.sessions.some((x) => x.id === sug.id)).toBe(false);
    expect(s.sessions.filter((x) => x.taskId === sug.taskId).length).toBe(0);
  });
});
