import { describe, expect, it } from 'vitest';
import type { Cliente, OrdenTrabajo, Vehiculo } from './types';
import { clienteDeOT, formularioInicial, limpiarContacto, pendienteDeRegistrar, prepararRegistro, vehiculoDeOT } from './utils/contactoOT';
import { admitePresupuesto, mensajePresupuesto } from './utils/presupuestoOT';

const ot = (extra: Partial<OrdenTrabajo> = {}): OrdenTrabajo => ({
  id: 'ot1', numero: 'OT-2026-001', estado: 'presupuesto', fechaRecepcion: '2026-12-30', kilometrajeEntrada: 0, descripcionProblema: 'Frenos',
  lineas: [], subtotal: 100, ivaPct: 21, totalIva: 21, total: 121, fechaActualizacion: '2026-12-30T10:00:00Z', historial: [],
  contacto: { nombre: 'Ana Pérez López', telefono: '600 11 22 33', vehiculo: 'Seat Ibiza', matricula: '1234ABC' }, ...extra,
});
const coche = (id: string, matricula: string, extra: Partial<Vehiculo> = {}): Vehiculo => ({
  id, marca: 'Seat', modelo: 'Ibiza', matricula, bastidor: '', kilometraje: 0, itvVencimiento: '', seguroVencimiento: '', impuestoVencimiento: '', fechaRegistro: '2026-01-01', ...extra,
});
const persona = (id: string, extra: Partial<Cliente> = {}): Cliente => ({
  id, nombre: 'Luis', apellidos: 'Gil', nifNiePasaporte: 'X1', correo: '', telefono: '', direccion: '', interacciones: [], fechaRegistro: '2026-01-01', ...extra,
});

describe('presupuesto sin registrar', () => {
  it('limpia el contacto y no guarda campos vacíos', () => {
    expect(limpiarContacto({ nombre: '  Ana   Pérez ', telefono: '', matricula: ' 1234abc ' }))
      .toEqual({ nombre: 'Ana Pérez', telefono: undefined, correo: undefined, vehiculo: undefined, matricula: '1234ABC' });
  });

  it('usa el contacto mientras no haya fichas, y las fichas cuando las hay', () => {
    expect(pendienteDeRegistrar(ot())).toBe(true);
    expect(clienteDeOT(ot(), [])?.nombre).toBe('Ana Pérez López');
    expect(vehiculoDeOT(ot(), [])?.matricula).toBe('1234ABC');
    expect(admitePresupuesto(ot())).toBe(true);
    const registrado = ot({ clienteId: 'c1', vehiculoId: 'v1' });
    expect(pendienteDeRegistrar(registrado)).toBe(false);
    expect(clienteDeOT(registrado, [persona('c1')])?.nombre).toBe('Luis');
    expect(pendienteDeRegistrar(ot({ contacto: null, clienteId: 'c1', vehiculoId: 'v1' }))).toBe(false);
  });

  it('el mensaje sale con el nombre y el coche apuntados', () => {
    const texto = mensajePresupuesto({ cliente: clienteDeOT(ot(), []), vehiculo: vehiculoDeOT(ot(), []), ot: ot(), empresa: { nombre: '2M', telefono: '' } });
    expect(texto).toContain('Hola Ana Pérez López,');
    expect(texto).toContain('su Seat Ibiza (1234ABC)');
  });

  it('propone nombre, apellidos, marca y modelo a partir del contacto', () => {
    const f = formularioInicial(ot().contacto!, [], []);
    expect(f).toMatchObject({ vehiculoNuevo: true, clienteNuevo: true, marca: 'Seat', modelo: 'Ibiza', matricula: '1234ABC', nombre: 'Ana', apellidos: 'Pérez López' });
  });

  it('si la matrícula o el teléfono ya existen, propone las fichas existentes', () => {
    const f = formularioInicial(ot().contacto!, [persona('c1', { telefono: '+34 600112233' })], [coche('v1', '1234-ABC')]);
    expect(f).toMatchObject({ vehiculoNuevo: false, vehiculoId: 'v1', clienteNuevo: false, clienteId: 'c1' });
  });

  it('exige los datos obligatorios y no duplica matrículas', () => {
    const f = formularioInicial(ot().contacto!, [], []);
    expect(prepararRegistro(f, [], [])).toEqual({ error: expect.stringContaining('documento') });
    expect(prepararRegistro({ ...f, modelo: '' }, [], [])).toEqual({ error: expect.stringContaining('modelo') });
    expect(prepararRegistro({ ...f, documento: '1' }, [], [coche('v1', '1234 ABC')])).toEqual({ error: expect.stringContaining('matrícula') });
  });

  it('crea el vehículo y el cliente, ya asociados', () => {
    const r = prepararRegistro({ ...formularioInicial(ot().contacto!, [], []), documento: '12345678z' }, [], []);
    if (r.error !== undefined) throw new Error(r.error);
    expect(r.vehiculo).toMatchObject({ id: r.vehiculoId, matricula: '1234ABC', esFlotaAlquiler: false });
    expect(r.cliente).toMatchObject({ id: r.clienteId, nifNiePasaporte: '12345678Z', vehiculosAsociados: [r.vehiculoId] });
  });

  it('un coche con dueño va con su dueño, y un cliente existente suma el coche', () => {
    const base = formularioInicial(ot().contacto!, [], []);
    const dueno = persona('c1', { vehiculosAsociados: ['v1'] });
    expect(prepararRegistro({ ...base, vehiculoNuevo: false, vehiculoId: 'v1' }, [dueno], [coche('v1', '9999ZZZ')])).toEqual({ vehiculoId: 'v1', clienteId: 'c1', vehiculo: undefined });
    const r = prepararRegistro({ ...base, clienteNuevo: false, clienteId: 'c2' }, [persona('c2', { vehiculosAsociados: ['v9'] })], []);
    if (r.error !== undefined) throw new Error(r.error);
    expect(r.cliente?.vehiculosAsociados).toEqual(['v9', r.vehiculoId]);
  });
});
