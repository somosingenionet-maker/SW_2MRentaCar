import { useState } from 'react';
import { Wrench, Plus, Edit2, Trash2, Check } from 'lucide-react';
import { InputPrecio } from './InputPrecio';
import type { ServicioTaller } from '../types';
import { genId } from '../utils/id';
import { fmt2 } from '../utils/moneda';
import { nombreServicioRepetido, ordenarServicios, servicioManoDeObra } from '../utils/serviciosTaller';

interface Props {
  servicios: ServicioTaller[];
  onAdd: (s: ServicioTaller) => void;
  onUpdate: (s: ServicioTaller) => void;
  onDelete: (id: string) => void;
}

interface Formulario { nombre: string; precio: string; activo: boolean; error: string }

/** Catálogo de servicios del taller con su precio: se eligen al añadir una línea de mano de obra a una orden. */
export default function ServiciosPanel({ servicios, onAdd, onUpdate, onDelete }: Props) {
  const [form, setForm] = useState<Formulario | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [borrar, setBorrar] = useState<string | null>(null);
  const ordenados = ordenarServicios(servicios);
  const idPrecioHora = servicioManoDeObra(servicios)?.id;

  const abrir = (s?: ServicioTaller) => {
    setEditandoId(s?.id ?? null);
    setForm({ nombre: s?.nombre ?? '', precio: s ? String(s.precio) : '', activo: s?.activo ?? true, error: '' });
  };

  const guardar = () => {
    if (!form) return;
    const nombre = form.nombre.trim().replace(/\s+/g, ' ');
    const precio = Number(form.precio.replace(',', '.'));
    if (!nombre) { setForm({ ...form, error: 'Escribe el nombre del servicio.' }); return; }
    if (form.precio.trim() === '' || !Number.isFinite(precio) || precio < 0) { setForm({ ...form, error: 'Indica un precio válido (0 o más).' }); return; }
    if (nombreServicioRepetido(servicios, nombre, editandoId)) { setForm({ ...form, error: 'Ya hay un servicio con ese nombre.' }); return; }
    const datos = { nombre, precio: Math.round(precio * 100) / 100, activo: form.activo };
    const existente = editandoId ? servicios.find(s => s.id === editandoId) : undefined;
    if (existente) onUpdate({ ...existente, ...datos });
    else onAdd({ id: genId('serv'), orden: Math.max(0, ...servicios.map(s => s.orden)) + 1, ...datos });
    setForm(null);
    setEditandoId(null);
  };

  return (
    <div className="p-5 space-y-3" data-testid="panel-servicios">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
          <Wrench className="w-3.5 h-3.5 text-blue-500" /> Servicios del taller
        </h3>
        <button type="button" onClick={() => abrir()} className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition cursor-pointer">
          <Plus className="w-3 h-3" /> Añadir
        </button>
      </div>

      {form && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-2" data-testid="form-servicio">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="text" value={form.nombre} onChange={e => setForm({ ...form, nombre: e.target.value, error: '' })} placeholder="Nombre * (ej.: Cambio de aceite)" aria-label="Nombre del servicio"
              className="sm:col-span-2 w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            <InputPrecio value={form.precio} onChange={e => setForm({ ...form, precio: e.target.value, error: '' })} placeholder="Precio en € *" aria-label="Precio en euros"
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
          </div>
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
            <input type="checkbox" checked={form.activo} onChange={e => setForm({ ...form, activo: e.target.checked })} />
            Disponible al crear órdenes
          </label>
          {form.error && <p role="alert" className="text-xs font-semibold text-rose-600">{form.error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => { setForm(null); setEditandoId(null); }} className="px-3 py-1.5 text-xs font-semibold text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition cursor-pointer">Cancelar</button>
            <button type="button" onClick={guardar} className="px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition flex items-center gap-1 cursor-pointer"><Check className="w-3 h-3" /> Guardar</button>
          </div>
        </div>
      )}

      {ordenados.length === 0 ? (
        <p className="text-xs text-slate-400 italic text-center py-3">Sin servicios. Añade el primero.</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2">
          {ordenados.map(s => (
            <div key={s.id} data-testid="fila-servicio" className={`flex items-center justify-between gap-2 border rounded-xl px-3 py-2.5 ${s.activo ? 'bg-slate-50 border-slate-100' : 'bg-slate-50/50 border-slate-100 opacity-70'}`}>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-700 truncate">{s.nombre}{!s.activo && <span className="ml-2 text-[10px] font-bold text-slate-400 uppercase">No disponible</span>}</p>
                <p className="text-xs text-slate-500">{fmt2(s.precio)} €{s.id === idPrecioHora && <span className="ml-2 text-[10px] font-bold text-blue-600">Precio por hora por defecto</span>}</p>
              </div>
              {borrar === s.id ? (
                <div className="flex items-center gap-1.5 text-[11px] shrink-0">
                  <span className="font-semibold text-amber-700">¿Eliminar?</span>
                  <button type="button" onClick={() => { onDelete(s.id); setBorrar(null); }} className="px-2 py-1 rounded-md bg-rose-600 text-white font-bold cursor-pointer">Sí</button>
                  <button type="button" onClick={() => setBorrar(null)} className="px-2 py-1 rounded-md border border-slate-300 text-slate-600 font-bold cursor-pointer">No</button>
                </div>
              ) : (
                <div className="flex gap-1 shrink-0">
                  <button type="button" onClick={() => abrir(s)} aria-label={`Editar ${s.nombre}`} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition cursor-pointer"><Edit2 className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => setBorrar(s.id)} aria-label={`Eliminar ${s.nombre}`} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      <p className="text-[11px] text-slate-400">Se eligen al añadir una línea de «Mano de obra» a una orden: rellenan la descripción y el precio, que se pueden cambiar. El precio de «Mano de obra» sale ya puesto en cada línea nueva: edítalo aquí para cambiarlo. Cambiar o eliminar un servicio no toca las órdenes que ya lo llevan.</p>
    </div>
  );
}
