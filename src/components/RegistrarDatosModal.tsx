import { useState } from 'react';
import { Check, X } from 'lucide-react';
import type { Cliente, ContactoPresupuesto, Vehiculo } from '../types';
import SearchableSelect from './SearchableSelect';
import { opcionesClienteOrden, opcionesVehiculoOrden } from '../utils/opcionesOrden';
import { formularioInicial, prepararRegistro, type FormularioRegistro, type Registro } from '../utils/contactoOT';

interface Props {
  contacto: ContactoPresupuesto;
  clientes: Cliente[];
  vehiculos: Vehiculo[];
  onClose: () => void;
  /** Guarda lo nuevo y enlaza la orden. Devuelve false si no se pudo guardar. */
  onConfirmar: (registro: Exclude<Registro, { error: string }>) => Promise<boolean>;
}

const campo = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400';

/** El presupuesto se aprueba: ahora sí se piden los datos del cliente y del coche. */
export default function RegistrarDatosModal({ contacto, clientes, vehiculos, onClose, onConfirmar }: Props) {
  const [f, setF] = useState<FormularioRegistro>(() => formularioInicial(contacto, clientes, vehiculos));
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);
  const poner = (k: keyof FormularioRegistro) => (e: React.ChangeEvent<HTMLInputElement>) => { setError(''); setF(x => ({ ...x, [k]: e.target.value })); };
  const propios = vehiculos.filter(v => !v.esFlotaAlquiler);
  const dueno = f.vehiculoNuevo ? undefined : clientes.find(c => c.vehiculosAsociados?.includes(f.vehiculoId));

  const confirmar = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = prepararRegistro(f, clientes, vehiculos);
    if (r.error !== undefined) { setError(r.error); return; }
    setGuardando(true);
    const ok = await onConfirmar(r);
    if (!ok) { setGuardando(false); setError('No se pudo guardar. Revisa la conexión e inténtalo de nuevo.'); }
  };

  const pestana = (activa: boolean) => `px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${activa ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`;

  return (
    <>
      <div className="fixed inset-0 bg-black/50 z-50" onClick={onClose} />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <form data-testid="registrar-datos" noValidate onSubmit={confirmar} className="pointer-events-auto w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-2xl shadow-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-800">Datos del cliente y del vehículo</h3>
              <p className="text-xs text-slate-500">El presupuesto de {contacto.nombre} sigue adelante: complétalos para continuar.</p>
            </div>
            <button type="button" onClick={onClose} aria-label="Cerrar" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"><X size={16} /></button>
          </div>

          <fieldset className="space-y-2">
            <div className="flex items-center justify-between">
              <legend className="text-xs font-bold text-slate-500 uppercase">Vehículo</legend>
              <div className="flex gap-1">
                <button type="button" data-testid="vehiculo-nuevo" aria-pressed={f.vehiculoNuevo} onClick={() => setF(x => ({ ...x, vehiculoNuevo: true }))} className={pestana(f.vehiculoNuevo)}>Nuevo</button>
                <button type="button" data-testid="vehiculo-existente" aria-pressed={!f.vehiculoNuevo} onClick={() => setF(x => ({ ...x, vehiculoNuevo: false }))} className={pestana(!f.vehiculoNuevo)}>Ya está registrado</button>
              </div>
            </div>
            {f.vehiculoNuevo ? (
              <div className="grid grid-cols-3 gap-2">
                <input aria-label="Marca" placeholder="Marca *" value={f.marca} onChange={poner('marca')} className={campo} />
                <input aria-label="Modelo" placeholder="Modelo *" value={f.modelo} onChange={poner('modelo')} className={campo} />
                <input aria-label="Matrícula del vehículo" placeholder="Matrícula *" value={f.matricula} onChange={poner('matricula')} className={`${campo} uppercase`} />
              </div>
            ) : (
              <SearchableSelect options={opcionesVehiculoOrden(propios, clientes)} value={f.vehiculoId} onChange={vehiculoId => { setError(''); setF(x => ({ ...x, vehiculoId })); }}
                placeholder="Buscar vehículo por matrícula, marca o dueño…" emptyMessage="Ningún vehículo coincide" />
            )}
          </fieldset>

          <fieldset className="space-y-2">
            <div className="flex items-center justify-between">
              <legend className="text-xs font-bold text-slate-500 uppercase">Cliente</legend>
              {!dueno && (
                <div className="flex gap-1">
                  <button type="button" data-testid="cliente-nuevo" aria-pressed={f.clienteNuevo} onClick={() => setF(x => ({ ...x, clienteNuevo: true }))} className={pestana(f.clienteNuevo)}>Nuevo</button>
                  <button type="button" data-testid="cliente-existente" aria-pressed={!f.clienteNuevo} onClick={() => setF(x => ({ ...x, clienteNuevo: false }))} className={pestana(!f.clienteNuevo)}>Ya está registrado</button>
                </div>
              )}
            </div>
            {dueno ? (
              <p className="px-3 py-2 border border-blue-200 bg-blue-50 rounded-lg text-sm text-blue-800 font-medium">{dueno.nombre} {dueno.apellidos} <span className="text-[10px] text-blue-400 font-normal">· dueño del vehículo</span></p>
            ) : f.clienteNuevo ? (
              <div className="grid grid-cols-2 gap-2">
                <input aria-label="Nombre del cliente" placeholder="Nombre *" value={f.nombre} onChange={poner('nombre')} className={campo} />
                <input aria-label="Apellidos" placeholder="Apellidos *" value={f.apellidos} onChange={poner('apellidos')} className={campo} />
                <input aria-label="Documento" placeholder="DNI / NIE / Pasaporte *" value={f.documento} onChange={poner('documento')} className={`${campo} col-span-2`} />
                <input aria-label="Teléfono del cliente" type="tel" placeholder="Teléfono" value={f.telefono} onChange={poner('telefono')} className={campo} />
                <input aria-label="Correo del cliente" type="email" placeholder="Correo" value={f.correo} onChange={poner('correo')} className={campo} />
              </div>
            ) : (
              <SearchableSelect options={opcionesClienteOrden(clientes)} value={f.clienteId} onChange={clienteId => { setError(''); setF(x => ({ ...x, clienteId })); }}
                placeholder="Buscar cliente por nombre, documento o teléfono…" emptyMessage="Ningún cliente coincide" />
            )}
          </fieldset>

          {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 cursor-pointer">Cancelar</button>
            <button type="submit" data-testid="confirmar-registro" disabled={guardando} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-bold flex items-center gap-1.5 cursor-pointer">
              <Check size={14} /> {guardando ? 'Guardando…' : 'Guardar y continuar'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
