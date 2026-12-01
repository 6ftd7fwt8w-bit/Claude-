import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, emptyState, type AppState } from '../types';
import { addTask, baseBusy, type Ctx } from './scheduler';
import { buildPlan, dutyTasks, profileWithDuties } from './onboard';
import { areaOf } from './areas';
import { addDays } from './time';

const TODAY = '2026-12-01';
const ctx: Ctx = { today: TODAY, now: 12 * 60 };
const base = (): AppState => ({ ...emptyState(), profile: { ...DEFAULT_PROFILE, works: false, name: 'P', createdAt: TODAY } });

describe('jornada partida', () => {
  it('«de 8 a 14 y de 16 a 20» son dos tramos de trabajo y la comida va en medio', () => {
    const duty = { title: 'Trabajar', days: [1, 2, 3, 4, 5], start: 8 * 60, end: 14 * 60, category: 'trabajo' as const, split: { start: 16 * 60, end: 20 * 60 } };
    const p = profileWithDuties({ ...DEFAULT_PROFILE, commute: 0 }, [duty]);
    expect(p.workStart).toBe(8 * 60);
    expect(p.workEnd).toBe(14 * 60);
    expect(p.work2).toEqual({ start: 16 * 60, end: 20 * 60 });
    expect(p.lunch).toBe(14 * 60);
    const busy = baseBusy(p, TODAY);
    expect(busy.some((b) => b.start <= 17 * 60 && b.end >= 19 * 60)).toBe(true);
    expect(dutyTasks([duty]).length).toBe(0);
  });
  it('una obligación partida que no es trabajo da dos tramos', () => {
    const d = { title: 'Cuidar a mi madre', days: [6], start: 9 * 60, end: 11 * 60, category: 'familia' as const, split: { start: 18 * 60, end: 19 * 60 } };
    expect(dutyTasks([d]).map((t) => t.fixedStart)).toEqual([9 * 60, 18 * 60]);
  });
});

describe('calendario de rocas', () => {
  it('las rocas de hoy salen aunque su hora ya haya pasado', () => {
    const st = buildPlan(null, base().profile!, dutyTasks([{ title: 'Ducha', days: [0, 1, 2, 3, 4, 5, 6], start: 7 * 60 + 30, end: 7 * 60 + 45, category: 'autocuidado' }]), ctx);
    expect(st.sessions.some((x) => x.date === TODAY && x.start === 7 * 60 + 30)).toBe(true);
  });
});

describe('reparto con sentido', () => {
  it('varias banalidades no se amontonan el mismo día', () => {
    let s = base();
    for (const title of ['Videojuegos', 'Serie', 'Puzles']) s = addTask(s, { title, category: 'aficiones', kind: 'habito', totalMinutes: 60, timesPerWeek: 1, role: 'banalidad' }, ctx).state;
    const days = s.sessions.filter((x) => x.date <= addDays(TODAY, 5)).map((x) => x.date);
    expect(new Set(days).size).toBe(days.length);
  });
  it('las banalidades van por la tarde, después del esfuerzo', () => {
    const s = addTask(base(), { title: 'Videojuegos', category: 'aficiones', kind: 'habito', totalMinutes: 60, timesPerWeek: 3, role: 'banalidad' }, ctx).state;
    for (const x of s.sessions) expect(x.start).toBeGreaterThanOrEqual(15 * 60);
  });
  it('el cuidado personal es su propia área', () => {
    expect(areaOf({ category: 'autocuidado' })).toBe('cuidado');
    expect(areaOf({ category: 'bienestar' })).toBe('salud');
  });
});

import { detectCategory } from './parse';
describe('cuidados básicos', () => {
  it('comida, cena, ducha y dormir son cuidados básicos y no cuentan en el reparto', () => {
    for (const t of ['Comida', 'Cena', 'Ducha', 'Dormir']) expect(detectCategory(t)).toBe('basicos');
    expect(detectCategory('Cena con Ana')).not.toBe('basicos');
    expect(areaOf({ category: 'basicos' })).toBe('basicos');
  });
});
