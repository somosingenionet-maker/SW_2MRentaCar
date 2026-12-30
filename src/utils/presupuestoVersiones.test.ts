import { describe, it, expect } from 'vitest';
import { cambiosEntre, contenidoPresupuesto, mismoPresupuesto, versionesPresupuesto } from './presupuestoVersiones';
import type { OrdenTrabajo, PresupuestoGuardado } from '../types';

const linea = (id: string, descripcion: string, precio: number, cantidad = 1) =>
  ({ id, tipo: 'producto' as const, descripcion, cantidad, precioUnitario: precio, costoUnitario: 1, subtotal: precio * cantidad });
const empresa = { nombre: '2M', ciudad: 'Palma', correo: '', telefono: '', web: '', direccionFiscal: '' };
const orden = (lineas: ReturnType<typeof linea>[]) => {
  const subtotal = lineas.reduce((s, l) => s + l.subtotal, 0);
  return { id: 'o1', numero: 'OT-1', clienteId: 'c1', fechaRecepcion: '2026-12-01', kilometrajeEntrada: 10, descripcionProblema: 'x',
    lineas, subtotal, ivaPct: 21, totalIva: subtotal * 0.21, total: subtotal * 1.21 } as unknown as OrdenTrabajo;
};
const v1 = orden([linea('a', 'Pastillas', 60)]);
const v2 = orden([linea('a', 'Pastillas', 75), linea('b', 'Discos', 80)]);
const copia = (ot: OrdenTrabajo, motivo: PresupuestoGuardado['motivo'], dia: number, otId = 'o1'): PresupuestoGuardado => {
  const contenido = contenidoPresupuesto(ot, undefined, undefined, empresa);
  return { id: `p${dia}`, otId, motivo, contenido, total: contenido.total, creadoEn: `2026-12-${String(dia).padStart(2, '0')}T10:00:00Z`, creadoPor: 'Daniel' };
};

describe('copias de presupuestos', () => {
  it('la copia no lleva el coste interno y no cambia aunque la orden cambie después', () => {
    const ot = orden([linea('a', 'Pastillas', 60)]);
    const c = contenidoPresupuesto(ot, undefined, undefined, empresa);
    expect(c.lineas[0]).not.toHaveProperty('costoUnitario');
    ot.lineas[0].precioUnitario = 999;
    expect(c.lineas[0].precioUnitario).toBe(60);
  });
  it('compara importes y líneas, no el orden', () => {
    expect(mismoPresupuesto(v2, orden([linea('b', 'Discos', 80), linea('a', 'Pastillas', 75)]))).toBe(true);
    expect(mismoPresupuesto(v1, v2)).toBe(false);
    expect(mismoPresupuesto(v1, { ...v1, ivaPct: 10 })).toBe(false);
  });
  it('dice qué se añadió, cambió y quitó', () => {
    expect(cambiosEntre(v1, v2)).toEqual(['Cambiado: Pastillas (60,00 €) → Pastillas (75,00 €)', 'Añadido: Discos (80,00 €)']);
    expect(cambiosEntre(v2, v1)).toContain('Quitado: Discos (80,00 €)');
  });
  it('enviar y aprobar lo mismo es una versión; al cambiar empieza la siguiente; cada orden las suyas', () => {
    const r = versionesPresupuesto([copia(v2, 'aprobado', 9), copia(v1, 'aprobado', 3), copia(v1, 'enviado', 1), copia(v2, 'enviado', 5, 'otra')], 'o1');
    expect(r.map(v => v.version)).toEqual([1, 2]);
    expect(r[0].enviadoEn).toContain('12-01');
    expect(r[0].aprobadoEn).toContain('12-03');
    expect(r[1].enviadoEn).toBeUndefined();
    expect(r[1].contenido.total).toBeCloseTo(187.55);
  });
});
