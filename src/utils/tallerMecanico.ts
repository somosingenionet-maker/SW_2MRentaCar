import type { OrdenTrabajo, OTEstado } from '../types';
import { formatDate } from './dateFormat';
import type { EstadoFiltros } from './filtrosAceite';

/** Estados en los que el coche está físicamente en el taller y el mecánico lo trabaja. */
export type EstadoTaller = Extract<OTEstado, 'recibido' | 'en_reparacion' | 'listo'>;
const ESTADOS_TALLER: EstadoTaller[] = ['recibido', 'en_reparacion', 'listo'];

export const ETIQUETA_ESTADO_TALLER: Record<EstadoTaller, string> = {
  recibido: 'Por empezar',
  en_reparacion: 'En reparación',
  listo: 'Listo',
};

/** Lo que la función `taller-mecanico` devuelve de cada orden: sin precios ni datos del cliente. */
export interface OrdenMecanico {
  id: string;
  numero: string;
  estado: EstadoTaller;
  /** Puede venir vacía en órdenes antiguas. Es solo un día y a veces una fecha prevista. */
  recepcion?: string | null;
  /** Cuándo entró de verdad el coche al taller (fecha y hora, del historial de la orden). Si no consta, la fecha de recepción. */
  ingreso?: string | null;
  fechaEstimadaEntrega?: string | null;
  kilometraje?: number | null;
  problema?: string | null;
  diagnostico?: string | null;
  notas?: string | null;
  /** ISO de la última modificación. */
  actualizada?: string | null;
  vehiculo: { matricula?: string | null; marca?: string | null; modelo?: string | null; anio?: number | null; color?: string | null };
  tareas: { id: string; descripcion: string; hecha: boolean; hechaPor?: string | null; hechaEn?: string | null; /** Minutos que le llevó, si lo indicó. */ duracionMin?: number | null }[];
  piezas: { descripcion: string; cantidad: number }[];
  /** La orden es un cambio de aceite: se muestra el check list de filtros. */
  cambioAceite?: boolean;
  /** Próximo cambio de aceite ya anotado en esta visita (AAAA-MM-DD). */
  proximoCambio?: string | null;
  /** Km del próximo cambio ya anotados en esta visita. */
  proximoKm?: number | null;
  /** Filtros ya marcados: true = cambiado, false = no se cambió; los que faltan están sin revisar. */
  filtros?: EstadoFiltros;
}

export interface PaginaMecanico {
  tecnico: { nombre: string };
  empresa: { nombre: string; color: string; telefono: string };
  ordenes: OrdenMecanico[];
}

/** A partir de esta diferencia con los km de entrada se pide revisar el dato antes de guardarlo. */
const KM_SALTO_AVISO = 1000;

/**
 * Revisa los km que escribe el mecánico al terminar (admite «120.500»). No pueden ser menos que los de entrada; si son
 * muchos más, se avisa sin bloquear.
 */
export function revisarKmSalida(texto: string, entrada: number | null | undefined): { km: number | null; error: string; aviso: string } {
  const limpio = texto.trim();
  if (limpio === '') return { km: null, error: '', aviso: '' };
  const km = /^(\d+|\d{1,3}([. ]\d{3})+)$/.test(limpio) ? Number(limpio.replace(/[. ]/g, '')) : NaN;
  const miles = (n: number) => n.toLocaleString('es-ES');
  if (!Number.isFinite(km) || km <= 0 || km > 2_000_000) return { km: null, error: 'Escribe los kilómetros, sin decimales ni letras.', aviso: '' };
  if (entrada && km < entrada) return { km: null, error: `Al entrar tenía ${miles(entrada)} km: no puede ser menos. Si ese dato está mal, avisa en el taller.`, aviso: '' };
  return { km, error: '', aviso: entrada && km - entrada > KM_SALTO_AVISO ? `Son ${miles(km - entrada)} km más que al entrar. Revisa que esté bien.` : '' };
}

/** No se anotaron los km al recibir el coche y aún se está trabajando en él: se le piden al mecánico. */
export const faltaKmEntrada = (o: Pick<OrdenMecanico, 'estado' | 'kilometraje'>): boolean => o.estado !== 'listo' && !o.kilometraje;

/** Tareas hechas y totales de una orden del mecánico. */
export function progresoMecanico(o: Pick<OrdenMecanico, 'tareas'>): { hechas: number; total: number } {
  return { hechas: o.tareas.filter(t => t.hecha).length, total: o.tareas.length };
}

/** Instante de ingreso de una orden en milisegundos; sin dato válido, al final de la lista. */
const msIngreso = (o: Pick<OrdenMecanico, 'ingreso' | 'recepcion'>): number => {
  const t = Date.parse(o.ingreso || o.recepcion || '');
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
};

/**
 * Lista del mecánico: primero lo que está trabajando, luego lo pendiente de empezar y al final lo ya listo. Dentro de
 * cada grupo, el coche que entró antes (fecha y hora) va primero y los nuevos se quedan abajo: se van sacando en orden.
 */
const PRIORIDAD: Record<EstadoTaller, number> = { en_reparacion: 0, recibido: 1, listo: 2 };
export function ordenarParaMecanico(ordenes: OrdenMecanico[]): OrdenMecanico[] {
  return [...ordenes].sort((a, b) => {
    const ia = msIngreso(a), ib = msIngreso(b);
    return PRIORIDAD[a.estado] - PRIORIDAD[b.estado]
      || (ia === ib ? 0 : ia < ib ? -1 : 1)
      || (a.numero ?? '').localeCompare(b.numero ?? '', undefined, { numeric: true });
  });
}

