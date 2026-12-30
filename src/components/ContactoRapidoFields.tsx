import type { ContactoPresupuesto } from '../types';

const campo = 'w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white';

/** Presupuesto sin registrar: solo lo necesario para identificar a quien lo pide y mandárselo. */
export default function ContactoRapidoFields({ value, onChange }: { value: ContactoPresupuesto; onChange: (c: ContactoPresupuesto) => void }) {
  const poner = (k: keyof ContactoPresupuesto) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value });
  return (
    <div data-testid="contacto-rapido" className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 space-y-2">
      <input type="text" aria-label="Nombre de quien pide el presupuesto" placeholder="Nombre *" value={value.nombre} onChange={poner('nombre')} className={campo} />
      <div className="grid grid-cols-2 gap-2">
        <input type="tel" aria-label="Teléfono" placeholder="Teléfono (para WhatsApp)" value={value.telefono ?? ''} onChange={poner('telefono')} className={campo} />
        <input type="email" aria-label="Correo" placeholder="Correo" value={value.correo ?? ''} onChange={poner('correo')} className={campo} />
        <input type="text" aria-label="Vehículo" placeholder="Vehículo (ej.: Seat Ibiza)" value={value.vehiculo ?? ''} onChange={poner('vehiculo')} className={campo} />
        <input type="text" aria-label="Matrícula" placeholder="Matrícula" value={value.matricula ?? ''} onChange={poner('matricula')} className={`${campo} uppercase`} />
      </div>
      <p className="text-[11px] text-slate-500">No se crea ninguna ficha. Si lo aprueba, ahí se pedirán los datos completos.</p>
    </div>
  );
}
