import type { ContenidoPresupuesto, LineaOT, OrdenTrabajo, PresupuestoGuardado } from '../types';
import type { ClienteVisible, VehiculoVisible } from './contactoOT';
import type { EmpresaConfig } from '../data/empresaConfig';
import { fmt2 } from './moneda';

/** Lo que se congela de una orden: todo lo que sale en el presupuesto impreso. El coste interno del taller no se copia. */
export function contenidoPresupuesto(
  ot: OrdenTrabajo, cliente: ClienteVisible | undefined, vehiculo: VehiculoVisible | undefined,
  empresa: Pick<EmpresaConfig, 'nombre' | 'ciudad' | 'correo' | 'telefono' | 'web' | 'direccionFiscal'>,
): ContenidoPresupuesto {
  return {
    numero: ot.numero,
    clienteId: ot.clienteId,
    fechaRecepcion: ot.fechaRecepcion,
    fechaEstimadaEntrega: ot.fechaEstimadaEntrega,
    kilometrajeEntrada: ot.kilometrajeEntrada,
    tecnicoAsignado: ot.tecnicoAsignado,
    descripcionProblema: ot.descripcionProblema,
    diagnostico: ot.diagnostico,
    notas: ot.notas,
    lineas: ot.lineas.map(({ costoUnitario: _coste, ...l }) => ({ ...l })),
    subtotal: ot.subtotal,
    ivaPct: ot.ivaPct,
    totalIva: ot.totalIva,
    total: ot.total,
    cliente: cliente ? {
      nombre: cliente.nombre, apellidos: cliente.apellidos, nifNiePasaporte: cliente.nifNiePasaporte,
      telefono: cliente.telefono, correo: cliente.correo, direccion: cliente.direccion,
    } : undefined,
    vehiculo: vehiculo ? { marca: vehiculo.marca, modelo: vehiculo.modelo, matricula: vehiculo.matricula, bastidor: vehiculo.bastidor } : undefined,
    empresa: {
      nombre: empresa.nombre, ciudad: empresa.ciudad, correo: empresa.correo, telefono: empresa.telefono,
      web: empresa.web, direccionFiscal: empresa.direccionFiscal,
    },
  };
}

type Importes = Pick<ContenidoPresupuesto, 'lineas' | 'ivaPct' | 'total'>;

const firmaLinea = (l: LineaOT) => JSON.stringify([l.tipo, l.descripcion.trim(), l.cantidad, l.precioUnitario, l.subtotal]);

/** ¿Dicen lo mismo (mismas líneas, IVA y total)? El orden de las líneas no importa. */
export function mismoPresupuesto(a: Importes, b: Importes): boolean {
  if (a.ivaPct !== b.ivaPct || Math.abs(a.total - b.total) > 0.005) return false;
  const x = a.lineas.map(firmaLinea).sort(), y = b.lineas.map(firmaLinea).sort();
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** Qué cambió de un presupuesto a otro, en frases cortas. */
export function cambiosEntre(antes: Importes, despues: Importes): string[] {
  const clave = (l: LineaOT) => l.id;
  const previas = new Map(antes.lineas.map(l => [clave(l), l]));
  const nuevas = new Set(despues.lineas.map(clave));
  const cambios: string[] = [];
  const cantidad = (l: LineaOT) => (l.cantidad !== 1 ? ` × ${l.cantidad}` : '');
  for (const l of despues.lineas) {
    const p = previas.get(clave(l));
    if (!p) cambios.push(`Añadido: ${l.descripcion}${cantidad(l)} (${fmt2(l.subtotal)} €)`);
    else if (firmaLinea(p) !== firmaLinea(l)) {
      cambios.push(`Cambiado: ${p.descripcion}${cantidad(p)} (${fmt2(p.subtotal)} €) → ${l.descripcion}${cantidad(l)} (${fmt2(l.subtotal)} €)`);
    }
  }
  for (const l of antes.lineas) if (!nuevas.has(clave(l))) cambios.push(`Quitado: ${l.descripcion}${cantidad(l)} (${fmt2(l.subtotal)} €)`);
  if (antes.ivaPct !== despues.ivaPct) cambios.push(`IVA: ${antes.ivaPct}% → ${despues.ivaPct}%`);
  return cambios;
}

export interface VersionPresupuesto {
  /** 1 = el primer presupuesto de la orden. */
  version: number;
  contenido: ContenidoPresupuesto;
  /** Cuándo se guardó por primera vez esta versión. */
  creadoEn: string;
  creadoPor?: string;
  enviadoEn?: string;
  aprobadoEn?: string;
}

/**
 * Las copias de una orden agrupadas en versiones: enviar y luego aprobar lo mismo es una sola versión; cuando cambian las
 * líneas o el importe empieza la siguiente.
 */
export function versionesPresupuesto(copias: PresupuestoGuardado[], otId: string): VersionPresupuesto[] {
  const versiones: VersionPresupuesto[] = [];
  const ordenadas = copias.filter(c => c.otId === otId).sort((a, b) => Date.parse(a.creadoEn) - Date.parse(b.creadoEn));
  for (const c of ordenadas) {
    let v = versiones[versiones.length - 1];
    if (!v || !mismoPresupuesto(v.contenido, c.contenido)) {
      v = { version: versiones.length + 1, contenido: c.contenido, creadoEn: c.creadoEn, creadoPor: c.creadoPor };
      versiones.push(v);
    }
    if (c.motivo === 'enviado') v.enviadoEn ??= c.creadoEn;
    if (c.motivo === 'aprobado') v.aprobadoEn ??= c.creadoEn;
  }
  return versiones;
}
