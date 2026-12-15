import { describe, it, expect } from 'vitest';
import { coincideOpcion, opcionesClienteOrden, opcionesVehiculoOrden } from './opcionesOrden';
import type { Cliente, Vehiculo } from '../types';

const vehiculos = [
  { id: 'v1', marca: 'Seat', modelo: 'Ibiza', matricula: '1234ABC', esFlotaAlquiler: true },
  { id: 'v2', marca: 'Ford', modelo: 'Focus', matricula: '5678DEF' },
  { id: 'v3', marca: 'Citroën', modelo: 'C3', matricula: '9999XYZ' },
] as unknown as Vehiculo[];
const clientes = [
  { id: 'c1', nombre: 'Ana', apellidos: 'Pérez Gil', nifNiePasaporte: 'Y7253595F', telefono: '644 09 50 97', vehiculosAsociados: ['v2'] },
  { id: 'c2', nombre: 'Luis', apellidos: 'Gómez', nifNiePasaporte: '', telefono: '' },
] as unknown as Cliente[];

describe('opciones de vehículo y cliente en la orden', () => {
  it('el vehículo lleva marca, modelo y matrícula, y debajo la flota propia o su dueño', () => {
    expect(opcionesVehiculoOrden(vehiculos, clientes)).toEqual([
      { value: 'v1', label: 'Seat Ibiza · 1234ABC', sublabel: 'Flota propia' },
      { value: 'v2', label: 'Ford Focus · 5678DEF', sublabel: 'Ana Pérez Gil' },
      { value: 'v3', label: 'Citroën C3 · 9999XYZ', sublabel: undefined },
    ]);
  });
  it('el cliente lleva nombre y, debajo, documento y teléfono (si los tiene)', () => {
    expect(opcionesClienteOrden(clientes)).toEqual([
      { value: 'c1', label: 'Ana Pérez Gil', sublabel: 'Y7253595F · 644 09 50 97' },
      { value: 'c2', label: 'Luis Gómez', sublabel: undefined },
    ]);
  });
});

describe('buscar en el selector', () => {
  const op = opcionesVehiculoOrden(vehiculos, clientes);
  const encuentra = (t: string) => op.filter(o => coincideOpcion(o, t)).map(o => o.value);
  it('encuentra la matrícula escrita de cualquier forma: minúsculas, con espacio, con guion o a trozos', () => {
    for (const t of ['1234abc', '1234 ABC', '1234-abc', 'abc', '234a']) expect(encuentra(t)).toEqual(['v1']);
  });
  it('también por marca, modelo y dueño, sin tildes y con palabras en cualquier orden', () => {
    expect(encuentra('ford')).toEqual(['v2']);
    expect(encuentra('citroen c3')).toEqual(['v3']);
    expect(encuentra('perez ana')).toEqual(['v2']);
    expect(encuentra('flota')).toEqual(['v1']);
  });
  it('sin texto sale todo y sin coincidencias no sale nada', () => {
    expect(encuentra('')).toHaveLength(3);
    expect(encuentra('   ')).toHaveLength(3);
    expect(encuentra('zzz')).toEqual([]);
  });
  it('los clientes se encuentran por nombre, documento o teléfono, con o sin espacios', () => {
    const cl = opcionesClienteOrden(clientes);
    const f = (t: string) => cl.filter(o => coincideOpcion(o, t)).map(o => o.value);
    expect(f('gomez')).toEqual(['c2']);
    expect(f('y7253595f')).toEqual(['c1']);
    expect(f('644095097')).toEqual(['c1']);
    expect(f('644 09')).toEqual(['c1']);
    expect(f('pérez')).toEqual(['c1']);
  });
});
