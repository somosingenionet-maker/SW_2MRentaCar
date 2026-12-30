import { useState } from 'react';
import { CreditCard } from 'lucide-react';
import type { Cliente } from '../types';
import { enmascararNumero, estadoTarjeta, formatearNumero, validarTarjeta, type DatosTarjeta } from '../utils/tarjeta';
import TarjetaClienteFields from './TarjetaClienteFields';

export interface BorradorTarjeta extends DatosTarjeta { error: string }

interface Props {
  cliente: Cliente;
  /** Lo que se está escribiendo; null = solo se muestra. Lo guarda la ventana para no cerrarse a medias. */
  edicion: BorradorTarjeta | null;
  onEdicion: (e: BorradorTarjeta | null) => void;
  onGuardar: (cliente: Cliente) => void;
}

/** La tarjeta del cliente dentro de la reserva: verla (oculta salvo los 4 últimos), añadirla o cambiarla. Se guarda en su ficha. */
export default function TarjetaReserva({ cliente, edicion, onEdicion, onGuardar }: Props) {
  const [visible, setVisible] = useState(false);
  const { tarjetaNumero: numero, tarjetaCaducidad: caducidad } = cliente;
  const hay = !!(numero || caducidad);
  const estado = estadoTarjeta(caducidad);

  const guardar = () => {
    if (!edicion) return;
    const datos = { tarjetaNumero: edicion.tarjetaNumero ?? '', tarjetaCaducidad: edicion.tarjetaCaducidad ?? '' };
    const error = validarTarjeta(datos);
    if (error) { onEdicion({ ...edicion, error }); return; }
    onGuardar({ ...cliente, ...datos });
    onEdicion(null);
  };

  return (
    <div data-testid="tarjeta-reserva" className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-2">
      <div className="flex gap-2.5 items-center">
        <CreditCard className="w-5 h-5 text-blue-600 shrink-0" />
        <div className="min-w-0 flex-1">
          <span className="text-[9px] text-slate-400 font-bold block uppercase">Tarjeta del cliente</span>
          {hay ? (
            <span className="flex items-center gap-1.5 flex-wrap font-bold text-slate-800">
              {numero && <span data-testid="tarjeta-reserva-numero" className="font-mono">{visible ? formatearNumero(numero) : enmascararNumero(numero)}</span>}
              {caducidad && <span className="font-semibold text-slate-600">· caduca {caducidad}</span>}
              {estado === 'caducada' && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700">Caducada</span>}
              {estado === 'caduca_pronto' && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-700">Caduca pronto</span>}
              {numero && (
                <button type="button" data-testid="tarjeta-reserva-ver" onClick={() => setVisible(v => !v)} className="text-[10px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer">
                  {visible ? 'Ocultar' : 'Mostrar'}
                </button>
              )}
            </span>
          ) : <span className="text-slate-400">Sin informar</span>}
        </div>
        {!edicion && (
          <button type="button" data-testid="tarjeta-reserva-editar" onClick={() => onEdicion({ tarjetaNumero: numero ?? '', tarjetaCaducidad: caducidad ?? '', error: '' })}
            className="text-[11px] font-bold text-blue-700 hover:text-blue-900 cursor-pointer shrink-0">
            {hay ? 'Editar' : 'Añadir'}
          </button>
        )}
      </div>

      {edicion && (
        <form noValidate onSubmit={e => { e.preventDefault(); guardar(); }} className="space-y-2">
          <TarjetaClienteFields value={edicion} onChange={cambio => onEdicion({ ...edicion, ...cambio, error: '' })} />
          {edicion.error && <p role="alert" className="text-[11px] font-semibold text-rose-600">{edicion.error}</p>}
          <p className="text-[10px] text-slate-400">Se guarda en la ficha de {cliente.nombre}: sirve también para sus otras reservas.</p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => onEdicion(null)} className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-600 cursor-pointer">Cancelar</button>
            <button type="submit" data-testid="tarjeta-reserva-guardar" className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer">Guardar tarjeta</button>
          </div>
        </form>
      )}
    </div>
  );
}
