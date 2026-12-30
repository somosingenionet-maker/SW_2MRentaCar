import type { Cliente, ContactoPresupuesto, OrdenTrabajo, Vehiculo } from '../types';
import { genId } from './id';
import { datoDuplicado } from './vehiculoDuplicado';

/** Lo que se enseña e imprime de un cliente; en un presupuesto sin registrar sale del contacto apuntado. */
export type ClienteVisible = Pick<Cliente, 'nombre' | 'apellidos' | 'nifNiePasaporte' | 'telefono' | 'correo' | 'direccion'>;
export type VehiculoVisible = Pick<Vehiculo, 'marca' | 'modelo' | 'matricula' | 'bastidor'>;

type Enlazada = Pick<OrdenTrabajo, 'clienteId' | 'vehiculoId' | 'contacto'>;

/** Presupuesto apuntado solo con un contacto: falta dar de alta al cliente y su coche. */
export const pendienteDeRegistrar = (ot: Enlazada): boolean => !!ot.contacto && (!ot.clienteId || !ot.vehiculoId);

export function clienteDeOT(ot: Enlazada, clientes: Cliente[]): ClienteVisible | undefined {
  const registrado = clientes.find(c => c.id === ot.clienteId);
  if (registrado || !ot.contacto) return registrado;
  return { nombre: ot.contacto.nombre, apellidos: '', nifNiePasaporte: '', telefono: ot.contacto.telefono ?? '', correo: ot.contacto.correo ?? '', direccion: '' };
}

export function vehiculoDeOT(ot: Enlazada, vehiculos: Vehiculo[]): VehiculoVisible | undefined {
  const registrado = vehiculos.find(v => v.id === ot.vehiculoId);
  if (registrado || !ot.contacto) return registrado;
  const { vehiculo = '', matricula = '' } = ot.contacto;
  return vehiculo || matricula ? { marca: vehiculo, modelo: '', matricula, bastidor: '' } : undefined;
}

/** El contacto tal como se guarda: sin espacios de más y sin campos vacíos. */
export function limpiarContacto(c: ContactoPresupuesto): ContactoPresupuesto {
  const t = (v?: string) => v?.trim().replace(/\s+/g, ' ') || undefined;
  return { nombre: t(c.nombre) ?? '', telefono: t(c.telefono), correo: t(c.correo), vehiculo: t(c.vehiculo), matricula: t(c.matricula)?.toUpperCase() };
}

/** Datos que se piden al aprobar: elegir un cliente y un vehículo que ya existen, o darlos de alta. */
export interface FormularioRegistro {
  vehiculoId: string;
  marca: string; modelo: string; matricula: string;
  clienteId: string;
  nombre: string; apellidos: string; documento: string; telefono: string; correo: string;
  vehiculoNuevo: boolean;
  clienteNuevo: boolean;
}

const cifras = (t: string | undefined) => (t ?? '').replace(/\D/g, '').slice(-9);
const primeraPalabra = (t: string | undefined): [string, string] => {
  const [a = '', ...resto] = (t ?? '').trim().split(/\s+/);
  return [a, resto.join(' ')];
};

