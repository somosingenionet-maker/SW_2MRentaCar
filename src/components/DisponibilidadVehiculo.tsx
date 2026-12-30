import { useState } from 'react';
import { Ban, CheckCircle2 } from 'lucide-react';
import type { Cliente, Reserva, Vehiculo } from '../types';
import { reservasPorCumplir } from '../utils/noDisponible';
import { formatDate } from '../utils/dateFormat';
import { hoyISO } from '../utils/fechas';

interface Props {
  vehiculo: Vehiculo;
  reservas: Reserva[];
  clientes: Cliente[];
  onGuardar: (vehiculo: Vehiculo) => void;
}

/** Ficha de un coche de la flota: retirarlo del alquiler o volver a ponerlo disponible. */
export default function DisponibilidadVehiculo({ vehiculo, reservas, clientes, onGuardar }: Props) {
  const [marcando, setMarcando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const pendientes = reservasPorCumplir(reservas, vehiculo.id, hoyISO());

  const aviso = pendientes.length > 0 && (
    <div data-testid="reservas-afectadas" className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
      <p className="font-bold">
        {pendientes.length === 1 ? 'Tiene 1 reserva por cumplir' : `Tiene ${pendientes.length} reservas por cumplir`}. No se anulan: cámbiales el vehículo en Alquileres.
      </p>
      <ul className="mt-1 space-y-0.5">
        {pendientes.slice(0, 5).map(r => {
          const c = clientes.find(x => x.id === r.clienteId);
          return <li key={r.id}>{formatDate(r.fechaInicio)} → {formatDate(r.fechaFin)} · {c ? `${c.nombre} ${c.apellidos}` : 'Cliente desasociado'}</li>;
        })}
        {pendientes.length > 5 && <li>…y {pendientes.length - 5} más.</li>}
      </ul>
    </div>
  );

  if (vehiculo.noDisponible) {
    return (
      <div data-testid="ficha-disponibilidad" className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Ban className="w-4 h-4 text-rose-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-rose-700">No disponible para alquiler</p>
              {vehiculo.noDisponibleMotivo && <p className="text-[11px] text-rose-600">{vehiculo.noDisponibleMotivo}</p>}
            </div>
          </div>
          <button type="button" data-testid="poner-disponible" onClick={() => onGuardar({ ...vehiculo, noDisponible: false, noDisponibleMotivo: null })}
            className="shrink-0 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer">
            Poner disponible
          </button>
        </div>
        {aviso}
      </div>
    );
  }

  return (
    <div data-testid="ficha-disponibilidad" className="rounded-xl border border-slate-100 bg-slate-50 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-bold text-emerald-700"><CheckCircle2 className="w-4 h-4" /> Disponible para alquiler</p>
        {!marcando && (
          <button type="button" data-testid="marcar-no-disponible" onClick={() => { setMotivo(''); setMarcando(true); }}
            className="rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-bold text-rose-600 hover:bg-rose-50 cursor-pointer">
            Marcar No Disponible
          </button>
        )}
      </div>
      {marcando && (
        <form className="space-y-2" onSubmit={e => { e.preventDefault(); onGuardar({ ...vehiculo, noDisponible: true, noDisponibleMotivo: motivo.trim() || null }); setMarcando(false); }}>
          <input type="text" aria-label="Motivo" placeholder="Motivo (opcional): avería, uso propio, en venta…" value={motivo} onChange={e => setMotivo(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />
          {aviso}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMarcando(false)} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600 cursor-pointer">Cancelar</button>
            <button type="submit" data-testid="confirmar-no-disponible" className="rounded-lg bg-rose-600 hover:bg-rose-700 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer">Marcar No Disponible</button>
          </div>
        </form>
      )}
    </div>
  );
}
