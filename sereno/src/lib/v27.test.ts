import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState } from '../types';
import { addTask, freeWindows, moveSession, setAreaTargets, type Ctx } from './scheduler';
import { areaMinutes } from './areas';
import { addDays, weekday } from './time';

const TODAY = '2026-12-01'; // martes
const ctx: Ctx = { today: TODAY, now: 8 * 60 };
// trabaja de 9 a 18 (sin trayecto), cena a las 21, se acuesta a las 23:30
const worker = (): AppState => ({ ...emptyState(), profile: { ...DEFAULT_PROFILE, works: true, workStart: 9 * 60, workEnd: 18 * 60, commute: 0, name: 'P', createdAt: TODAY } });

describe('reparto de la semana', () => {
  it('las banalidades también caen entre semana', () => {
    let s = worker();
    s = addTask(s, { title: 'Ejercicio', category: 'bienestar', kind: 'habito', totalMinutes: 45, timesPerWeek: 3, role: 'aspiracion' }, ctx).state;
    s = addTask(s, { title: 'Escribir un libro', category: 'proyectos', kind: 'flexible', totalMinutes: 40 * 60, sessionMinutes: 60, isProject: true }, ctx).state;
    s = addTask(s, { title: 'Videojuegos', category: 'aficiones', kind: 'habito', totalMinutes: 30, timesPerWeek: 3, role: 'banalidad' }, ctx).state;
    const id = s.tasks[2].id;
    const wd = s.sessions.filter((x) => x.taskId === id && [1, 2, 3, 4, 5].includes(weekday(x.date)));
    expect(wd.length).toBeGreaterThan(0);
  });
  it('un proyecto no se planifica días seguidos si hay sitio', () => {
    const s = addTask(worker(), { title: 'Curso', category: 'proyectos', kind: 'flexible', totalMinutes: 4 * 60, sessionMinutes: 60, deadline: addDays(TODAY, 13) }, ctx).state;
    const days = s.sessions.map((x) => x.date).sort();
    for (let k = 1; k < days.length; k++) expect(days[k]).not.toBe(addDays(days[k - 1], 1));
  });
  it('el ocio se alarga hasta dejar libre solo un margen pequeño', () => {
    const s = addTask(worker(), { title: 'Guitarra', category: 'aficiones', kind: 'habito', totalMinutes: 30, timesPerWeek: 7, role: 'aspiracion' }, ctx).state;
    const x = s.sessions.find((y) => y.date === addDays(TODAY, 1))!;
    expect(x.duration).toBeGreaterThan(30);
    expect(x.base).toBe(30);
  });
});

describe('tu reparto manda', () => {
  it('bajar el objetivo de un área quita lo planificado que sobra', () => {
    let s = addTask(worker(), { title: 'Videojuegos', category: 'aficiones', kind: 'habito', totalMinutes: 60, timesPerWeek: 5, role: 'banalidad' }, ctx).state;
    s = setAreaTargets(s, { banalidades: { kind: 'max', hours: 3 } }, 'manual', ctx).state;
    expect(areaMinutes(s, '2026-12-01', '2026-12-31', 'plan', TODAY).banalidades).toBeLessThanOrEqual(3 * 60);
  });
});

describe('mover una roca', () => {
  it('lo que choca se recoloca solo', () => {
    let s = addTask(worker(), { title: 'Ducha', category: 'basicos', kind: 'habito', totalMinutes: 15, timesPerWeek: 7, days: [0, 1, 2, 3, 4, 5, 6], fixedStart: 7 * 60 + 30, routine: true, role: 'obligacion' }, ctx).state;
    s = addTask(s, { title: 'Leer', category: 'autocuidado', kind: 'evento', totalMinutes: 30, date: addDays(TODAY, 1), start: 19 * 60 }, ctx).state;
    s = addTask(s, { title: 'Llamar', category: 'gestiones', kind: 'flexible', totalMinutes: 30, sessionMinutes: 30, deadline: addDays(TODAY, 1) }, ctx).state;
    const ducha = s.sessions.find((x) => x.date === addDays(TODAY, 1) && s.tasks.find((t) => t.id === x.taskId)?.title === 'Ducha')!;
    const llamar = s.sessions.find((x) => s.tasks.find((t) => t.id === x.taskId)?.title === 'Llamar')!;
    const r = moveSession(s, ducha.id, llamar.date, llamar.start, ctx);
    const after = r.state.sessions.find((x) => x.taskId === llamar.taskId)!;
    expect(after.date === llamar.date && after.start === llamar.start).toBe(false);
    expect(freeWindows).toBeDefined();
  });
});
