import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import VehiclesTab from './components/VehiclesTab';
import { vehiculosDelSegmento } from './utils/segmentoVehiculos';
import type { Vehiculo } from './types';

const coche = (id: string, esFlotaAlquiler?: boolean): Vehiculo => ({ id, marca: 'Seat', modelo: id, matricula: `M-${id}`, bastidor: '', kilometraje: 0, fechaRegistro: '2026-01-01', itvVencimiento: '', seguroVencimiento: '', impuestoVencimiento: '', esFlotaAlquiler });
const lista = [coche('a', true), coche('b', false), coche('c'), coche('d', true), coche('e', true)];
const nop = () => undefined;

describe('vehículos: flota de 2M y clientes', () => {
  it('separa la flota propia del resto (también los antiguos sin el dato)', () => {
    expect(vehiculosDelSegmento(lista, 'todos')).toHaveLength(5);
    expect(vehiculosDelSegmento(lista, 'flota').map(v => v.id)).toEqual(['a', 'd', 'e']);
    expect(vehiculosDelSegmento(lista, 'clientes').map(v => v.id)).toEqual(['b', 'c']);
  });
  it('la pantalla ofrece los tres grupos con su número y marca los de la flota', () => {
    const h = renderToString(<VehiclesTab vehiculos={lista} onAddVehiculo={nop} onUpdateVehiculo={nop} onDeleteVehiculo={nop} />);
    const t = h.replace(/<!-- -->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    expect(t).toMatch(/Todos \( ?5 ?\) .*Flota 2M \( ?3 ?\) .*De clientes \( ?2 ?\)/);
    expect((h.match(/>Flota 2M<\/span>/g) ?? []).length).toBe(3);
  });
});
