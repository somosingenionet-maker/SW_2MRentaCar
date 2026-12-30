import type { Reserva, Vehiculo } from '../types';
import { esHistorica } from './entregaDevolucion';
import { ordenarProximas } from './horaReserva';

/** Solo los coches de la flota propia se pueden retirar del alquiler. */
export const estaNoDisponible = (v: Pick<Vehiculo, 'esFlotaAlquiler' | 'noDisponible'> | undefined): boolean => !!v?.esFlotaAlquiler && !!v.noDisponible;

/** «No disponible» y, si se anotó, por qué. */
export const textoNoDisponible = (v: Pick<Vehiculo, 'noDisponibleMotivo'>): string =>
  v.noDisponibleMotivo ? `No disponible (${v.noDisponibleMotivo})` : 'No disponible';

/** Reservas de ese coche que aún están por cumplir (ni anuladas ni terminadas), la entrega más cercana primero. */
export const reservasPorCumplir = (reservas: Reserva[], vehiculoId: string, hoy: string): Reserva[] =>
  ordenarProximas(reservas.filter(r => r.vehiculoId === vehiculoId && !esHistorica(r, hoy)));
