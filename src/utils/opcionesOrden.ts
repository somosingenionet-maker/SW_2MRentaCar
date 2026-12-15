import type { Cliente, Vehiculo } from '../types';

export interface OpcionSelector { value: string; label: string; sublabel?: string }

/** Vehículos para elegir en una orden: «Marca Modelo · matrícula», con la flota propia o el dueño debajo. */
export function opcionesVehiculoOrden(vehiculos: Vehiculo[], clientes: Cliente[]): OpcionSelector[] {
  return vehiculos.map(v => {
    const dueno = clientes.find(c => c.vehiculosAsociados?.includes(v.id));
    return {
      value: v.id,
      label: `${v.marca} ${v.modelo} · ${v.matricula}`.replace(/\s+/g, ' ').trim(),
      sublabel: v.esFlotaAlquiler ? 'Flota propia' : dueno ? `${dueno.nombre} ${dueno.apellidos}`.trim() : undefined,
    };
  });
}

/** Clientes para elegir en una orden: nombre y, debajo, documento y teléfono (también se busca por ellos). */
export function opcionesClienteOrden(clientes: Cliente[]): OpcionSelector[] {
  return clientes.map(c => ({
    value: c.id,
    label: `${c.nombre} ${c.apellidos}`.replace(/\s+/g, ' ').trim(),
    sublabel: [c.nifNiePasaporte, c.telefono].filter(Boolean).join(' · ') || undefined,
  }));
}

const normaliza = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

/**
 * ¿La opción coincide con lo escrito? Sin importar mayúsculas, tildes, espacios ni guiones (así «1234-abc» o «1234 ABC» encuentran
 * la matrícula 1234ABC). Cada palabra escrita tiene que aparecer, en cualquier orden: «ana perez» o «perez ana».
 */
export function coincideOpcion(opcion: { label: string; sublabel?: string }, texto: string): boolean {
  const pajar = normaliza(`${opcion.label} ${opcion.sublabel ?? ''}`);
  const palabras = texto.toLowerCase().split(/\s+/).map(normaliza).filter(Boolean);
  if (palabras.length === 0) return true;
  // Una matrícula escrita con espacio («1234 abc») son dos palabras que juntas también deben aparecer.
  return palabras.every(p => pajar.includes(p)) || pajar.includes(normaliza(texto));
}
