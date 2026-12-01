/**
 * Áreas de la vida: agrupan las categorías en lo que la gente piensa cuando habla de
 * «armonía»: trabajo, proyectos, relaciones, salud, ocio, banalidades y casa.
 * Sin dependencias, para que lo pueda usar también el planificador.
 */
import type { LifeArea, Task } from '../types';

export const AREA_IDS: LifeArea[] = ['trabajo', 'proyectos', 'relaciones', 'salud', 'cuidado', 'ocio', 'banalidades', 'hogar'];

export function areaOf(t: Pick<Task, 'category' | 'role'> | undefined): LifeArea {
  if (!t) return 'ocio';
  if (t.role === 'banalidad') return 'banalidades';
  if (t.category === 'basicos') return 'basicos';
  switch (t.category) {
    case 'trabajo':
      return 'trabajo';
    case 'proyectos':
      return 'proyectos';
    case 'familia':
    case 'pareja':
    case 'social':
      return 'relaciones';
    case 'bienestar':
      return 'salud';
    case 'autocuidado':
      return 'cuidado';
    case 'aficiones':
      return 'ocio';
    default:
      return 'hogar';
  }
}
