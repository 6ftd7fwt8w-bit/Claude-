import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState } from '../types';
import { addTask, autoMove, ensureHabits, postponeSession, setEnergy, skipSession, type Ctx } from './scheduler';
import { addDays, weekday, weekStart } from './time';
import { monthFreeMinutes, targetsFromPct, PRESETS } from './areas';

const TODAY = '2026-12-01'; // martes
const ctx: Ctx = { today: TODAY, now: 8 * 60 };
const base = (): AppState => ({ ...emptyState(), profile: { ...DEFAULT_PROFILE, works: true, name: 'P', createdAt: TODAY } });

describe('proyectos sin fecha', () => {
  it('un proyecto grande sin fecha no da «no cabe»: va a su ritmo', () => {
    const r = addTask(base(), { title: 'Escribir un libro', category: 'proyectos', kind: 'flexible', totalMinutes: 80 * 60, sessionMinutes: 60, isProject: true, perWeek: 3 }, ctx);
    const t = r.state.tasks[0];
    expect(r.state.unplaced[t.id] ?? 0).toBe(0);
    const ws = weekStart(TODAY);
    const nextWeek = r.state.sessions.filter((x) => x.taskId === t.id && x.date >= addDays(ws, 7) && x.date <= addDays(ws, 13));
    expect(nextWeek.length).toBe(3);
  });
  it('dos proyectos sin fecha comparten el tiempo', () => {
    let s = addTask(base(), { title: 'A', category: 'proyectos', kind: 'flexible', totalMinutes: 60 * 60, sessionMinutes: 60, isProject: true }, ctx).state;
    s = addTask(s, { title: 'B', category: 'proyectos', kind: 'flexible', totalMinutes: 60 * 60, sessionMinutes: 60, isProject: true }, ctx).state;
    for (const t of s.tasks) expect(s.sessions.some((x) => x.taskId === t.id)).toBe(true);
  });
  it('si empieza el mes que viene, no hay nada antes', () => {
    const r = addTask(base(), { title: 'Huerto', category: 'aficiones', kind: 'flexible', totalMinutes: 20 * 60, sessionMinutes: 60, isProject: true, startDate: '2027-01-01' }, ctx);
    expect(r.state.sessions.every((x) => x.date >= '2027-01-01')).toBe(true);
  });
});

describe('días marcados al recolocar', () => {
  it('la cinta de L a V nunca acaba en fin de semana, ni al aplazarla', () => {
    let s = addTask(base(), { title: 'Andar en la cinta', category: 'bienestar', kind: 'habito', totalMinutes: 30, timesPerWeek: 3, days: [1, 2, 3, 4, 5] }, ctx).state;
    const id = s.tasks[0].id;
    for (let k = 0; k < 3; k++) {
      const next = s.sessions.filter((x) => x.taskId === id && x.status === 'planned').sort((a, b) => a.date.localeCompare(b.date))[0];
      if (!next) break;
      s = postponeSession(s, next.id, ctx).state;
    }
    for (const x of s.sessions.filter((y) => y.taskId === id)) expect([1, 2, 3, 4, 5]).toContain(weekday(x.date));
  });
});

describe('mover: automático o descartar hoy', () => {
  it('descartar un hábito hoy no lo vuelve a poner esta semana', () => {
    let s = addTask(base(), { title: 'Yoga', category: 'bienestar', kind: 'habito', totalMinutes: 30, timesPerWeek: 2 }, ctx).state;
    const id = s.tasks[0].id;
    const n0 = s.sessions.filter((x) => x.taskId === id).length;
    const first = s.sessions.find((x) => x.taskId === id)!;
    s = skipSession(s, first.id, ctx).state;
    s = ensureHabits(s, ctx);
    expect(s.sessions.filter((x) => x.taskId === id).length).toBe(n0 - 1);
  });
  it('automático: lo recoloca en otro hueco', () => {
    const s = addTask(base(), { title: 'Llamar al banco', category: 'gestiones', kind: 'evento', totalMinutes: 30, date: TODAY, start: 19 * 60 }, ctx).state;
    const r = autoMove(s, s.sessions[0].id, ctx);
    expect(r.state.sessions[0].start === 19 * 60 && r.state.sessions[0].date === TODAY).toBe(false);
    expect(r.message).toMatch(/Movido/);
  });
});

describe('la batería manda', () => {
  it('con poca energía, lo pesado de hoy se va a otro día', () => {
    let s = addTask(base(), { title: 'Informe', category: 'proyectos', kind: 'flexible', totalMinutes: 120, sessionMinutes: 120, deadline: addDays(TODAY, 5) }, ctx).state;
    s = { ...s, sessions: s.sessions.map((x) => ({ ...x, date: TODAY, start: 19 * 60 })) };
    const r = setEnergy(s, TODAY, 20, ctx);
    expect(r.state.sessions.some((x) => x.date === TODAY && x.status === 'planned')).toBe(false);
    expect(r.message).toMatch(/aligerado/);
  });
  it('con mucha energía, adelanta algo a hoy', () => {
    let s = addTask(base(), { title: 'Curso', category: 'proyectos', kind: 'flexible', totalMinutes: 60, sessionMinutes: 60, deadline: addDays(TODAY, 6) }, ctx).state;
    s = { ...s, sessions: s.sessions.map((x) => ({ ...x, date: addDays(TODAY, 3) })) };
    const r = setEnergy(s, TODAY, 90, ctx);
    expect(r.state.sessions.some((x) => x.date === TODAY)).toBe(true);
  });
});

describe('preferencias de armonía', () => {
  it('un % del tiempo libre se convierte en horas al mes', () => {
    const s = base();
    const free = monthFreeMinutes(s, '2026-12');
    expect(free).toBeGreaterThan(60 * 60);
    const t = targetsFromPct(PRESETS[1].pct, free);
    expect(t.relaciones!.hours).toBe(Math.round((0.35 * free) / 60));
    expect(t.banalidades!.kind).toBe('max');
  });
});
