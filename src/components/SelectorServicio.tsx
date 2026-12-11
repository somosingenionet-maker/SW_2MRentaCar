import type { LineaOTTipo, ServicioTaller } from '../types';
import { fmt2 } from '../utils/moneda';
import { puedeGuardarComoServicio, servicioPorNombre, serviciosDisponibles } from '../utils/serviciosTaller';

interface Props {
  tipo: LineaOTTipo;
  descripcion: string;
  precioUnitario: number | '';
  servicios: ServicioTaller[];
  /** La orden es de un coche de la flota propia: no hay precio de venta, así que no se ofrece guardar como servicio. */
  esFlota: boolean;
  guardar: boolean;
  onElegir: (s: ServicioTaller) => void;
  onGuardar: (v: boolean) => void;
}

/**
 * En una línea de mano de obra: elegir uno de los servicios del taller (rellena la descripción y el precio) o escribir uno
 * nuevo en la descripción y, si se quiere, guardarlo en la lista para la próxima vez.
 */
export function SelectorServicio({ tipo, descripcion, precioUnitario, servicios, esFlota, guardar, onElegir, onGuardar }: Props) {
  if (tipo !== 'mano_de_obra') return null;
  const disponibles = serviciosDisponibles(servicios);
  const elegido = servicioPorNombre(disponibles, descripcion);
  const ofrecerGuardar = !esFlota && puedeGuardarComoServicio(servicios, { tipo, descripcion, precioUnitario });
  if (disponibles.length === 0 && !ofrecerGuardar) return null;
  return (
    <div className="space-y-1.5">
      {disponibles.length > 0 && (
        <select data-testid="selector-servicio" aria-label="Elegir un servicio del taller" value={elegido?.id ?? ''}
          onChange={e => { const s = disponibles.find(x => x.id === e.target.value); if (s) onElegir(s); }}
          className="w-full px-2 py-1.5 border border-blue-200 rounded-lg text-xs focus:outline-none bg-blue-50/50 text-slate-700">
          <option value="">Elegir un servicio del taller… (o escribe uno nuevo en la descripción)</option>
          {disponibles.map(s => <option key={s.id} value={s.id}>{s.nombre} — {fmt2(s.precio)} €</option>)}
        </select>
      )}
      {ofrecerGuardar && (
        <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 cursor-pointer">
          <input type="checkbox" data-testid="guardar-servicio" checked={guardar} onChange={e => onGuardar(e.target.checked)} />
          Guardar «{descripcion.trim()}» ({fmt2(Number(precioUnitario))} €) en Servicios del taller
        </label>
      )}
    </div>
  );
}
