import type { Vehiculo } from '../types';

/** En Vehículos: toda la lista, solo la flota propia de 2M o solo el resto (los de clientes del taller). */
export type SegmentoVehiculos = 'todos' | 'flota' | 'clientes';

export const SEGMENTOS_VEHICULOS: { id: SegmentoVehiculos; etiqueta: string }[] = [
  { id: 'todos', etiqueta: 'Todos' },
  { id: 'flota', etiqueta: 'Flota 2M' },
  { id: 'clientes', etiqueta: 'De clientes' },
];

export const vehiculosDelSegmento = (vehiculos: Vehiculo[], segmento: SegmentoVehiculos): Vehiculo[] =>
  segmento === 'todos' ? vehiculos : vehiculos.filter(v => !!v.esFlotaAlquiler === (segmento === 'flota'));
