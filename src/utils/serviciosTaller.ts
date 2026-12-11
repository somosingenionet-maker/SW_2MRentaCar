import type { ServicioTaller } from '../types';

const clave = (t: string) => t.trim().replace(/\s+/g, ' ').toLowerCase();

/** Por el orden elegido y, a igualdad, por nombre. */
export const ordenarServicios = (servicios: ServicioTaller[]): ServicioTaller[] =>
  [...servicios].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre));

/** Los que se ofrecen al añadir una línea de mano de obra. */
export const serviciosDisponibles = (servicios: ServicioTaller[]): ServicioTaller[] => ordenarServicios(servicios.filter(s => s.activo));

/** ¿Ya hay otro servicio con ese nombre? Sin distinguir mayúsculas ni espacios de más. */
export const nombreServicioRepetido = (servicios: ServicioTaller[], nombre: string, excepto?: string | null): boolean =>
  servicios.some(s => s.id !== excepto && clave(s.nombre) === clave(nombre));

/** El servicio cuyo nombre es exactamente lo escrito en la descripción (sin distinguir mayúsculas), si lo hay. */
export const servicioPorNombre = (servicios: ServicioTaller[], descripcion: string): ServicioTaller | undefined =>
  servicios.find(s => clave(s.nombre) === clave(descripcion));

/**
 * ¿Se puede ofrecer «Guardar en Servicios del taller» para una línea nueva? Solo para mano de obra, con descripción y
 * precio de venta, y si no hay ya un servicio con ese nombre.
 */
export function puedeGuardarComoServicio(servicios: ServicioTaller[], linea: { tipo: string; descripcion: string; precioUnitario: number | '' }): boolean {
  return linea.tipo === 'mano_de_obra' && linea.descripcion.trim() !== '' && linea.precioUnitario !== '' && Number(linea.precioUnitario) >= 0
    && !servicioPorNombre(servicios, linea.descripcion);
}