/** «10 nov. 2026 · 12:27» (hora local del aparato); si solo hay el día, solo el día; sin dato, «—». */
export function formatoIngreso(valor: string | null | undefined): string {
  if (!valor) return '—';
  if (!valor.includes('T')) return formatDate(valor);
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${formatDate(`${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`)} · ${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/** Órdenes que no estaban en la lista anterior: las que acaban de asignarle. Sin lista anterior (primera carga) no hay nuevas. */
export function ordenesNuevas(anteriores: ReadonlySet<string> | null, actuales: Pick<OrdenMecanico, 'id'>[]): string[] {
  if (!anteriores) return [];
  return actuales.map(o => o.id).filter(id => !anteriores.has(id));
}

/** «hace 5 min», «hace 2 h», «hace 3 d». */
export function haceCuanto(iso: string | null | undefined, ahora: number = Date.now()): string {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, Math.round((ahora - t) / 1000));
  if (s < 45) return 'ahora mismo';
  const min = Math.round(s / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

/** Descripción corta del coche: «Peugeot 3008 (2020, blanco)». */
export function descripcionVehiculo(v: OrdenMecanico['vehiculo']): string {
  const nombre = [v.marca, v.modelo].filter(Boolean).join(' ') || 'Vehículo';
  const detalle = [v.anio, v.color].filter(Boolean).join(', ');
  return detalle ? `${nombre} (${detalle})` : nombre;
}

// ── Lado del personal: tablero del taller ────────────────────────────────────

export interface FichaTaller {
  ot: OrdenTrabajo;
  estado: EstadoTaller;
  hechas: number;
  total: number;
}

/** Tareas de una orden = sus líneas de mano de obra. Hechas = las que el mecánico ha marcado. */
export function progresoOT(ot: Pick<OrdenTrabajo, 'lineas'>, hechasIds: ReadonlySet<string> | undefined): { hechas: number; total: number } {
  const tareas = (ot.lineas ?? []).filter(l => l.tipo === 'mano_de_obra');
  return { total: tareas.length, hechas: tareas.filter(l => hechasIds?.has(l.id)).length };
}

/** Coches que hay ahora en el taller, con su avance: lo que se está trabajando primero. */
export function fichasTaller(ordenes: OrdenTrabajo[], tareasHechas: Record<string, string[]>): FichaTaller[] {
  return ordenes
    .filter((ot): ot is OrdenTrabajo & { estado: EstadoTaller } => (ESTADOS_TALLER as string[]).includes(ot.estado))
    .map(ot => ({ ot, estado: ot.estado, ...progresoOT(ot, new Set(tareasHechas[ot.id] ?? [])) }))
    .sort((a, b) => PRIORIDAD[a.estado] - PRIORIDAD[b.estado] || (b.ot.fechaActualizacion ?? '').localeCompare(a.ot.fechaActualizacion ?? ''));
}

/** Agrupa las filas de `ot_tareas` por orden: { otId: [lineaId, ...] }. */
export function agruparTareasHechas(filas: { otId: string; lineaId: string }[]): Record<string, string[]> {
  const r: Record<string, string[]> = {};
  for (const f of filas) (r[f.otId] ??= []).push(f.lineaId);
  return r;
}

// ── Mensajes de WhatsApp al mecánico ─────────────────────────────────────────

/** Aviso de un coche asignado. No lleva el enlace del taller: solo se guarda su hash, así que no se puede volver a mostrar. */
export function mensajeAvisoMecanico(d: { nombre: string; vehiculo: string; matricula: string; problema?: string }): string {
  const problema = (d.problema ?? '').split('\n')[0].trim().slice(0, 140);
  return `Hola ${d.nombre}, te hemos asignado el ${d.vehiculo}${d.matricula ? ` (${d.matricula})` : ''}.${problema ? ` Problema: ${problema}.` : ''} Lo tienes en tu lista del taller.`;
}

/** Primer envío del enlace personal del mecánico. */
export function mensajeEnlaceMecanico(d: { nombre: string; empresa: string; enlace: string }): string {
  return `Hola ${d.nombre}, este es tu enlace personal del taller de ${d.empresa}: ${d.enlace}\n\nÁbrelo desde el móvil y guárdalo (puedes añadirlo a la pantalla de inicio). Ahí verás los coches que te asignemos y podrás marcar las tareas. No lo compartas.`;
}

/**
 * Teléfono listo para wa.me: solo dígitos y con prefijo de país. Un móvil o fijo español de 9 dígitos sin prefijo
 * («644 09 50 97») recibe el 34; un «00» internacional se quita. Cualquier otro número se deja como está.
 */
function telefonoWhatsApp(telefono: string | undefined): string {
  const digitos = (telefono ?? '').replace(/\D/g, '');
  if (digitos.startsWith('00')) return digitos.slice(2);
  return /^[6-9]\d{8}$/.test(digitos) ? `34${digitos}` : digitos;
}

/** Enlace de WhatsApp con el texto escrito; si hay teléfono abre el chat directamente, si no deja elegir contacto. */
export function enlaceWhatsApp(telefono: string | undefined, texto: string): string {
  return `https://wa.me/${telefonoWhatsApp(telefono)}?text=${encodeURIComponent(texto)}`;
}