/** Lo que ya se sabe del contacto. Si la matrícula, el teléfono o el correo ya existen, se proponen para no duplicar. */
export function formularioInicial(contacto: ContactoPresupuesto, clientes: Cliente[], vehiculos: Vehiculo[]): FormularioRegistro {
  const mat = (m: string | undefined) => (m ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const vehiculo = contacto.matricula ? vehiculos.find(v => !v.esFlotaAlquiler && mat(v.matricula) === mat(contacto.matricula)) : undefined;
  const dueno = vehiculo ? clientes.find(c => c.vehiculosAsociados?.includes(vehiculo.id)) : undefined;
  const conocido = dueno
    ?? (cifras(contacto.telefono).length === 9 ? clientes.find(c => cifras(c.telefono) === cifras(contacto.telefono)) : undefined)
    ?? (contacto.correo ? clientes.find(c => c.correo.toLowerCase() === contacto.correo!.toLowerCase()) : undefined);
  const [marca, modelo] = primeraPalabra(contacto.vehiculo);
  const [nombre, apellidos] = primeraPalabra(contacto.nombre);
  return {
    vehiculoId: vehiculo?.id ?? '', vehiculoNuevo: !vehiculo, marca, modelo, matricula: contacto.matricula ?? '',
    clienteId: conocido?.id ?? '', clienteNuevo: !conocido, nombre, apellidos, documento: '', telefono: contacto.telefono ?? '', correo: contacto.correo ?? '',
  };
}

export type Registro =
  | { error: string }
  | { error?: undefined; vehiculoId: string; clienteId: string; vehiculo?: Vehiculo; cliente?: Cliente };

/**
 * Comprueba el formulario y prepara lo que hay que guardar: el vehículo y el cliente nuevos, y el coche asociado al cliente.
 * Se piden los mismos datos obligatorios que al darlos de alta en sus pantallas.
 */
export function prepararRegistro(f: FormularioRegistro, clientes: Cliente[], vehiculos: Vehiculo[], hoy = new Date().toISOString().split('T')[0]): Registro {
  let vehiculo: Vehiculo | undefined;
  let vehiculoId = f.vehiculoId;
  if (f.vehiculoNuevo) {
    if (!f.marca.trim() || !f.modelo.trim() || !f.matricula.trim()) return { error: 'Completa marca, modelo y matrícula del vehículo.' };
    if (datoDuplicado(vehiculos, { id: '', matricula: f.matricula })) return { error: 'Ya hay un vehículo con esa matrícula: elígelo en «Ya está registrado».' };
    vehiculoId = genId('veh');
    vehiculo = {
      id: vehiculoId, marca: f.marca.trim(), modelo: f.modelo.trim(), matricula: f.matricula.trim().toUpperCase(), bastidor: '', kilometraje: 0,
      itvVencimiento: '', seguroVencimiento: '', impuestoVencimiento: '', fechaRegistro: hoy, esFlotaAlquiler: false,
    };
  } else if (!vehiculos.some(v => v.id === vehiculoId)) return { error: 'Elige el vehículo.' };

  // Un coche que ya tiene dueño va siempre con su dueño.
  const dueno = f.vehiculoNuevo ? undefined : clientes.find(c => c.vehiculosAsociados?.includes(vehiculoId));
  const asociar = (c: Cliente) => (c.vehiculosAsociados?.includes(vehiculoId) ? undefined : { ...c, vehiculosAsociados: [...(c.vehiculosAsociados ?? []), vehiculoId] });
  if (dueno) return { vehiculoId, clienteId: dueno.id, vehiculo };

  if (!f.clienteNuevo) {
    const elegido = clientes.find(c => c.id === f.clienteId);
    if (!elegido) return { error: 'Elige el cliente.' };
    return { vehiculoId, clienteId: elegido.id, vehiculo, cliente: asociar(elegido) };
  }
  if (!f.nombre.trim() || !f.apellidos.trim() || !f.documento.trim()) return { error: 'Completa nombre, apellidos y documento (DNI/NIE/Pasaporte) del cliente.' };
  const cliente: Cliente = {
    id: genId('cli'), nombre: f.nombre.trim(), apellidos: f.apellidos.trim(), nifNiePasaporte: f.documento.trim().toUpperCase(),
    telefono: f.telefono.trim(), correo: f.correo.trim(), direccion: '', fechaRegistro: hoy, vehiculosAsociados: [vehiculoId],
    interacciones: [{ id: genId('int-cli-aut'), fecha: hoy, tipo: 'registro_contrato', notas: 'Registro de la ficha de cliente al aprobar un presupuesto.' }],
  };
  return { vehiculoId, clienteId: cliente.id, vehiculo, cliente };
}
