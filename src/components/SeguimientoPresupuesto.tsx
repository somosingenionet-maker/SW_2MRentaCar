import { Check, FileText, Mail, MessageCircle, Save } from 'lucide-react';
import type { VersionPresupuesto } from '../utils/presupuestoVersiones';
import { cambiosEntre, mismoPresupuesto } from '../utils/presupuestoVersiones';
import type { OrdenTrabajo } from '../types';
import { fmt2 } from '../utils/moneda';
import { formatDate } from '../utils/dateFormat';

interface Props {
  ot: OrdenTrabajo;
  versiones: VersionPresupuesto[];
  onVer: (v: VersionPresupuesto) => void;
  onGuardarCopia: () => void;
  /** Acciones con el presupuesto actual cuando ya no coincide con la última copia; sin ellas no se ofrecen. */
  onAprobar?: () => void;
  onWhatsApp?: () => void;
  onCorreo?: () => void;
}

const fecha = (iso: string) => formatDate(iso.slice(0, 10));
const euros = (n: number) => `${fmt2(n)} €`;
const diferencia = (n: number) => `${n > 0 ? '+' : '−'}${fmt2(Math.abs(n))} €`;

/** Seguimiento de los presupuestos de una orden: cada versión congelada, qué cambió y si la orden ya dice otra cosa. */
export function SeguimientoPresupuesto({ ot, versiones, onVer, onGuardarCopia, onAprobar, onWhatsApp, onCorreo }: Props) {
  const ultima = versiones[versiones.length - 1];
  const haCambiado = !!ultima && !mismoPresupuesto(ultima.contenido, ot);
  const boton = 'flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border bg-white transition';

  if (!ultima) {
    return (
      <div data-testid="seguimiento-presupuesto" className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
        <p className="text-xs text-slate-500">Esta orden todavía no tiene ninguna copia guardada del presupuesto.</p>
        <button type="button" data-testid="guardar-copia" onClick={onGuardarCopia} className={`${boton} border-slate-200 text-slate-600 hover:bg-slate-100`}>
          <Save size={13} /> Guardar copia del presupuesto actual
        </button>
      </div>
    );
  }

  return (
    <div data-testid="seguimiento-presupuesto" className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
      <p className="text-xs font-bold uppercase text-slate-500">Seguimiento de presupuestos</p>
      <ul className="space-y-2">
        {versiones.map((v, i) => {
          const primera = versiones[0].contenido.total;
          const cambios = i > 0 ? cambiosEntre(versiones[i - 1].contenido, v.contenido) : [];
          return (
            <li key={v.version} data-testid="version-presupuesto" className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">{v.version === 1 ? 'v1 · Primer presupuesto' : `v${v.version}`}</span>
                <span className="text-xs font-mono font-bold text-slate-800">
                  {euros(v.contenido.total)}
                  {i > 0 && Math.abs(v.contenido.total - primera) > 0.005 && (
                    <span className="ml-1.5 text-[10px] text-slate-400">({diferencia(v.contenido.total - primera)} sobre el primero)</span>
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                {[
                  v.enviadoEn && `Enviado el ${fecha(v.enviadoEn)}`,
                  v.aprobadoEn && `Aprobado el ${fecha(v.aprobadoEn)}`,
                  !v.enviadoEn && !v.aprobadoEn && `Copia guardada el ${fecha(v.creadoEn)}`,
                  v.creadoPor && `por ${v.creadoPor}`,
                ].filter(Boolean).join(' · ')}
              </p>
              {cambios.length > 0 && (
                <ul className="text-[11px] text-slate-500 list-disc pl-4">
                  {cambios.map((c, n) => <li key={n}>{c}</li>)}
                </ul>
              )}
              <button type="button" data-testid="ver-version" onClick={() => onVer(v)} className="flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline">
                <FileText size={11} /> Ver / Descargar v{v.version}
              </button>
            </li>
          );
        })}
      </ul>

      {haCambiado && (
        <div data-testid="presupuesto-cambiado" className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 space-y-2">
          <p className="text-xs font-semibold text-amber-800">
            La orden ha cambiado desde la v{ultima.version}: ahora son {euros(ot.total)}
            {Math.abs(ot.total - ultima.contenido.total) > 0.005 && ` (${diferencia(ot.total - ultima.contenido.total)})`}.
          </p>
          <ul className="text-[11px] text-amber-800 list-disc pl-4">
            {cambiosEntre(ultima.contenido, ot).map((c, n) => <li key={n}>{c}</li>)}
          </ul>
          <div className="flex flex-wrap gap-2">
            {onWhatsApp && <button type="button" data-testid="nuevo-whatsapp" onClick={onWhatsApp} className={`${boton} border-green-300 text-green-700 hover:bg-green-50`}><MessageCircle size={13} /> Enviar por WhatsApp</button>}
            {onCorreo && <button type="button" data-testid="nuevo-correo" onClick={onCorreo} className={`${boton} border-blue-300 text-blue-700 hover:bg-blue-50`}><Mail size={13} /> Enviar por correo</button>}
            {onAprobar && <button type="button" data-testid="nuevo-aprobado" onClick={onAprobar} className={`${boton} border-teal-300 text-teal-700 hover:bg-teal-50`}><Check size={13} /> El cliente aprobó el cambio</button>}
            <button type="button" data-testid="guardar-copia" onClick={onGuardarCopia} className={`${boton} border-slate-200 text-slate-600 hover:bg-slate-100`}><Save size={13} /> Guardar como v{ultima.version + 1}</button>
          </div>
        </div>
      )}
    </div>
  );
}
