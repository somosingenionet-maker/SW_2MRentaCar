import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import DisponibilidadVehiculo from './components/DisponibilidadVehiculo';
import type { Reserva, Vehiculo } from './types';
import { estaNoDisponible, reservasPorCumplir, textoNoDisponible } from './utils/noDisponible';

const coche = (extra: Partial<Vehiculo> = {}): Vehiculo => ({
  id: 'v1', marca: 'Seat', modelo: 'Ibiza', matricula: '1234ABC', bastidor: '', kilometraje: 0, itvVencimiento: '', seguroVencimiento: '',
  impuestoVencimiento: '', fechaRegistro: '2026-01-01', esFlotaAlquiler: true, ...extra,
});
const reserva = (id: string, fechaInicio: string, fechaFin: string, extra: Partial<Reserva> = {}): Reserva =>
  ({ id, vehiculoId: 'v1', clienteId: 'c1', fechaInicio, fechaFin, estado: 'confirmada', totalCobrado: 0, temporada: 'media', ...extra }) as Reserva;

describe('vehículo no disponible', () => {
  it('solo afecta a la flota propia y enseña el motivo', () => {
    expect(estaNoDisponible(coche({ noDisponible: true }))).toBe(true);
    expect(estaNoDisponible(coche())).toBe(false);
    expect(estaNoDisponible(coche({ noDisponible: true, esFlotaAlquiler: false }))).toBe(false);
    expect(textoNoDisponible({ noDisponibleMotivo: 'Avería' })).toBe('No disponible (Avería)');
    expect(textoNoDisponible({ noDisponibleMotivo: null })).toBe('No disponible');
  });

  it('lista las reservas por cumplir, sin anuladas, terminadas ni de otro coche', () => {
    const todas = [
      reserva('tarde', '2027-02-01', '2027-02-05'), reserva('pronto', '2027-01-03', '2027-01-08'),
      reserva('pasada', '2026-11-01', '2026-11-05'), reserva('anulada', '2027-03-01', '2027-03-05', { estado: 'cancelada' }),
      reserva('otra', '2027-01-03', '2027-01-08', { vehiculoId: 'v2' }),
    ];
    expect(reservasPorCumplir(todas, 'v1', '2026-12-30').map(r => r.id)).toEqual(['pronto', 'tarde']);
  });

  it('la ficha ofrece retirarlo o volver a ponerlo disponible', () => {
    const html = (v: Vehiculo) => renderToString(<DisponibilidadVehiculo vehiculo={v} reservas={[]} clientes={[]} onGuardar={() => {}} />);
    expect(html(coche())).toContain('Marcar No Disponible');
    const retirado = html(coche({ noDisponible: true, noDisponibleMotivo: 'En venta' }));
    expect(retirado).toContain('Poner disponible');
    expect(retirado).toContain('En venta');
  });
});
