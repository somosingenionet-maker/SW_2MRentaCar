import { useState, useMemo, useEffect } from 'react';
import { avisoKilometraje } from '../utils/kilometraje';
import ModalShell from './ModalShell';
import { usePaginacion } from '../utils/usePaginacion';
import Pagination from './Pagination';
import { siguienteNumero } from '../utils/numeracion';
import { vehiculosEnTaller } from '../utils/tallerOcupacion';
import { useSeleccion } from '../utils/useSeleccion';
import { AnimatePresence, motion } from 'motion/react';
import {
  ClipboardList, Plus, Search, ChevronRight, X, Check, Trash2,
  Car, User, Calendar, Gauge, Wrench, Package, AlertCircle, FileText,
  Bell, Printer, Pencil, MessageCircle, Mail, AlertTriangle, Droplets
} from 'lucide-react';
import { OrdenTrabajo, OTEstado, LineaOT, LineaOTTipo, Vehiculo, Cliente, EventoOT, Tecnico, ServicioTaller, PresupuestoGuardado, ContactoPresupuesto, Cliente as ClienteNuevo, Vehiculo as VehiculoNuevo } from '../types';
import { getEmpresaConfig } from '../data/empresaConfig';
import { FLOTA_CLIENTE_ID } from '../utils/flota';
import { formatoDuracion, formatoHorasCobradas, horasCobradas, tiempoRegistrado } from '../utils/duracionTarea';
import TableroTaller from './TableroTaller';
import { ChecklistFiltros } from './ChecklistFiltros';
import { SelectorServicio } from './SelectorServicio';
import SearchableSelect from './SearchableSelect';
import ContactoRapidoFields from './ContactoRapidoFields';
import RegistrarDatosModal from './RegistrarDatosModal';
import { clienteDeOT, limpiarContacto, pendienteDeRegistrar, vehiculoDeOT, type Registro } from '../utils/contactoOT';
import { opcionesClienteOrden, opcionesVehiculoOrden } from '../utils/opcionesOrden';
import { cambiarTipoLinea, precioManoDeObra, puedeGuardarComoServicio } from '../utils/serviciosTaller';
import type { EstadoFiltros, FiltroId } from '../utils/filtrosAceite';
import { FILTROS_ACEITE } from '../utils/filtrosAceite';
import { enlaceWhatsApp, mensajeAvisoMecanico } from '../utils/tallerMecanico';
import { genId } from '../utils/id';
import { SeguimientoPresupuesto } from './SeguimientoPresupuesto';
import { contenidoPresupuesto, versionesPresupuesto, type VersionPresupuesto } from '../utils/presupuestoVersiones';
import { admitePresupuesto, mensajePresupuesto, situacionPresupuesto } from '../utils/presupuestoOT';
import { InputPrecio } from './InputPrecio';
import { fmt2 } from '../utils/moneda';

interface Props {
  ordenes: OrdenTrabajo[];
  vehiculos: Vehiculo[];
  clientes: Cliente[];
  tecnicos: Tecnico[];
  onAdd: (ot: OrdenTrabajo) => void;
  onUpdate: (ot: OrdenTrabajo) => void;
  onDelete: (id: string) => void;
  /** Tareas que los mecánicos han marcado como hechas: { otId: [lineaId, ...] }. */
  tareasHechas?: Record<string, string[]>;
  /** Lo que le llevó cada tarea hecha, en minutos: { otId: { lineaId: minutos } }. */
  duracionesTareas?: Record<string, Record<string, number>>;
  /** Check list del cambio de aceite de cada orden: { otId: { aire: true, diesel: false } }. */
  filtrosOT?: Record<string, EstadoFiltros>;
  /** Marca un filtro (true = cambiado, false = no se cambió, null = quitar la marca). */
  onFiltro?: (otId: string, filtro: FiltroId, cambiado: boolean | null) => void;
  /** Servicios del taller con precio (Empresa → Servicios del taller), para las líneas de mano de obra. */
  servicios?: ServicioTaller[];
  /** Guarda un servicio nuevo escrito al añadir una línea. */
  onAddServicio?: (s: ServicioTaller) => void;
  /** Copias fijas de los presupuestos de las órdenes. */
  presupuestosGuardados?: PresupuestoGuardado[];
  /** Guarda una copia fija al enviar, aprobar o pedirla a mano. */
  onGuardarPresupuesto?: (p: PresupuestoGuardado) => void;
  /** Orden que debe abrirse al entrar (por ejemplo, al llegar desde una cita de la Agenda). */
  abrirId?: string | null;
  /** Se llama cuando ya se ha atendido `abrirId`, para que la app lo olvide. */
  onAbierta?: () => void;
  /** Guarda el cliente y el vehículo de un presupuesto sin registrar. Devuelve false si no se pudo. */
  onRegistrarDatos?: (datos: { cliente?: ClienteNuevo; vehiculo?: VehiculoNuevo }) => Promise<boolean>;
}

const ESTADO_META: Record<OTEstado, { label: string; color: string; bg: string }> = {
  presupuesto:   { label: 'Presupuesto',   color: 'text-violet-700', bg: 'bg-violet-50' },
  recibido:      { label: 'Recibido',      color: 'text-slate-600',  bg: 'bg-slate-100' },
  en_reparacion: { label: 'En reparación', color: 'text-orange-700', bg: 'bg-orange-50' },
  listo:         { label: 'Listo',         color: 'text-cyan-700',   bg: 'bg-cyan-50' },
  entregado:     { label: 'Entregado',     color: 'text-teal-700',   bg: 'bg-teal-100' },
  cancelado:     { label: 'Cancelado',     color: 'text-rose-600',   bg: 'bg-rose-50' },
};

const ESTADO_FLOW: OTEstado[] = [
  'presupuesto', 'recibido', 'en_reparacion', 'listo', 'entregado'
];

const TIPO_META: Record<LineaOTTipo, { label: string; icon: React.ReactNode }> = {
  mano_de_obra: { label: 'Mano de obra', icon: <Wrench size={12} /> },
  producto:     { label: 'Producto',     icon: <Package size={12} /> },
};

const IVA_DEFAULT = 21;

interface LineaForm {
  tipo: LineaOTTipo;
  descripcion: string;
  cantidad: number | '';
  precioUnitario: number | '';
  costoUnitario: number | '';
  /** Solo en líneas nuevas de mano de obra: guardar lo escrito en Servicios del taller. */
  guardarServicio?: boolean;
}

const EMPTY_LINEA: LineaForm = {
  tipo: 'mano_de_obra',
  descripcion: '',
  cantidad: 1,
  precioUnitario: '',
  costoUnitario: '',
};

interface OTForm {
  vehiculoId: string;
  clienteId: string;
  fechaRecepcion: string;
  fechaEstimadaEntrega: string;
  kilometrajeEntrada: number | '';
  descripcionProblema: string;
  diagnostico: string;
  tecnicoAsignado: string;
  notas: string;
  ivaPct: number;
  /** Presupuesto sin registrar cliente ni vehículo: solo los datos de contacto. */
  sinRegistrar?: boolean;
  contacto?: ContactoPresupuesto;
  /** Solo al crear: la orden es un cambio de aceite y lleva el check list de filtros. */
  esCambioAceite?: boolean;
}

const EMPTY_OT_FORM: OTForm = {
  vehiculoId: '',
  clienteId: '',
  fechaRecepcion: new Date().toISOString().split('T')[0],
  fechaEstimadaEntrega: '',
  kilometrajeEntrada: '',
  descripcionProblema: '',
  diagnostico: '',
  tecnicoAsignado: '',
  notas: '',
  ivaPct: IVA_DEFAULT,
};

function calcTotals(lineas: LineaOT[], ivaPct: number) {
  const subtotal = lineas.reduce((s, l) => s + l.subtotal, 0);
  const totalIva = subtotal * (ivaPct / 100);
  return { subtotal, totalIva, total: subtotal + totalIva };
}

function BadgeEstado({ estado, presupuestoEstado, presupuestoAprobado, notificacionEnviada }: {
  estado: OTEstado;
  presupuestoEstado?: 'pendiente' | 'enviado';
  presupuestoAprobado?: boolean;
  notificacionEnviada?: boolean;
}) {
  const m = ESTADO_META[estado];
  const presupuestoEnviado = presupuestoEstado === 'enviado';
  if (estado === 'presupuesto' && presupuestoAprobado) return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-700">Aprobado</span>;
  if (estado === 'presupuesto' && presupuestoEstado === 'enviado') return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700">Enviado</span>;
  if (estado === 'recibido' && presupuestoAprobado) return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-700">Aprobado</span>;
  if (estado === 'recibido' && presupuestoEnviado) return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">Presupuesto enviado</span>;
  if (estado === 'recibido' && !presupuestoAprobado) return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Pdte. diagnóstico</span>;
  if (estado === 'listo' && notificacionEnviada) return <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700">Notificado</span>;
  return <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${m.bg} ${m.color}`}>{m.label}</span>;
}

function evento(descripcion: string): EventoOT {
  return { fecha: new Date().toISOString(), descripcion };
}

export default function OrdenesTrabajoTab({ ordenes, vehiculos, clientes, tecnicos, onAdd, onUpdate, onDelete, tareasHechas = {}, duracionesTareas = {}, filtrosOT = {}, onFiltro, servicios = [], onAddServicio, presupuestosGuardados = [], onGuardarPresupuesto, abrirId, onAbierta, onRegistrarDatos }: Props) {
  const [search, setSearch] = useState('');
  const [filterEstado, setFilterEstado] = useState<OTEstado | 'todas'>('todas');
  const [selected, setSelected] = useSeleccion(ordenes);

  // Llegada desde otra pestaña: se abre la orden pedida y se quitan los filtros para que también se vea en la lista.
  useEffect(() => {
    if (!abrirId) return;
    const ot = ordenes.find(o => o.id === abrirId);
    if (ot) { setSearch(''); setFilterEstado('todas'); setSelected(ot); }
    onAbierta?.();
  }, [abrirId, ordenes, setSelected, onAbierta]);
  const [isCreating, setIsCreating] = useState(false);
  const [createTipo, setCreateTipo] = useState<'presupuesto' | 'recibido'>('presupuesto');
  const [otForm, setOTForm] = useState<OTForm>(EMPTY_OT_FORM);
  const [formLineas, setFormLineas] = useState<LineaOT[]>([]);
  const [newLinea, setNewLinea] = useState<LineaForm>(EMPTY_LINEA);
  const [formError, setFormError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  // Documento de la orden abierto para imprimir o guardar en PDF: el presupuesto o el resumen de la reparación.
  const [presupuestoPDF, setPresupuestoPDF] = useState<{ ot: OrdenTrabajo; resumen: boolean; copia?: VersionPresupuesto } | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<OTForm>(EMPTY_OT_FORM);
  const [editingLineaId, setEditingLineaId] = useState<string | null>(null);
  const [editLineaForm, setEditLineaForm] = useState<LineaForm>(EMPTY_LINEA);
  const [editOTLineas, setEditOTLineas] = useState<LineaOT[]>([]);
  const [editOTEditingLineaId, setEditOTEditingLineaId] = useState<string | null>(null);
  const [editOTEditLineaForm, setEditOTEditLineaForm] = useState<LineaForm>(EMPTY_LINEA);
  const [editOTNewLinea, setEditOTNewLinea] = useState<LineaForm>(EMPTY_LINEA);
  /** Qué hacer con un presupuesto sin registrar cuando se completen sus datos (null = ventana cerrada). */
  const [registro, setRegistro] = useState<{ aprobar: boolean; recibir: boolean } | null>(null);
  const [recepcionModal, setRecepcionModal] = useState<{ km: number | ''; fechaEst: string; tecnico: string } | null>(null);

  // Una línea nueva es de mano de obra y sale con su precio por hora ya puesto (se puede cambiar en la línea).
  const precioHora = precioManoDeObra(servicios);
  const lineaNueva = (): LineaForm => ({ ...EMPTY_LINEA, precioUnitario: precioHora });

  const filtered = useMemo(() => {
    const term = search.toLowerCase();
    return ordenes
      .filter(ot => {
        if (filterEstado !== 'todas' && ot.estado !== filterEstado) return false;
        const veh = vehiculoDeOT(ot, vehiculos);
        const cli = clienteDeOT(ot, clientes);
        const cliNombre = ot.clienteId === FLOTA_CLIENTE_ID ? 'flota propia' : `${cli?.nombre ?? ''} ${cli?.apellidos ?? ''}`;
        return (
          ot.numero.toLowerCase().includes(term) ||
          veh?.matricula.toLowerCase().includes(term) ||
          `${veh?.marca} ${veh?.modelo}`.toLowerCase().includes(term) ||
          cliNombre.toLowerCase().includes(term)
        );
      })
      .sort((a, b) => b.fechaActualizacion.localeCompare(a.fechaActualizacion));
  }, [ordenes, vehiculos, clientes, search, filterEstado]);
  const paginacion = usePaginacion(filtered, 'ordenes', `${search}|${filterEstado}`);

  const openCreate = () => {
    setCreateTipo('presupuesto');
    setOTForm({ ...EMPTY_OT_FORM, fechaRecepcion: new Date().toISOString().split('T')[0] });
    setFormLineas([]);
    setNewLinea(lineaNueva());
    setFormError('');
    setIsCreating(true);
  };

  const handleAddLinea = () => {
    // Flota propia: no hay venta, solo coste. El precio de línea se iguala
    // al coste (ver comentario junto a otFormEsFlota).
    const esFlota = !!vehiculos.find(v => v.id === otForm.vehiculoId)?.esFlotaAlquiler;
    const precio = esFlota ? newLinea.costoUnitario : newLinea.precioUnitario;
    if (!newLinea.descripcion || newLinea.cantidad === '' || precio === '') return;
    const linea: LineaOT = {
      id: genId('lot'),
      tipo: newLinea.tipo,
      descripcion: newLinea.descripcion,
      cantidad: Number(newLinea.cantidad),
      precioUnitario: Number(precio),
      costoUnitario: newLinea.costoUnitario !== '' ? Number(newLinea.costoUnitario) : undefined,
      subtotal: Number(newLinea.cantidad) * Number(precio),
    };
    setFormLineas(prev => [...prev, linea]);
    if (!esFlota) guardarComoServicio(newLinea);
    setNewLinea(lineaNueva());
  };

  // Línea de mano de obra escrita a mano con «Guardar en Servicios del taller» marcado: se añade a la lista.
  const guardarComoServicio = (f: LineaForm) => {
    if (!f.guardarServicio || !onAddServicio || !puedeGuardarComoServicio(servicios, f)) return;
    onAddServicio({ id: genId('serv'), nombre: f.descripcion.trim().replace(/\s+/g, ' '), precio: Math.round(Number(f.precioUnitario) * 100) / 100, activo: true, orden: Math.max(0, ...servicios.map(s => s.orden)) + 1 });
  };

  const handleRemoveLinea = (id: string) => setFormLineas(prev => prev.filter(l => l.id !== id));

  const openEditLinea = (l: LineaOT) => {
    setEditingLineaId(l.id);
    setEditLineaForm({ tipo: l.tipo, descripcion: l.descripcion, cantidad: l.cantidad, precioUnitario: l.precioUnitario, costoUnitario: l.costoUnitario ?? '' });
  };

  const handleSaveEditLinea = (id: string) => {
    const esFlota = !!vehiculos.find(v => v.id === otForm.vehiculoId)?.esFlotaAlquiler;
    const precio = esFlota ? editLineaForm.costoUnitario : editLineaForm.precioUnitario;
    if (!editLineaForm.descripcion || editLineaForm.cantidad === '' || precio === '') return;
    setFormLineas(prev => prev.map(l => l.id !== id ? l : {
      ...l,
      tipo: editLineaForm.tipo,
      descripcion: editLineaForm.descripcion,
      cantidad: Number(editLineaForm.cantidad),
      precioUnitario: Number(precio),
      costoUnitario: editLineaForm.costoUnitario !== '' ? Number(editLineaForm.costoUnitario) : undefined,
      subtotal: Number(editLineaForm.cantidad) * Number(precio),
    }));
    setEditingLineaId(null);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const esPresupuesto = createTipo === 'presupuesto';
    const kmRequerido = !esPresupuesto && otForm.kilometrajeEntrada === '';
    const rapido = esPresupuesto && !!otForm.sinRegistrar;
    const contacto = rapido ? limpiarContacto(otForm.contacto ?? { nombre: '' }) : undefined;
    if (rapido ? !contacto?.nombre || !otForm.descripcionProblema : !otForm.vehiculoId || !otForm.clienteId || !otForm.descripcionProblema || kmRequerido) {
      setFormError(rapido ? 'Completa el nombre y la descripción del problema.' : esPresupuesto
        ? 'Completa vehículo, cliente y descripción del problema.'
        : 'Completa vehículo, cliente, kilometraje y descripción del problema.');
      return;
    }
    const { subtotal, totalIva, total } = calcTotals(formLineas, otForm.ivaPct);
    const nextNum = siguienteNumero(ordenes.map(o => o.numero), `OT-${new Date().getFullYear()}-`, 3);
    const ot: OrdenTrabajo = {
      id: genId('ot'),
      numero: nextNum,
      fechaActualizacion: new Date().toISOString(),
      historial: [evento(esPresupuesto ? 'Presupuesto creado' : 'Vehículo recibido en taller')],
      vehiculoId: rapido ? undefined : otForm.vehiculoId,
      clienteId: rapido ? undefined : otForm.clienteId,
      ...(contacto ? { contacto } : {}),
      estado: createTipo,
      fechaRecepcion: otForm.fechaRecepcion,
      fechaEstimadaEntrega: otForm.fechaEstimadaEntrega || undefined,
      kilometrajeEntrada: esPresupuesto ? 0 : Number(otForm.kilometrajeEntrada),
      descripcionProblema: otForm.descripcionProblema,
      diagnostico: otForm.diagnostico || undefined,
      tecnicoAsignado: otForm.tecnicoAsignado || undefined,
      notas: otForm.notas || undefined,
      ...(otForm.esCambioAceite ? { esCambioAceite: true } : {}),
      lineas: formLineas,
      subtotal,
      ivaPct: otForm.ivaPct,
      totalIva,
      total,
    };
    onAdd(ot);
    setIsCreating(false);
  };

  const handleEstadoChange = (ot: OrdenTrabajo, estado: OTEstado) => {
    // Un presupuesto sin registrar no avanza sin los datos del cliente y del coche (cancelarlo sí se puede).
    if (pendienteDeRegistrar(ot) && estado !== 'cancelado') {
      setRegistro({ aprobar: false, recibir: true });
      return;
    }
    if (ot.estado === 'presupuesto' && estado === 'recibido') {
      setRecepcionModal({ km: '', fechaEst: '', tecnico: ot.tecnicoAsignado ?? '' });
      return;
    }
    const EVENTO_LABEL: Record<OTEstado, string> = {
      presupuesto:   'Presupuesto generado',
      recibido:      'Vehículo recibido en taller',
      en_reparacion: 'Reparación iniciada',
      listo:         'Trabajo completado',
      entregado:     'Vehículo entregado al cliente',
      cancelado:     'OT cancelada',
    };
    const now = new Date().toISOString();
    const updated: OrdenTrabajo = {
      ...ot,
      estado,
      fechaActualizacion: now,
      historial: [...(ot.historial ?? []), evento(EVENTO_LABEL[estado])],
    };
    if (estado === 'presupuesto') updated.presupuestoEstado = 'pendiente';
    if (estado === 'entregado' && !ot.fechaEntrega) {
      updated.fechaEntrega = new Date().toISOString().split('T')[0];
    }
    onUpdate(updated);
    setSelected(updated);
  };

  const handleConfirmarRecepcion = (ot: OrdenTrabajo) => {
    if (!recepcionModal || recepcionModal.km === '') return;
    const updated: OrdenTrabajo = {
      ...ot,
      estado: 'recibido',
      presupuestoAprobado: true,
      fechaActualizacion: new Date().toISOString(),
      historial: [...(ot.historial ?? []), evento('Presupuesto aprobado — vehículo recibido en taller')],
      kilometrajeEntrada: Number(recepcionModal.km),
      fechaRecepcion: new Date().toISOString().split('T')[0],
      fechaEstimadaEntrega: recepcionModal.fechaEst || ot.fechaEstimadaEntrega,
      tecnicoAsignado: recepcionModal.tecnico || ot.tecnicoAsignado,
    };
    onUpdate(updated);
    setSelected(updated);
    setRecepcionModal(null);
    guardarPresupuesto(updated, 'aprobado');
  };

  // Congela lo que dice ahora el presupuesto de la orden. Sin líneas no hay nada que guardar.
  const guardarPresupuesto = (ot: OrdenTrabajo, motivo: PresupuestoGuardado['motivo'], nuevos?: { cliente?: ClienteNuevo; vehiculo?: VehiculoNuevo }) => {
    if (!onGuardarPresupuesto || ot.lineas.length === 0) return;
    // Lo recién registrado aún no está en las listas de este render.
    const contenido = contenidoPresupuesto(ot, nuevos?.cliente ?? clienteDeOT(ot, clientes), nuevos?.vehiculo ?? vehiculoDeOT(ot, vehiculos), getEmpresaConfig());
    onGuardarPresupuesto({ id: genId('pres'), otId: ot.id, motivo, contenido, total: ot.total, creadoEn: new Date().toISOString() });
  };

  // Presupuesto cambiado después de una copia: se manda o se aprueba el actual, que queda como la versión siguiente.
  const enviarCambio = (ot: OrdenTrabajo, url: string, por: 'WhatsApp' | 'correo') => {
    window.open(url, '_blank', 'noopener,noreferrer');
    handleEnviarPresupuesto(ot, por);
  };

  // «por» = cómo se mandó (WhatsApp o correo); sin él, solo se marca como enviado. Reenviar queda anotado como reenvío.
  const handleEnviarPresupuesto = (ot: OrdenTrabajo, por?: 'WhatsApp' | 'correo') => {
    const reenvio = ot.presupuestoEstado === 'enviado';
    const updated: OrdenTrabajo = {
      ...ot,
      presupuestoEstado: 'enviado',
      fechaActualizacion: new Date().toISOString(),
      historial: [...(ot.historial ?? []), evento(`Presupuesto ${reenvio ? 'reenviado' : 'enviado'} al cliente${por ? ` por ${por}` : ''}`)],
    };
    onUpdate(updated);
    setSelected(updated);
    guardarPresupuesto(updated, 'enviado');
  };

  // El coche ya está en el taller y el cliente da el visto bueno al presupuesto.
  const handleAprobarPresupuesto = (ot: OrdenTrabajo) => {
    if (pendienteDeRegistrar(ot)) { setRegistro({ aprobar: true, recibir: false }); return; }
    const updated: OrdenTrabajo = {
      ...ot,
      presupuestoAprobado: true,
      fechaActualizacion: new Date().toISOString(),
      historial: [...(ot.historial ?? []), evento('Presupuesto aprobado por el cliente')],
    };
    onUpdate(updated);
    setSelected(updated);
    guardarPresupuesto(updated, 'aprobado');
  };

  // Datos completos de un presupuesto sin registrar: se guardan las fichas, se enlaza la orden y se sigue con lo que se quería hacer.
  const handleRegistrado = async (ot: OrdenTrabajo, r: Exclude<Registro, { error: string }>): Promise<boolean> => {
    if (!onRegistrarDatos || !(await onRegistrarDatos({ vehiculo: r.vehiculo, cliente: r.cliente }))) return false;
    const aprobar = !!registro?.aprobar;
    const updated: OrdenTrabajo = {
      ...ot,
      vehiculoId: r.vehiculoId,
      clienteId: r.clienteId,
      ...(aprobar ? { presupuestoAprobado: true } : {}),
      fechaActualizacion: new Date().toISOString(),
      historial: [...(ot.historial ?? []), evento('Cliente y vehículo registrados'), ...(aprobar ? [evento('Presupuesto aprobado por el cliente')] : [])],
    };
    onUpdate(updated);
    setSelected(updated);
    if (aprobar) guardarPresupuesto(updated, 'aprobado', { cliente: r.cliente, vehiculo: r.vehiculo });
    if (registro?.recibir) setRecepcionModal({ km: '', fechaEst: '', tecnico: updated.tecnicoAsignado ?? '' });
    setRegistro(null);
    return true;
  };

  const handleNotificarListo = (ot: OrdenTrabajo) => {
    const updated: OrdenTrabajo = {
      ...ot,
      notificacionEnviada: true,
      fechaActualizacion: new Date().toISOString(),
      historial: [...(ot.historial ?? []), evento('Cliente notificado — vehículo listo para recoger')],
    };
    onUpdate(updated);
    setSelected(updated);
  };

  // Check list del cambio de aceite (también lo marca el mecánico desde su enlace): lo marcado queda en el historial de la orden.
  const handleFiltro = (ot: OrdenTrabajo, filtro: FiltroId, cambiado: boolean | null) => {
    if (!onFiltro) return;
    const nombre = FILTROS_ACEITE.find(f => f.id === filtro)?.nombre.toLowerCase() ?? filtro;
    onFiltro(ot.id, filtro, cambiado);
    const updated: OrdenTrabajo = {
      ...ot,
      fechaActualizacion: new Date().toISOString(),
      historial: [...(ot.historial ?? []), evento(cambiado === null ? `El taller quitó la marca del ${nombre}` : `El taller marcó el ${nombre}: ${cambiado ? 'cambiado' : 'no se cambió'}`)],
    };
    onUpdate(updated);
    setSelected(updated);
  };

  const handleCambioAceite = (ot: OrdenTrabajo, activo: boolean) => {
    const updated: OrdenTrabajo = {
      ...ot,
      esCambioAceite: activo,
      fechaActualizacion: new Date().toISOString(),
      historial: [...(ot.historial ?? []), evento(activo ? 'Marcada como cambio de aceite' : 'Se quitó la marca de cambio de aceite')],
    };
    onUpdate(updated);
    setSelected(updated);
  };

  const openEdit = (ot: OrdenTrabajo) => {
    setEditForm({
      vehiculoId: ot.vehiculoId ?? '',
      clienteId: ot.clienteId ?? '',
      sinRegistrar: pendienteDeRegistrar(ot),
      contacto: ot.contacto ?? undefined,
      fechaRecepcion: ot.fechaRecepcion,
      fechaEstimadaEntrega: ot.fechaEstimadaEntrega ?? '',
      kilometrajeEntrada: ot.kilometrajeEntrada,
      descripcionProblema: ot.descripcionProblema,
      diagnostico: ot.diagnostico ?? '',
      tecnicoAsignado: ot.tecnicoAsignado ?? '',
      notas: ot.notas ?? '',
      ivaPct: ot.ivaPct,
    });
    setEditOTLineas([...ot.lineas]);
    setEditOTEditingLineaId(null);
    setEditOTNewLinea(lineaNueva());
    setIsEditing(true);
  };

  const handleEditSave = (ot: OrdenTrabajo) => {
    const { subtotal, totalIva, total } = calcTotals(editOTLineas, editForm.ivaPct);
    const updated: OrdenTrabajo = {
      ...ot,
      fechaActualizacion: new Date().toISOString(),
      vehiculoId: editForm.vehiculoId || undefined,
      clienteId: editForm.clienteId || undefined,
      // Sin nombre no se guarda el contacto nuevo: la orden quedaría sin identificar.
      ...(editForm.sinRegistrar && editForm.contacto?.nombre.trim() ? { contacto: limpiarContacto(editForm.contacto) } : {}),
      fechaRecepcion: editForm.fechaRecepcion,
      fechaEstimadaEntrega: editForm.fechaEstimadaEntrega || undefined,
      kilometrajeEntrada: Number(editForm.kilometrajeEntrada),
      descripcionProblema: editForm.descripcionProblema,
      diagnostico: editForm.diagnostico || undefined,
      tecnicoAsignado: editForm.tecnicoAsignado || undefined,
      notas: editForm.notas || undefined,
      ivaPct: editForm.ivaPct,
      lineas: editOTLineas,
      subtotal, totalIva, total,
    };
    onUpdate(updated);
    setSelected(updated);
    setIsEditing(false);
  };

  const handleDeleteConfirmed = () => {
    if (confirmDelete) {
      onDelete(confirmDelete);
      if (selected?.id === confirmDelete) setSelected(null);
      setConfirmDelete(null);
    }
  };

  const vehLabel = (ot: OrdenTrabajo) => {
    const v = vehiculoDeOT(ot, vehiculos);
    return v ? [`${v.marca} ${v.modelo}`.trim(), v.matricula].filter(Boolean).join(' · ') : '—';
  };
  const cliLabel = (ot: OrdenTrabajo) => {
    if (ot.clienteId === FLOTA_CLIENTE_ID) return 'Flota propia';
    const c = clienteDeOT(ot, clientes);
    return c ? `${c.nombre} ${c.apellidos}`.trim() : '—';
  };

  const totalesSelected = selected ? calcTotals(selected.lineas, selected.ivaPct) : null;

  // Los vehículos de flota propia no se "venden": no hay cliente al que
  // facturar, así que las líneas de su OT solo piden el coste real (lo que
  // cuesta la pieza/mano de obra), sin precio de venta ficticio. El precio
  // de línea se iguala al coste para que el total de la OT refleje la
  // inversión real (lo usa Rentabilidad > flota de alquiler).
  const otFormEsFlota = !!vehiculos.find(v => v.id === otForm.vehiculoId)?.esFlotaAlquiler;
  const editFormEsFlota = !!vehiculos.find(v => v.id === editForm.vehiculoId)?.esFlotaAlquiler;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
            <ClipboardList size={20} className="text-blue-600" /> Órdenes de Trabajo
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">{ordenes.length} órdenes en total</p>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition shadow-sm"
        >
          <Plus size={15} /> Nueva OT
        </button>
      </div>

      {/* Tablero: cada coche que hay ahora en el taller, con su avance */}
      <TableroTaller ordenes={ordenes} vehiculos={vehiculos} tareasHechas={tareasHechas} onSeleccionar={setSelected} />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative sm:flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por número, matrícula o cliente..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(['todas', ...ESTADO_FLOW, 'cancelado'] as (OTEstado | 'todas')[]).map(e => (
            <button
              key={e}
              onClick={() => setFilterEstado(e)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${filterEstado === e ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
            >
              {e === 'todas' ? 'Todas' : ESTADO_META[e as OTEstado].label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-sm">
            <ClipboardList size={36} className="mx-auto mb-3 opacity-20" />
            No hay órdenes de trabajo
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 text-slate-500 text-xs uppercase tracking-wider">
                  <th className="px-4 py-3 text-left font-semibold">Nº OT</th>
                  <th className="px-4 py-3 text-left font-semibold">Vehículo</th>
                  <th className="px-4 py-3 text-left font-semibold">Cliente</th>
                  <th className="px-4 py-3 text-left font-semibold">Recepción</th>
                  <th className="px-4 py-3 text-left font-semibold">Estado</th>
                  <th className="px-4 py-3 text-right font-semibold">Total</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {paginacion.items.map(ot => {
                  const veh = vehiculoDeOT(ot, vehiculos);
                  const cli = clienteDeOT(ot, clientes);
                  return (
                    <tr
                      key={ot.id}
                      onClick={() => setSelected(ot)}
                      className={`cursor-pointer hover:bg-blue-50/40 transition ${selected?.id === ot.id ? 'bg-blue-50/60' : ''}`}
                    >
                      <td className="px-4 py-3 font-mono text-xs font-bold text-blue-700">{ot.numero}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800">{(veh && `${veh.marca} ${veh.modelo}`.trim()) || '—'}</div>
                        <div className="text-[11px] text-slate-400">{veh?.matricula}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{ot.clienteId === FLOTA_CLIENTE_ID ? 'Flota propia' : cli ? `${cli.nombre} ${cli.apellidos}` : '—'}
                        {pendienteDeRegistrar(ot) && <span className="ml-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700 whitespace-nowrap">Sin registrar</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-500 text-xs">{ot.fechaRecepcion}</td>
                      <td className="px-4 py-3"><BadgeEstado estado={ot.estado} presupuestoEstado={ot.presupuestoEstado} presupuestoAprobado={ot.presupuestoAprobado} notificacionEnviada={ot.notificacionEnviada} /></td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800">
                        {ot.total > 0 ? `${fmt2(ot.total)} €` : <span className="text-slate-300 font-normal text-xs">Por definir</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <ChevronRight size={14} className="text-slate-300 inline" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-4 pb-3"><Pagination {...paginacion.props} /></div>
      </div>

      {/* Detail Panel */}
      <AnimatePresence>
        {selected && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/30 z-30"
              onClick={() => setSelected(null)}
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              className="fixed inset-y-0 right-0 w-full max-w-2xl bg-white shadow-2xl z-40 flex flex-col overflow-hidden"
            >
              {/* Panel header */}
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-blue-700 font-bold text-base">{selected.numero}</span>
                    <BadgeEstado estado={selected.estado} presupuestoEstado={selected.presupuestoEstado} presupuestoAprobado={selected.presupuestoAprobado} notificacionEnviada={selected.notificacionEnviada} />
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {selected.estado === 'presupuesto' ? 'Solicitud del' : 'Recibido el'} {selected.fechaRecepcion}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => openEdit(selected)}
                    className="p-2 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 transition"
                    title="Editar OT"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    onClick={() => setConfirmDelete(selected.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 transition"
                  >
                    <Trash2 size={15} />
                  </button>
                  <button onClick={() => setSelected(null)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100 transition">
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
                {/* Vehicle + Client */}
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-slate-50 rounded-xl p-3 flex items-start gap-2">
                    <Car size={14} className="text-blue-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-[10px] uppercase font-bold text-slate-400 mb-0.5">Vehículo</p>
                      <p className="text-sm font-semibold text-slate-800">{vehLabel(selected)}</p>
                      {selected.estado !== 'presupuesto' && (
                        <p className="text-xs text-slate-400">{selected.kilometrajeEntrada.toLocaleString()} km entrada
                          {selected.kilometrajeSalida && ` · ${selected.kilometrajeSalida.toLocaleString()} km salida`}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 flex items-start gap-2">
                    <User size={14} className="text-blue-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-[10px] uppercase font-bold text-slate-400 mb-0.5">Cliente</p>
                      <p className="text-sm font-semibold text-slate-800">{cliLabel(selected)}</p>
                      {pendienteDeRegistrar(selected) && (
                        <p data-testid="sin-registrar" className="text-xs text-violet-600 font-semibold">Sin registrar{selected.contacto?.telefono ? ` · ${selected.contacto.telefono}` : ''}</p>
                      )}
                      {selected.tecnicoAsignado && <p className="text-xs text-slate-400">Técnico: {selected.tecnicoAsignado}</p>}
                    </div>
                  </div>
                </div>

                {/* Dates */}
                <div className="flex gap-4 text-xs text-slate-500">
                  <span className="flex items-center gap-1"><Calendar size={11} /> {selected.estado === 'presupuesto' ? 'Solicitud:' : 'Recepción:'} <strong>{selected.fechaRecepcion}</strong></span>
                  {selected.fechaEstimadaEntrega && <span className="flex items-center gap-1"><Calendar size={11} /> Est. entrega: <strong>{selected.fechaEstimadaEntrega}</strong></span>}
                  {selected.fechaEntrega && <span className="flex items-center gap-1 text-green-600"><Check size={11} /> Entregado: <strong>{selected.fechaEntrega}</strong></span>}
                </div>

                {/* Problem + Diagnosis */}
                <div className="space-y-3">
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase mb-1">Problema descrito por el cliente</p>
                    <p className="text-sm text-slate-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">{selected.descripcionProblema}</p>
                  </div>
                  {selected.diagnostico && (
                    <div>
                      <p className="text-xs font-bold text-slate-500 uppercase mb-1">Diagnóstico del taller</p>
                      <p className="text-sm text-slate-700 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">{selected.diagnostico}</p>
                    </div>
                  )}
                </div>

                {/* Avance del mecánico y aviso por WhatsApp (solo mientras el coche está en el taller) */}
                {(['recibido', 'en_reparacion', 'listo'] as OTEstado[]).includes(selected.estado) && (() => {
                  const tarea = selected.lineas.filter(l => l.tipo === 'mano_de_obra');
                  const hechas = new Set(tareasHechas[selected.id] ?? []);
                  const duraciones = duracionesTareas[selected.id] ?? {};
                  const tiempo = tiempoRegistrado(tarea.filter(l => hechas.has(l.id)).map(l => duraciones[l.id]));
                  const tec = selected.tecnicoAsignado ? tecnicos.find(t => t.nombre === selected.tecnicoAsignado) : undefined;
                  const veh = vehiculos.find(v => v.id === selected.vehiculoId);
                  return (
                    <div className="rounded-xl border border-orange-100 bg-orange-50/50 p-3 space-y-2" data-testid="avance-mecanico">
                      <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">Avance en el taller</p>
                      {tarea.length === 0 ? (
                        <p className="text-xs text-slate-400">Sin tareas detalladas: añade líneas de mano de obra y el mecánico podrá marcarlas desde su enlace.</p>
                      ) : (
                        <ul className="space-y-1">
                          {tarea.map(l => (
                            <li key={l.id} className="flex items-center gap-2 text-xs">
                              <span className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${hechas.has(l.id) ? 'bg-emerald-500 border-emerald-500 text-white' : 'border-slate-300 bg-white'}`}>
                                {hechas.has(l.id) && <Check size={11} />}
                              </span>
                              <span className={hechas.has(l.id) ? 'text-slate-400 line-through' : 'text-slate-700'}>{l.descripcion}</span>
                              {hechas.has(l.id) && (
                                <span data-testid="tiempo-tarea" className="ml-auto shrink-0 text-[11px] font-semibold text-slate-500">
                                  {duraciones[l.id] ? <>Real <strong className="text-slate-700">{formatoDuracion(duraciones[l.id])}</strong></> : 'Sin tiempo indicado'}
                                  {' · '}Cobrado <strong className="text-slate-700">{formatoHorasCobradas(l.cantidad)}</strong>
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {tiempo.conDato > 0 && (
                        <p data-testid="resumen-tiempo" className="border-t border-orange-100 pt-2 text-xs text-slate-600">
                          Tiempo real registrado: <strong className="text-slate-800">{formatoDuracion(tiempo.minutos)}</strong>
                          {' · '}Horas cobradas: <strong className="text-slate-800">{formatoHorasCobradas(horasCobradas(selected.lineas))}</strong>
                          {tiempo.conDato < hechas.size && <span className="block text-[11px] text-slate-400">Solo suma las tareas con tiempo indicado ({tiempo.conDato} de {hechas.size} hechas).</span>}
                        </p>
                      )}
                      {selected.tecnicoAsignado ? (
                        <div className="flex items-center gap-2 flex-wrap pt-1">
                          <a
                            href={enlaceWhatsApp(tec?.telefono, mensajeAvisoMecanico({
                              nombre: selected.tecnicoAsignado,
                              vehiculo: veh ? `${veh.marca} ${veh.modelo}` : 'vehículo',
                              matricula: veh?.matricula ?? '',
                              problema: selected.descripcionProblema,
                            }))}
                            target="_blank" rel="noreferrer"
                            className="px-3 py-1.5 bg-green-600 hover:bg-green-500 text-white text-xs font-bold rounded-lg transition inline-flex items-center gap-1"
                          >
                            <MessageCircle size={13} /> Avisar a {selected.tecnicoAsignado} por WhatsApp
                          </a>
                          {!tec?.enlaceCreadoEn && <span className="text-[11px] text-amber-700 font-semibold">Este mecánico aún no tiene enlace (Empresa → Taller y técnicos).</span>}
                          {tec && !tec.telefono && <span className="text-[11px] text-slate-400">Sin teléfono guardado: WhatsApp te dejará elegir el contacto.</span>}
                        </div>
                      ) : (
                        <p className="text-[11px] font-semibold text-amber-700">Sin mecánico asignado: edita la orden para asignarle uno.</p>
                      )}
                    </div>
                  );
                })()}

                {/* Cambio de aceite: interruptor y check list de filtros */}
                {selected.estado !== 'cancelado' && (
                  <div data-testid="bloque-cambio-aceite" className="rounded-xl border border-amber-100 bg-amber-50/40 p-3 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                      <input type="checkbox" data-testid="es-cambio-aceite" checked={!!selected.esCambioAceite} onChange={e => handleCambioAceite(selected, e.target.checked)} className="w-4 h-4 cursor-pointer" />
                      <Droplets size={13} className="text-amber-500" /> Es un cambio de aceite
                    </label>
                    {selected.esCambioAceite && (
                      <>
                        <ChecklistFiltros estado={filtrosOT[selected.id] ?? {}} onCambiar={(f, v) => handleFiltro(selected, f, v)} />
                        <p className="text-[11px] text-slate-400">
                          Lo marca el mecánico desde su enlace o tú aquí, y aparece en el historial del vehículo. El mecánico anota el próximo cambio al terminar y la ficha del vehículo se rellena sola (último cambio, km y próximo). Si no lo hace él, al entregar el coche se anotan la fecha y los km, y el próximo cambio lo indicas tú en la ficha.
                        </p>
                      </>
                    )}
                  </div>
                )}

                {/* Lines */}
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase mb-2">Líneas de trabajo</p>
                  {selected.lineas.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">Sin líneas añadidas aún.</p>
                  ) : (
                    <div className="border border-slate-100 rounded-xl overflow-hidden">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-400 uppercase text-[10px]">
                          <tr>
                            <th className="px-3 py-2 text-left">Descripción</th>
                            <th className="px-3 py-2 text-center">Tipo</th>
                            <th className="px-3 py-2 text-right">Cant.</th>
                            <th className="px-3 py-2 text-right">Precio</th>
                            <th className="px-3 py-2 text-right">Subtotal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {selected.lineas.map(l => (
                            <tr key={l.id} className="hover:bg-slate-50">
                              <td className="px-3 py-2 text-slate-800">{l.descripcion}</td>
                              <td className="px-3 py-2 text-center">
                                <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${l.tipo === 'mano_de_obra' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>
                                  {TIPO_META[l.tipo].label}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600">{l.cantidad}</td>
                              <td className="px-3 py-2 text-right font-mono">{fmt2(l.precioUnitario)} €</td>
                              <td className="px-3 py-2 text-right font-mono font-semibold">{fmt2(l.subtotal)} €</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Totals */}
                {totalesSelected && selected.lineas.length > 0 && (
                  <div className="bg-slate-50 rounded-xl p-4 space-y-1.5 text-sm">
                    <div className="flex justify-between text-slate-500">
                      <span>Subtotal</span>
                      <span className="font-mono">{fmt2(totalesSelected.subtotal)} €</span>
                    </div>
                    <div className="flex justify-between text-slate-500">
                      <span>IVA ({selected.ivaPct}%)</span>
                      <span className="font-mono">{fmt2(totalesSelected.totalIva)} €</span>
                    </div>
                    <div className="flex justify-between font-bold text-slate-800 border-t border-slate-200 pt-2 mt-1">
                      <span>Total</span>
                      <span className="font-mono text-base">{fmt2(totalesSelected.total)} €</span>
                    </div>
                  </div>
                )}

                {selected.notas && (
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase mb-1">Notas</p>
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">{selected.notas}</p>
                  </div>
                )}

                {/* Bloque: Presupuesto — antes de recibir el coche o con el coche ya en el taller */}
                {admitePresupuesto(selected) && (() => {
                  const empresa = getEmpresaConfig();
                  const cli = clienteDeOT(selected, clientes);
                  const veh = vehiculoDeOT(selected, vehiculos);
                  const situacion = situacionPresupuesto(selected);
                  const enTaller = selected.estado !== 'presupuesto';
                  const sinLineas = selected.lineas.length === 0;
                  const mensaje = mensajePresupuesto({ cliente: cli, vehiculo: veh, ot: selected, empresa: { nombre: empresa.nombre, telefono: empresa.telefono } });
                  const waHref = cli?.telefono ? enlaceWhatsApp(cli.telefono, mensaje) : null;
                  const mailHref = cli?.correo ? `mailto:${cli.correo}?subject=${encodeURIComponent(`Presupuesto ${selected.numero} - ${empresa.nombre}`)}&body=${encodeURIComponent(mensaje)}` : null;
                  const colores = situacion === 'aprobado' ? 'bg-teal-50 border-teal-200' : situacion === 'enviado' ? 'bg-green-50 border-green-200' : 'bg-violet-50 border-violet-200';
                  const etiqueta = situacion === 'aprobado' ? 'Aprobado por el cliente' : situacion === 'enviado' ? (enTaller ? 'Enviado: esperando respuesta' : 'Enviado') : 'Pendiente de envío';
                  const colorEtiqueta = situacion === 'aprobado' ? 'bg-teal-100 text-teal-700' : situacion === 'enviado' ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700';
                  return (
                    <div data-testid="bloque-presupuesto" className={`rounded-xl border p-4 space-y-3 ${colores}`}>
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold uppercase text-slate-500">Presupuesto</p>
                        <span data-testid="situacion-presupuesto" className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${colorEtiqueta}`}>{etiqueta}</span>
                      </div>
                      {situacion !== 'aprobado' && (
                        <p className="text-xs text-slate-500">
                          {enTaller
                            ? 'El coche ya está en el taller: envía al cliente el presupuesto con lo que habéis encontrado en la revisión. Cuando lo apruebe, márcalo aquí; el coche sigue en su lista del mecánico.'
                            : 'Genera el PDF del presupuesto y envíaselo al cliente para que apruebe.'}
                        </p>
                      )}
                      {sinLineas && situacion !== 'aprobado' && (
                        <p data-testid="presupuesto-sin-lineas" className="text-[11px] font-semibold text-amber-700">Añade primero las líneas del presupuesto (editar la orden): ahora no tiene ninguna.</p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => setPresupuestoPDF({ ot: selected, resumen: false })}
                          className="flex-1 min-w-[160px] flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
                        >
                          <FileText size={13} /> Ver / Descargar PDF
                        </button>
                        {situacion !== 'aprobado' && (
                          <>
                            <button type="button" data-testid="presupuesto-whatsapp" disabled={!waHref || sinLineas}
                              onClick={() => { if (waHref) { window.open(waHref, '_blank', 'noopener,noreferrer'); handleEnviarPresupuesto(selected, 'WhatsApp'); } }}
                              className="flex items-center gap-1 px-3 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-white text-xs font-semibold transition disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed">
                              <MessageCircle size={13} /> {waHref ? (situacion === 'enviado' ? 'Reenviar WhatsApp' : 'WhatsApp') : 'Sin teléfono'}
                            </button>
                            <button type="button" data-testid="presupuesto-correo" disabled={!mailHref || sinLineas}
                              onClick={() => { if (mailHref) { window.open(mailHref, '_blank', 'noopener,noreferrer'); handleEnviarPresupuesto(selected, 'correo'); } }}
                              className="flex items-center gap-1 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition disabled:bg-slate-200 disabled:text-slate-400 disabled:cursor-not-allowed">
                              <Mail size={13} /> {mailHref ? (situacion === 'enviado' ? 'Reenviar correo' : 'Correo') : 'Sin correo'}
                            </button>
                          </>
                        )}
                        {situacion === 'sin_enviar' && (
                          <button
                            data-testid="presupuesto-marcar-enviado"
                            onClick={() => handleEnviarPresupuesto(selected)}
                            className="flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50 transition"
                          >
                            <Check size={13} /> Marcar enviado
                          </button>
                        )}
                        {(enTaller || pendienteDeRegistrar(selected)) && situacion !== 'aprobado' && (
                          <button
                            data-testid="presupuesto-aprobado"
                            onClick={() => handleAprobarPresupuesto(selected)}
                            className="flex items-center gap-1 px-3 py-2 rounded-lg border border-teal-300 bg-white text-teal-700 text-xs font-semibold hover:bg-teal-50 transition"
                          >
                            <Check size={13} /> El cliente lo aprobó
                          </button>
                        )}
                      </div>
                      {waHref && !sinLineas && situacion !== 'aprobado' && (
                        <p className="text-[11px] text-slate-400">WhatsApp y correo se abren con el presupuesto escrito en el mensaje. Si quieres mandar también el PDF, descárgalo y adjúntalo.</p>
                      )}
                    </div>
                  );
                })()}

                {/* El presupuesto se puede descargar siempre, también cuando ya no se envía (listo, entregado, cancelado o flota propia) */}
                {!admitePresupuesto(selected) && (
                  <div data-testid="documentos-orden" className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      data-testid="descargar-presupuesto"
                      onClick={() => setPresupuestoPDF({ ot: selected, resumen: false })}
                      className="flex-1 min-w-[160px] flex items-center justify-center gap-2 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
                    >
                      <FileText size={13} /> Presupuesto (PDF)
                    </button>
                    {(selected.estado === 'listo' || selected.estado === 'entregado') && (
                      <button
                        type="button"
                        data-testid="descargar-resumen"
                        onClick={() => setPresupuestoPDF({ ot: selected, resumen: true })}
                        className="flex-1 min-w-[160px] flex items-center justify-center gap-2 py-2 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50 transition"
                      >
                        <FileText size={13} /> Resumen de reparación (PDF)
                      </button>
                    )}
                  </div>
                )}

                {/* Seguimiento: el primer presupuesto y los posteriores, tal como se enviaron o aprobaron */}
                {onGuardarPresupuesto && (() => {
                  const versiones = versionesPresupuesto(presupuestosGuardados, selected.id);
                  const hayQueGuardar = selected.lineas.length > 0 && (!!selected.presupuestoAprobado || selected.estado === 'listo' || selected.estado === 'entregado');
                  if (versiones.length === 0 && !hayQueGuardar) return null;
                  const empresa = getEmpresaConfig();
                  const cli = clienteDeOT(selected, clientes);
                  const puedeEnviar = selected.clienteId !== FLOTA_CLIENTE_ID && selected.estado !== 'cancelado' && selected.lineas.length > 0;
                  const mensaje = mensajePresupuesto({ cliente: cli, vehiculo: vehiculoDeOT(selected, vehiculos), ot: selected, empresa: { nombre: empresa.nombre, telefono: empresa.telefono } });
                  return (
                    <SeguimientoPresupuesto
                      ot={selected}
                      versiones={versiones}
                      onVer={copia => setPresupuestoPDF({ ot: selected, resumen: false, copia })}
                      onGuardarCopia={() => guardarPresupuesto(selected, 'copia')}
                      onAprobar={puedeEnviar ? () => handleAprobarPresupuesto(selected) : undefined}
                      onWhatsApp={puedeEnviar && cli?.telefono ? () => enviarCambio(selected, enlaceWhatsApp(cli.telefono, mensaje), 'WhatsApp') : undefined}
                      onCorreo={puedeEnviar && cli?.correo ? () => enviarCambio(selected, `mailto:${cli.correo}?subject=${encodeURIComponent(`Presupuesto ${selected.numero} - ${empresa.nombre}`)}&body=${encodeURIComponent(mensaje)}`, 'correo') : undefined}
                    />
                  );
                })()}

                {/* Bloque: Notificar al cliente cuando está listo */}
                {selected.estado === 'listo' && selected.clienteId !== FLOTA_CLIENTE_ID && (() => {
                  const empresa = getEmpresaConfig();
                  const cli = clientes.find(c => c.id === selected.clienteId);
                  const veh = vehiculos.find(v => v.id === selected.vehiculoId);
                  const notificado = selected.notificacionEnviada;
                  const nombreCliente = cli ? `${cli.nombre} ${cli.apellidos}` : 'cliente';
                  const descVeh = veh ? `${veh.marca} ${veh.modelo}${veh.matricula ? ` (${veh.matricula})` : ''}` : 'su vehículo';
                  const mensaje = `Hola ${nombreCliente}, le informamos que su vehículo ${descVeh} ya está listo para recoger en ${empresa.nombre}. Puede pasar cuando lo desee en nuestro horario de atención. ¡Gracias por confiar en nosotros!`;
                  const waHref = cli?.telefono
                    ? `https://wa.me/${cli.telefono.replace(/\D/g, '')}?text=${encodeURIComponent(mensaje)}`
                    : null;
                  const mailHref = cli?.correo
                    ? `mailto:${cli.correo}?subject=${encodeURIComponent(`Su vehículo está listo - ${empresa.nombre}`)}&body=${encodeURIComponent(mensaje)}`
                    : null;
                  return (
                    <div className={`rounded-xl border p-4 space-y-3 ${notificado ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'}`}>
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold uppercase text-slate-500 flex items-center gap-1"><Bell size={11} /> Notificación al cliente</p>
                        {notificado && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700">Notificado</span>}
                      </div>
                      {!notificado && (
                        <p className="text-xs text-slate-500">Avisa al cliente de que su vehículo está listo para recoger.</p>
                      )}
                      <div className="flex gap-2 flex-wrap">
                        {waHref ? (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-500 hover:bg-green-600 text-white text-xs font-semibold transition"
                          >
                            <MessageCircle size={13} /> WhatsApp
                          </a>
                        ) : (
                          <span className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed">
                            <MessageCircle size={13} /> WhatsApp
                          </span>
                        )}
                        {mailHref ? (
                          <a
                            href={mailHref}
                            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition"
                          >
                            <Mail size={13} /> Email
                          </a>
                        ) : (
                          <span className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 text-slate-400 text-xs font-semibold cursor-not-allowed">
                            <Mail size={13} /> Email
                          </span>
                        )}
                        {!notificado && (
                          <button
                            onClick={() => handleNotificarListo(selected)}
                            className="flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs font-semibold hover:bg-slate-50 transition"
                          >
                            <Check size={13} /> Marcar notificado
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Historial de eventos */}
                {selected.historial && selected.historial.length > 0 && (() => {
                  const fmt = (iso: string) => {
                    const d = new Date(iso);
                    return {
                      fecha: d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' }),
                      hora: d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }),
                    };
                  };
                  const diffLabel = (a: string, b: string) => {
                    const ms = new Date(b).getTime() - new Date(a).getTime();
                    const min = Math.floor(ms / 60000);
                    if (min < 60) return `${min}m`;
                    const h = Math.floor(min / 60);
                    const m = min % 60;
                    if (h < 24) return m > 0 ? `${h}h ${m}m` : `${h}h`;
                    const dias = Math.floor(h / 24);
                    const hh = h % 24;
                    return hh > 0 ? `${dias}d ${hh}h` : `${dias}d`;
                  };
                  return (
                    <div>
                      <p className="text-xs font-bold text-slate-500 uppercase mb-3">Historial</p>
                      <div className="relative">
                        <div className="absolute left-[7px] top-2 bottom-2 w-px bg-slate-200" />
                        <div className="space-y-4">
                          {selected.historial.map((ev, i) => {
                            const { fecha, hora } = fmt(ev.fecha);
                            const siguiente = selected.historial[i + 1];
                            return (
                              <div key={i} className="relative pl-6">
                                <div className="absolute left-0 top-1.5 w-3.5 h-3.5 rounded-full border-2 border-blue-500 bg-white" />
                                <p className="text-xs font-semibold text-slate-800">{ev.descripcion}</p>
                                <p className="text-[11px] text-slate-400 mt-0.5">{fecha} · {hora}</p>
                                {siguiente && (
                                  <p className="text-[10px] text-blue-400 mt-1 font-medium">
                                    ↓ {diffLabel(ev.fecha, siguiente.fecha)} después
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Estado flow */}
                {selected.estado !== 'cancelado' && selected.estado !== 'entregado' && (
                  <div>
                    <p className="text-xs font-bold text-slate-500 uppercase mb-2">Avanzar estado</p>
                    <div className="flex flex-wrap gap-2">
                      {ESTADO_FLOW.filter(e => {
                        const currentIdx = ESTADO_FLOW.indexOf(selected.estado);
                        const targetIdx = ESTADO_FLOW.indexOf(e);
                        if (targetIdx <= currentIdx) return false;
                        return !pendienteDeRegistrar(selected) || e === 'recibido';
                      }).map(e => (
                        <button
                          key={e}
                          onClick={() => handleEstadoChange(selected, e)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${ESTADO_META[e].bg} ${ESTADO_META[e].color} border-current/20 hover:opacity-80`}
                        >
                          {selected.estado === 'presupuesto' && e === 'recibido' ? '🔑 Recibir vehículo' : `→ ${ESTADO_META[e].label}`}
                        </button>
                      ))}
                      <button
                        onClick={() => handleEstadoChange(selected, 'cancelado')}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold transition border bg-rose-50 text-rose-600 border-rose-200 hover:bg-rose-100"
                      >
                        Cancelar OT
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Edit Panel */}
      <AnimatePresence>
        {isEditing && selected && (
          <ModalShell
            titulo={<>Editar {selected.numero}</>}
            icono={<Pencil size={18} className="text-blue-600" />}
            onClose={() => setIsEditing(false)}
            ancho="max-w-2xl"
          >
              <div className="px-6 py-5 space-y-5">
                {editForm.sinRegistrar ? (
                  <ContactoRapidoFields value={editForm.contacto ?? { nombre: '' }} onChange={contacto => setEditForm(f => ({ ...f, contacto }))} />
                ) : (<>
                {/* Vehículo */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Vehículo *</label>
                  {selected.estado !== 'presupuesto' ? (
                    // Una vez que el coche ha entrado al taller (o ya salió) la orden queda ligada a él.
                    <>
                      <div className="mt-1 px-3 py-2 border border-slate-200 bg-slate-50 rounded-lg text-sm text-slate-700 font-medium">
                        {(() => {
                          const v = vehiculos.find(x => x.id === editForm.vehiculoId);
                          return v ? `${v.marca} ${v.modelo} · ${v.matricula}${v.esFlotaAlquiler ? ' (Flota propia)' : ''}` : 'Vehículo no disponible';
                        })()}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">El vehículo ya entró al taller y no se puede cambiar. Si te equivocaste, cancela esta orden y crea otra.</p>
                    </>
                  ) : (
                  <SearchableSelect
                    options={opcionesVehiculoOrden(vehiculos, clientes)}
                    value={editForm.vehiculoId}
                    onChange={vehId => {
                      if (!vehId) return; // la orden siempre lleva vehículo: la X de «quitar» no se usa aquí
                      const veh = vehiculos.find(v => v.id === vehId);
                      const dueno = clientes.find(c => c.vehiculosAsociados?.includes(vehId));
                      setEditForm(f => ({ ...f, vehiculoId: vehId, clienteId: veh?.esFlotaAlquiler ? FLOTA_CLIENTE_ID : (dueno?.id ?? '') }));
                    }}
                    placeholder="Buscar vehículo por matrícula, marca o dueño…"
                    emptyMessage="Ningún vehículo coincide"
                    limpiable={false}
                  />
                  )}
                </div>

                {/* Cliente */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Cliente *</label>
                  {(() => {
                    const veh = vehiculos.find(v => v.id === editForm.vehiculoId);
                    const dueno = clientes.find(c => c.vehiculosAsociados?.includes(editForm.vehiculoId));
                    if (veh?.esFlotaAlquiler) return (
                      <div className="mt-1 px-3 py-2 border border-violet-200 bg-violet-50 rounded-lg text-sm text-violet-800 font-medium flex items-center justify-between">
                        <span>Flota propia — {getEmpresaConfig().nombre}</span>
                        <span className="text-[10px] text-violet-400">Vehículo de la empresa</span>
                      </div>
                    );
                    if (dueno) return (
                      <div className="mt-1 px-3 py-2 border border-blue-200 bg-blue-50 rounded-lg text-sm text-blue-800 font-medium flex items-center justify-between">
                        <span>{dueno.nombre} {dueno.apellidos}</span>
                        <span className="text-[10px] text-blue-400">Asignado al vehículo</span>
                      </div>
                    );
                    return (
                      <SearchableSelect
                        options={opcionesClienteOrden(clientes)}
                        value={editForm.clienteId}
                        onChange={clienteId => setEditForm(f => ({ ...f, clienteId }))}
                        placeholder="Buscar cliente por nombre, documento o teléfono…"
                        emptyMessage="Ningún cliente coincide"
                      />
                    );
                  })()}
                </div>
                </>)}

                {/* Fecha */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">
                    {selected.estado === 'presupuesto' ? 'Fecha solicitud *' : 'Fecha recepción *'}
                  </label>
                  <input type="date" value={editForm.fechaRecepcion}
                    onChange={e => setEditForm(f => ({ ...f, fechaRecepcion: e.target.value }))}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" />
                </div>

                {/* Campos solo disponibles una vez el vehículo está en el taller */}
                {selected.estado !== 'presupuesto' && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Entrega estimada</label>
                        <input type="date" value={editForm.fechaEstimadaEntrega}
                          onChange={e => setEditForm(f => ({ ...f, fechaEstimadaEntrega: e.target.value }))}
                          className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 uppercase mb-1 flex items-center gap-1"><Gauge size={10} /> Km entrada *</label>
                        <input type="number" min="0" value={editForm.kilometrajeEntrada}
                          onChange={e => setEditForm(f => ({ ...f, kilometrajeEntrada: e.target.value === '' ? '' : Number(e.target.value) }))}
                          className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Técnico asignado</label>
                      <select value={editForm.tecnicoAsignado}
                        onChange={e => setEditForm(f => ({ ...f, tecnicoAsignado: e.target.value }))}
                        className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white">
                        <option value="">— Sin asignar —</option>
                        {tecnicos.filter(t => t.activo).map(t => <option key={t.id} value={t.nombre}>{t.nombre}{t.especialidad ? ` · ${t.especialidad}` : ''}</option>)}
                      </select>
                    </div>
                  </>
                )}

                {/* Problema */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Problema descrito por el cliente *</label>
                  <textarea rows={2} value={editForm.descripcionProblema}
                    onChange={e => setEditForm(f => ({ ...f, descripcionProblema: e.target.value }))}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none" />
                </div>

                {/* Diagnóstico */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Diagnóstico técnico</label>
                  <textarea rows={2} value={editForm.diagnostico}
                    onChange={e => setEditForm(f => ({ ...f, diagnostico: e.target.value }))}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none" />
                </div>

                {/* Líneas de trabajo */}
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase mb-2">Líneas de trabajo</p>
                  {editOTLineas.length > 0 && (
                    <div className="border border-slate-100 rounded-xl overflow-hidden mb-3">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-400 text-[10px] uppercase">
                          <tr>
                            <th className="px-3 py-2 text-left">Descripción</th>
                            <th className="px-3 py-2 text-right">Cant.</th>
                            <th className="px-3 py-2 text-right">Precio</th>
                            <th className="px-3 py-2 text-right">Sub.</th>
                            <th className="px-3 py-2" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {editOTLineas.map(l => editOTEditingLineaId === l.id ? (
                            <tr key={l.id} className="bg-blue-50/40">
                              <td colSpan={5} className="px-3 py-2">
                                <div className="space-y-2">
                                  <div className="grid grid-cols-2 gap-2">
                                    <select value={editOTEditLineaForm.tipo} onChange={e => setEditOTEditLineaForm(f => ({ ...f, tipo: e.target.value as LineaOTTipo }))}
                                      className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs focus:outline-none bg-white">
                                      {(Object.keys(TIPO_META) as LineaOTTipo[]).map(t => <option key={t} value={t}>{TIPO_META[t].label}</option>)}
                                    </select>
                                    <input type="text" value={editOTEditLineaForm.descripcion}
                                      onChange={e => setEditOTEditLineaForm(f => ({ ...f, descripcion: e.target.value }))}
                                      className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs focus:outline-none" placeholder="Descripción *" />
                                  </div>
                                  <div className={editFormEsFlota ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-3 gap-2'}>
                                    <input type="number" min="1" step="1" value={editOTEditLineaForm.cantidad}
                                      onChange={e => setEditOTEditLineaForm(f => ({ ...f, cantidad: e.target.value === '' ? '' : Math.max(1, Math.round(Number(e.target.value))) }))}
                                      className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs font-mono focus:outline-none"
                                      placeholder={editOTEditLineaForm.tipo === 'mano_de_obra' ? 'Horas *' : 'Cantidad *'} />
                                    {!editFormEsFlota && (
                                      <InputPrecio value={editOTEditLineaForm.precioUnitario}
                                        onChange={e => setEditOTEditLineaForm(f => ({ ...f, precioUnitario: e.target.value === '' ? '' : Number(e.target.value) }))}
                                        className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs font-mono focus:outline-none" placeholder="Precio venta € *" />
                                    )}
                                    <InputPrecio value={editOTEditLineaForm.costoUnitario}
                                      onChange={e => setEditOTEditLineaForm(f => ({ ...f, costoUnitario: e.target.value === '' ? '' : Number(e.target.value) }))}
                                      className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs font-mono focus:outline-none"
                                      placeholder={editFormEsFlota ? 'Coste (uso interno) € *' : 'Coste taller €'} />
                                  </div>
                                  <div className="flex gap-2 justify-end">
                                    <button type="button" onClick={() => setEditOTEditingLineaId(null)}
                                      className="px-2 py-1 rounded-lg border border-slate-200 text-xs text-slate-500 hover:bg-slate-50">Cancelar</button>
                                    <button type="button" onClick={() => {
                                      const precio = editFormEsFlota ? editOTEditLineaForm.costoUnitario : editOTEditLineaForm.precioUnitario;
                                      if (!editOTEditLineaForm.descripcion || editOTEditLineaForm.cantidad === '' || precio === '') return;
                                      setEditOTLineas(prev => prev.map(x => x.id !== l.id ? x : {
                                        ...x,
                                        tipo: editOTEditLineaForm.tipo,
                                        descripcion: editOTEditLineaForm.descripcion,
                                        cantidad: Number(editOTEditLineaForm.cantidad),
                                        precioUnitario: Number(precio),
                                        costoUnitario: editOTEditLineaForm.costoUnitario !== '' ? Number(editOTEditLineaForm.costoUnitario) : undefined,
                                        subtotal: Number(editOTEditLineaForm.cantidad) * Number(precio),
                                      }));
                                      setEditOTEditingLineaId(null);
                                    }} className="px-2 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center gap-1">
                                      <Check size={11} /> Guardar
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            <tr key={l.id}>
                              <td className="px-3 py-1.5 text-slate-700">{l.descripcion} <span className="text-slate-400 text-[9px]">({TIPO_META[l.tipo].label})</span></td>
                              <td className="px-3 py-1.5 text-right">{l.cantidad}</td>
                              <td className="px-3 py-1.5 text-right font-mono">{fmt2(l.precioUnitario)} €</td>
                              <td className="px-3 py-1.5 text-right font-mono font-semibold">{fmt2(l.subtotal)} €</td>
                              <td className="px-3 py-1.5 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button type="button" onClick={() => {
                                    setEditOTEditingLineaId(l.id);
                                    setEditOTEditLineaForm({ tipo: l.tipo, descripcion: l.descripcion, cantidad: l.cantidad, precioUnitario: l.precioUnitario, costoUnitario: l.costoUnitario ?? '' });
                                  }} className="text-slate-300 hover:text-blue-500 transition"><Pencil size={11} /></button>
                                  <button type="button" onClick={() => setEditOTLineas(prev => prev.filter(x => x.id !== l.id))}
                                    className="text-slate-300 hover:text-rose-500 transition"><X size={12} /></button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {/* Nueva línea */}
                  <div className="bg-slate-50 rounded-xl p-3 space-y-2 border border-slate-100">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Añadir línea</p>
                    <div className="grid grid-cols-2 gap-2">
                      <select value={editOTNewLinea.tipo} onChange={e => setEditOTNewLinea(f => cambiarTipoLinea(f, e.target.value as LineaOTTipo, precioHora))}
                        className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none bg-white">
                        {(Object.keys(TIPO_META) as LineaOTTipo[]).map(t => <option key={t} value={t}>{TIPO_META[t].label}</option>)}
                      </select>
                      <input type="text" placeholder="Descripción *" value={editOTNewLinea.descripcion}
                        onChange={e => setEditOTNewLinea(f => ({ ...f, descripcion: e.target.value }))}
                        className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none" />
                    </div>
                    <SelectorServicio tipo={editOTNewLinea.tipo} descripcion={editOTNewLinea.descripcion} precioUnitario={editOTNewLinea.precioUnitario} servicios={servicios}
                      esFlota={editFormEsFlota} guardar={!!editOTNewLinea.guardarServicio}
                      onElegir={s => setEditOTNewLinea(f => ({ ...f, descripcion: s.nombre, precioUnitario: s.precio, cantidad: f.cantidad === '' ? 1 : f.cantidad, guardarServicio: false }))}
                      onGuardar={v => setEditOTNewLinea(f => ({ ...f, guardarServicio: v }))} />
                    <div className={editFormEsFlota ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-3 gap-2'}>
                      <input type="number" min="1" step="1" value={editOTNewLinea.cantidad}
                        onChange={e => setEditOTNewLinea(f => ({ ...f, cantidad: e.target.value === '' ? '' : Math.max(1, Math.round(Number(e.target.value))) }))}
                        placeholder={editOTNewLinea.tipo === 'mano_de_obra' ? 'Horas *' : 'Cantidad *'}
                        className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none" />
                      {!editFormEsFlota && (
                        <InputPrecio value={editOTNewLinea.precioUnitario}
                          onChange={e => setEditOTNewLinea(f => ({ ...f, precioUnitario: e.target.value === '' ? '' : Number(e.target.value) }))}
                          placeholder="Precio venta € *"
                          className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none" />
                      )}
                      <InputPrecio value={editOTNewLinea.costoUnitario}
                        onChange={e => setEditOTNewLinea(f => ({ ...f, costoUnitario: e.target.value === '' ? '' : Number(e.target.value) }))}
                        placeholder={editFormEsFlota ? 'Coste (uso interno) € *' : 'Coste taller €'}
                        className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none" />
                    </div>
                    <button type="button" onClick={() => {
                      const precio = editFormEsFlota ? editOTNewLinea.costoUnitario : editOTNewLinea.precioUnitario;
                      if (!editOTNewLinea.descripcion || editOTNewLinea.cantidad === '' || precio === '') return;
                      const linea: LineaOT = {
                        id: genId('lot'),
                        tipo: editOTNewLinea.tipo,
                        descripcion: editOTNewLinea.descripcion,
                        cantidad: Number(editOTNewLinea.cantidad),
                        precioUnitario: Number(precio),
                        costoUnitario: editOTNewLinea.costoUnitario !== '' ? Number(editOTNewLinea.costoUnitario) : undefined,
                        subtotal: Number(editOTNewLinea.cantidad) * Number(precio),
                      };
                      setEditOTLineas(prev => [...prev, linea]);
                      if (!editFormEsFlota) guardarComoServicio(editOTNewLinea);
                      setEditOTNewLinea(lineaNueva());
                    }} className="w-full py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1">
                      <Plus size={11} /> Añadir línea
                    </button>
                  </div>
                </div>

                {/* IVA */}
                <div className="flex items-center gap-3">
                  <label className="text-xs font-bold text-slate-500 uppercase">IVA (%)</label>
                  <input type="number" min="0" max="100" value={editForm.ivaPct}
                    onChange={e => setEditForm(f => ({ ...f, ivaPct: Number(e.target.value) }))}
                    className="w-20 px-2 py-1.5 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-1 focus:ring-blue-500" />
                  {editOTLineas.length > 0 && (() => {
                    const t = calcTotals(editOTLineas, editForm.ivaPct);
                    return <div className="flex-1 text-right text-sm"><span className="text-slate-400">Base: {fmt2(t.subtotal)} € · IVA: {fmt2(t.totalIva)} € · </span><strong className="text-slate-800 font-mono">{fmt2(t.total)} €</strong></div>;
                  })()}
                </div>

                {/* Notas */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Notas internas</label>
                  <textarea rows={2} value={editForm.notas}
                    onChange={e => setEditForm(f => ({ ...f, notas: e.target.value }))}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none" />
                </div>

                <div className="border-t border-slate-100 pt-4 flex justify-end gap-2 pb-4">
                  <button type="button" onClick={() => setIsEditing(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 transition">
                    Cancelar
                  </button>
                  <button type="button" onClick={() => handleEditSave(selected)}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition shadow-sm flex items-center gap-2">
                    <Check size={14} /> Guardar cambios
                  </button>
                </div>
              </div>
          </ModalShell>
        )}
      </AnimatePresence>

      {/* Create Panel */}
      <AnimatePresence>
        {isCreating && (
          <ModalShell
            titulo="Nueva Orden de Trabajo"
            icono={<Plus size={18} className="text-blue-600" />}
            onClose={() => setIsCreating(false)}
            ancho="max-w-2xl"
          >
              <form onSubmit={handleCreateSubmit} className="px-6 py-5 space-y-5">

                {/* Tipo de ingreso */}
                <div className="grid grid-cols-2 gap-2">
                  <button type="button"
                    onClick={() => setCreateTipo('presupuesto')}
                    className={`py-3 px-4 rounded-xl border-2 text-sm font-semibold transition text-left ${createTipo === 'presupuesto' ? 'border-violet-500 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-500 hover:border-slate-300'}`}
                  >
                    <div className="font-bold mb-0.5">📋 Nuevo presupuesto</div>
                    <div className="text-xs font-normal opacity-70">El vehículo aún no entra al taller</div>
                  </button>
                  <button type="button"
                    onClick={() => setCreateTipo('recibido')}
                    className={`py-3 px-4 rounded-xl border-2 text-sm font-semibold transition text-left ${createTipo === 'recibido' ? 'border-blue-500 bg-blue-50 text-blue-800' : 'border-slate-200 text-slate-500 hover:border-slate-300'}`}
                  >
                    <div className="font-bold mb-0.5">🔑 Recepción de vehículo</div>
                    <div className="text-xs font-normal opacity-70">El vehículo entra físicamente al taller</div>
                  </button>
                </div>

                {createTipo === 'presupuesto' && (
                  <div className="flex gap-1.5" role="group" aria-label="Datos de quien pide el presupuesto">
                    <button type="button" data-testid="presupuesto-registrado" aria-pressed={!otForm.sinRegistrar}
                      onClick={() => setOTForm(f => ({ ...f, sinRegistrar: false }))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${!otForm.sinRegistrar ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>
                      Cliente registrado
                    </button>
                    <button type="button" data-testid="presupuesto-sin-registrar" aria-pressed={!!otForm.sinRegistrar}
                      onClick={() => setOTForm(f => ({ ...f, sinRegistrar: true, vehiculoId: '', clienteId: '' }))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition ${otForm.sinRegistrar ? 'bg-violet-600 border-violet-600 text-white' : 'bg-white border-slate-200 text-slate-600'}`}>
                      Sin registrar (solo un contacto)
                    </button>
                  </div>
                )}

                {createTipo === 'presupuesto' && otForm.sinRegistrar ? (
                  <ContactoRapidoFields value={otForm.contacto ?? { nombre: '' }} onChange={contacto => setOTForm(f => ({ ...f, contacto }))} />
                ) : (<>
                {/* Vehículo */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Vehículo *</label>
                  <SearchableSelect
                    options={opcionesVehiculoOrden(vehiculos, clientes)}
                    value={otForm.vehiculoId}
                    onChange={vehId => {
                      const veh = vehiculos.find(v => v.id === vehId);
                      const dueno = clientes.find(c => c.vehiculosAsociados?.includes(vehId));
                      setOTForm(f => ({ ...f, vehiculoId: vehId, clienteId: veh?.esFlotaAlquiler ? FLOTA_CLIENTE_ID : (dueno?.id ?? '') }));
                    }}
                    placeholder="Buscar vehículo por matrícula, marca o dueño…"
                    emptyMessage="Ningún vehículo coincide"
                    required
                  />
                </div>

                {/* Cliente */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Cliente *</label>
                  {(() => {
                    const veh = vehiculos.find(v => v.id === otForm.vehiculoId);
                    const dueno = clientes.find(c => c.vehiculosAsociados?.includes(otForm.vehiculoId));
                    if (veh?.esFlotaAlquiler) {
                      return (
                        <div className="mt-1 px-3 py-2 border border-violet-200 bg-violet-50 rounded-lg text-sm text-violet-800 font-medium flex items-center justify-between">
                          <span>Flota propia — {getEmpresaConfig().nombre}</span>
                          <span className="text-[10px] text-violet-400 font-normal">Vehículo de la empresa</span>
                        </div>
                      );
                    }
                    if (dueno) {
                      return (
                        <div className="mt-1 px-3 py-2 border border-blue-200 bg-blue-50 rounded-lg text-sm text-blue-800 font-medium flex items-center justify-between">
                          <span>{dueno.nombre} {dueno.apellidos}</span>
                          <span className="text-[10px] text-blue-400 font-normal">Asignado al vehículo</span>
                        </div>
                      );
                    }
                    return (
                      <SearchableSelect
                        options={opcionesClienteOrden(clientes)}
                        value={otForm.clienteId}
                        onChange={clienteId => setOTForm(f => ({ ...f, clienteId }))}
                        placeholder="Buscar cliente por nombre, documento o teléfono…"
                        emptyMessage="Ningún cliente coincide"
                        required
                      />
                    );
                  })()}
                </div>
                </>)}

                {/* Dates + km */}
                {createTipo === 'presupuesto' ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Fecha solicitud *</label>
                    <input type="date" value={otForm.fechaRecepcion} onChange={e => setOTForm(f => ({ ...f, fechaRecepcion: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" required />
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Fecha recepción *</label>
                      <input type="date" value={otForm.fechaRecepcion} onChange={e => setOTForm(f => ({ ...f, fechaRecepcion: e.target.value }))}
                        className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" required />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Entrega estimada</label>
                      <input type="date" value={otForm.fechaEstimadaEntrega} onChange={e => setOTForm(f => ({ ...f, fechaEstimadaEntrega: e.target.value }))}
                        className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase mb-1 flex items-center gap-1"><Gauge size={10} /> Km entrada *</label>
                      <input type="number" min="0" placeholder="0" value={otForm.kilometrajeEntrada}
                        onChange={e => setOTForm(f => ({ ...f, kilometrajeEntrada: e.target.value === '' ? '' : Number(e.target.value) }))}
                        className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono" required />
                    </div>
                  </div>
                )}

                {/* Técnico — solo en recepción */}
                {createTipo === 'recibido' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1 ">Técnico asignado</label>
                    <select value={otForm.tecnicoAsignado}
                      onChange={e => setOTForm(f => ({ ...f, tecnicoAsignado: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white">
                      <option value="">— Sin asignar —</option>
                      {tecnicos.filter(t => t.activo).map(t => <option key={t.id} value={t.nombre}>{t.nombre}{t.especialidad ? ` · ${t.especialidad}` : ''}</option>)}
                    </select>
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input type="checkbox" data-testid="nueva-es-cambio-aceite" checked={!!otForm.esCambioAceite} onChange={e => setOTForm(f => ({ ...f, esCambioAceite: e.target.checked }))} className="w-4 h-4 cursor-pointer" />
                  <Droplets size={13} className="text-amber-500" /> Es un cambio de aceite (check list de filtros)
                </label>

                {/* Problema */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Problema descrito por el cliente *</label>
                  <textarea rows={2} placeholder="Describe el problema que reporta el cliente..." value={otForm.descripcionProblema}
                    onChange={e => setOTForm(f => ({ ...f, descripcionProblema: e.target.value }))}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none" required />
                </div>

                {/* Diagnóstico — solo al recibir el vehículo */}
                {createTipo === 'recibido' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Diagnóstico inicial (opcional)</label>
                    <textarea rows={2} placeholder="Observaciones técnicas del mecánico..." value={otForm.diagnostico}
                      onChange={e => setOTForm(f => ({ ...f, diagnostico: e.target.value }))}
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none" />
                  </div>
                )}

                {/* Líneas */}
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase mb-2">Líneas de trabajo</p>
                  {formLineas.length > 0 && (
                    <div className="border border-slate-100 rounded-xl overflow-hidden mb-3">
                      <table className="w-full text-xs">
                        <thead className="bg-slate-50 text-slate-400 text-[10px] uppercase">
                          <tr>
                            <th className="px-3 py-2 text-left">Descripción</th>
                            <th className="px-3 py-2 text-right">Cant.</th>
                            <th className="px-3 py-2 text-right">Precio</th>
                            <th className="px-3 py-2 text-right">Sub.</th>
                            <th className="px-3 py-2" />
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50">
                          {formLineas.map(l => editingLineaId === l.id ? (
                            <tr key={l.id} className="bg-blue-50/40">
                              <td colSpan={5} className="px-3 py-2">
                                <div className="space-y-2">
                                  <div className="grid grid-cols-2 gap-2">
                                    <select value={editLineaForm.tipo} onChange={e => setEditLineaForm(f => ({ ...f, tipo: e.target.value as LineaOTTipo }))}
                                      className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs focus:outline-none bg-white">
                                      {(Object.keys(TIPO_META) as LineaOTTipo[]).map(t => <option key={t} value={t}>{TIPO_META[t].label}</option>)}
                                    </select>
                                    <input type="text" value={editLineaForm.descripcion} onChange={e => setEditLineaForm(f => ({ ...f, descripcion: e.target.value }))}
                                      className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs focus:outline-none" placeholder="Descripción *" />
                                  </div>
                                  <div className={otFormEsFlota ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-3 gap-2'}>
                                    <input type="number" min="1" step="1" value={editLineaForm.cantidad}
                                      onChange={e => setEditLineaForm(f => ({ ...f, cantidad: e.target.value === '' ? '' : Math.max(1, Math.round(Number(e.target.value))) }))}
                                      className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs font-mono focus:outline-none"
                                      placeholder={editLineaForm.tipo === 'mano_de_obra' ? 'Horas *' : 'Cantidad *'} />
                                    {!otFormEsFlota && (
                                      <InputPrecio value={editLineaForm.precioUnitario}
                                        onChange={e => setEditLineaForm(f => ({ ...f, precioUnitario: e.target.value === '' ? '' : Number(e.target.value) }))}
                                        className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs font-mono focus:outline-none" placeholder="Precio venta € *" />
                                    )}
                                    <InputPrecio value={editLineaForm.costoUnitario}
                                      onChange={e => setEditLineaForm(f => ({ ...f, costoUnitario: e.target.value === '' ? '' : Number(e.target.value) }))}
                                      className="px-2 py-1.5 border border-blue-300 rounded-lg text-xs font-mono focus:outline-none"
                                      placeholder={otFormEsFlota ? 'Coste (uso interno) € *' : 'Coste taller €'} />
                                  </div>
                                  <div className="flex gap-2 justify-end">
                                    <button type="button" onClick={() => setEditingLineaId(null)}
                                      className="px-2 py-1 rounded-lg border border-slate-200 text-xs text-slate-500 hover:bg-slate-50">Cancelar</button>
                                    <button type="button" onClick={() => handleSaveEditLinea(l.id)}
                                      className="px-2 py-1 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 flex items-center gap-1">
                                      <Check size={11} /> Guardar
                                    </button>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          ) : (
                            <tr key={l.id}>
                              <td className="px-3 py-1.5 text-slate-700">{l.descripcion} <span className="text-slate-400 text-[9px]">({TIPO_META[l.tipo].label})</span></td>
                              <td className="px-3 py-1.5 text-right">{l.cantidad}</td>
                              <td className="px-3 py-1.5 text-right font-mono">{fmt2(l.precioUnitario)} €</td>
                              <td className="px-3 py-1.5 text-right font-mono font-semibold">{fmt2(l.subtotal)} €</td>
                              <td className="px-3 py-1.5 text-right">
                                <div className="flex items-center justify-end gap-2">
                                  <button type="button" onClick={() => openEditLinea(l)} className="text-slate-300 hover:text-blue-500 transition"><Pencil size={11} /></button>
                                  <button type="button" onClick={() => handleRemoveLinea(l.id)} className="text-slate-300 hover:text-rose-500 transition"><X size={12} /></button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {/* Add line form */}
                  <div className="bg-slate-50 rounded-xl p-3 space-y-2 border border-slate-100">
                    <p className="text-[10px] font-bold text-slate-400 uppercase">Añadir línea</p>
                    <div className="grid grid-cols-2 gap-2">
                      <select value={newLinea.tipo} onChange={e => setNewLinea(l => cambiarTipoLinea(l, e.target.value as LineaOTTipo, precioHora))}
                        className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none bg-white">
                        {(Object.keys(TIPO_META) as LineaOTTipo[]).map(t => (
                          <option key={t} value={t}>{TIPO_META[t].label}</option>
                        ))}
                      </select>
                      <input type="text" placeholder="Descripción *" value={newLinea.descripcion}
                        onChange={e => setNewLinea(l => ({ ...l, descripcion: e.target.value }))}
                        className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none" />
                    </div>
                    <SelectorServicio tipo={newLinea.tipo} descripcion={newLinea.descripcion} precioUnitario={newLinea.precioUnitario} servicios={servicios}
                      esFlota={otFormEsFlota} guardar={!!newLinea.guardarServicio}
                      onElegir={s => setNewLinea(l => ({ ...l, descripcion: s.nombre, precioUnitario: s.precio, cantidad: l.cantidad === '' ? 1 : l.cantidad, guardarServicio: false }))}
                      onGuardar={v => setNewLinea(l => ({ ...l, guardarServicio: v }))} />
                    <div className={otFormEsFlota ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-3 gap-2'}>
                      <input type="number" min="1" step="1" placeholder={newLinea.tipo === 'mano_de_obra' ? 'Horas *' : 'Cantidad *'} value={newLinea.cantidad}
                        onChange={e => setNewLinea(l => ({ ...l, cantidad: e.target.value === '' ? '' : Math.max(1, Math.round(Number(e.target.value))) }))}
                        className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none" />
                      {!otFormEsFlota && (
                        <InputPrecio placeholder="Precio venta € *" value={newLinea.precioUnitario}
                          onChange={e => setNewLinea(l => ({ ...l, precioUnitario: e.target.value === '' ? '' : Number(e.target.value) }))}
                          className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none" />
                      )}
                      <InputPrecio placeholder={otFormEsFlota ? 'Coste (uso interno) € *' : 'Coste taller €'} value={newLinea.costoUnitario}
                        onChange={e => setNewLinea(l => ({ ...l, costoUnitario: e.target.value === '' ? '' : Number(e.target.value) }))}
                        className="px-2 py-1.5 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none" />
                    </div>
                    <button type="button" onClick={handleAddLinea}
                      className="w-full py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1">
                      <Plus size={11} /> Añadir línea
                    </button>
                  </div>
                </div>

                {/* IVA */}
                <div className="flex items-center gap-3">
                  <label className="text-xs font-bold text-slate-500 uppercase">IVA (%)</label>
                  <input type="number" min="0" max="100" value={otForm.ivaPct}
                    onChange={e => setOTForm(f => ({ ...f, ivaPct: Number(e.target.value) }))}
                    className="w-20 px-2 py-1.5 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-1 focus:ring-blue-500" />
                  {formLineas.length > 0 && (() => {
                    const t = calcTotals(formLineas, otForm.ivaPct);
                    return (
                      <div className="flex-1 text-right text-sm">
                        <span className="text-slate-400">Base: {fmt2(t.subtotal)} € · IVA: {fmt2(t.totalIva)} € · </span>
                        <strong className="text-slate-800 font-mono">{fmt2(t.total)} €</strong>
                      </div>
                    );
                  })()}
                </div>

                {/* Notas */}
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Notas internas</label>
                  <textarea rows={2} placeholder="Observaciones adicionales..." value={otForm.notas}
                    onChange={e => setOTForm(f => ({ ...f, notas: e.target.value }))}
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none" />
                </div>

                {createTipo === 'recibido' && (() => {
                  const aviso = avisoKilometraje(vehiculos.find(v => v.id === otForm.vehiculoId)?.kilometraje, otForm.kilometrajeEntrada);
                  return aviso ? (
                    <div className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                      <AlertTriangle size={13} className="mt-0.5 shrink-0" /> {aviso}
                    </div>
                  ) : null;
                })()}

                {formError && (
                  <div className="flex items-start gap-2 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    <AlertCircle size={13} className="mt-0.5 shrink-0" /> {formError}
                  </div>
                )}

                <div className="border-t border-slate-100 pt-4 flex justify-end gap-2 pb-4">
                  <button type="button" onClick={() => setIsCreating(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 transition">
                    Cancelar
                  </button>
                  <button type="submit"
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition shadow-sm flex items-center gap-2">
                    <FileText size={14} /> {createTipo === 'presupuesto' ? 'Crear presupuesto' : 'Crear OT'}
                  </button>
                </div>
              </form>
          </ModalShell>
        )}
      </AnimatePresence>

      {/* Modal recepción de vehículo (presupuesto aprobado → recibido) */}
      <AnimatePresence>
        {recepcionModal && selected && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/50 z-60" onClick={() => setRecepcionModal(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              className="fixed inset-0 z-60 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-5">
                <div>
                  <h3 className="font-bold text-slate-800 text-base flex items-center gap-2">🔑 Recibir vehículo en taller</h3>
                  <p className="text-xs text-slate-400 mt-1">El presupuesto {selected.numero} fue aprobado. Completa los datos de entrada del vehículo.</p>
                </div>
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1 flex items-center gap-1"><Gauge size={10} /> Km entrada *</label>
                    <input
                      type="number" min="0" autoFocus placeholder="Kilometraje actual del vehículo"
                      value={recepcionModal.km}
                      onChange={e => setRecepcionModal(r => r ? { ...r, km: e.target.value === '' ? '' : Number(e.target.value) } : r)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1 flex items-center gap-1"><Calendar size={10} /> Entrega estimada</label>
                    <input
                      type="date" value={recepcionModal.fechaEst}
                      onChange={e => setRecepcionModal(r => r ? { ...r, fechaEst: e.target.value } : r)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1 flex items-center gap-1"><Wrench size={10} /> Técnico asignado</label>
                    <select value={recepcionModal.tecnico}
                      onChange={e => setRecepcionModal(r => r ? { ...r, tecnico: e.target.value } : r)}
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
                      <option value="">— Sin asignar —</option>
                      {tecnicos.filter(t => t.activo).map(t => <option key={t.id} value={t.nombre}>{t.nombre}{t.especialidad ? ` · ${t.especialidad}` : ''}</option>)}
                    </select>
                  </div>
                </div>
                {(() => {
                  const aviso = avisoKilometraje(vehiculos.find(v => v.id === selected.vehiculoId)?.kilometraje, recepcionModal.km);
                  return aviso ? (
                    <div className="bg-amber-50 border border-amber-200 text-amber-700 text-xs font-medium px-4 py-2.5 rounded-lg flex items-start gap-2">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                      <span>{aviso}</span>
                    </div>
                  ) : null;
                })()}
                {(() => {
                  const capacidad = getEmpresaConfig().capacidadTaller;
                  const dentro = vehiculosEnTaller(ordenes);
                  if (capacidad > 0 && dentro >= capacidad) return (
                    <div className="bg-amber-50 border border-amber-200 text-amber-700 text-xs font-medium px-4 py-2.5 rounded-lg flex items-start gap-2">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                      <span>El taller ya tiene {dentro} de {capacidad} vehículos. Recibir este lo dejaría en {dentro + 1}. Puedes confirmarlo igualmente.</span>
                    </div>
                  );
                  return null;
                })()}
                <div className="flex justify-end gap-2 pt-2">
                  <button onClick={() => setRecepcionModal(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-sm text-slate-600 hover:bg-slate-50 transition">
                    Cancelar
                  </button>
                  <button
                    onClick={() => handleConfirmarRecepcion(selected)}
                    disabled={recepcionModal.km === ''}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold transition shadow-sm flex items-center gap-2">
                    <Check size={14} /> Confirmar recepción
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Confirm delete dialog */}
      <AnimatePresence>
        {confirmDelete && (
          <>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/40 z-50" onClick={() => setConfirmDelete(null)} />
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }}
              className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 bg-white rounded-2xl shadow-xl p-6 w-80">
              <h4 className="font-bold text-slate-800 mb-2">¿Eliminar esta OT?</h4>
              <p className="text-sm text-slate-500 mb-4">Esta acción no se puede deshacer.</p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setConfirmDelete(null)} className="px-3 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">Cancelar</button>
                <button onClick={handleDeleteConfirmed} className="px-3 py-2 rounded-lg bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700">Eliminar</button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {registro && selected?.contacto && (
        <RegistrarDatosModal
          contacto={selected.contacto}
          clientes={clientes}
          vehiculos={vehiculos}
          onClose={() => setRegistro(null)}
          onConfirmar={r => handleRegistrado(selected, r)}
        />
      )}

      {/* PDF Presupuesto Modal */}
      <AnimatePresence>
        {presupuestoPDF && (() => {
          const { resumen: esResumen, copia } = presupuestoPDF;
          // Una copia guardada se imprime con lo que decía entonces (cliente, coche, líneas e importes), no con lo de ahora.
          const ot: OrdenTrabajo = copia
            ? { ...presupuestoPDF.ot, ...copia.contenido, kilometrajeSalida: undefined, fechaEntrega: undefined }
            : presupuestoPDF.ot;
          const empresa = copia ? { ...getEmpresaConfig(), ...copia.contenido.empresa } : getEmpresaConfig();
          const cli = copia ? copia.contenido.cliente : clienteDeOT(ot, clientes);
          const veh = copia ? copia.contenido.vehiculo : vehiculoDeOT(ot, vehiculos);
          const titulo = esResumen ? 'Resumen de Reparación' : copia ? `Presupuesto v${copia.version}` : 'Presupuesto';
          return (
            <>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                className="fixed inset-0 bg-black/60 z-50 print:hidden" onClick={() => setPresupuestoPDF(null)} />
              <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
                data-imprimible className="fixed inset-4 sm:inset-8 z-50 flex flex-col bg-white rounded-2xl shadow-2xl overflow-hidden print:inset-0 print:rounded-none print:shadow-none">

                {/* Toolbar — hidden on print */}
                <div className="flex items-center justify-between px-6 py-3 bg-slate-800 text-white print:hidden shrink-0">
                  <span className="font-semibold text-sm">{titulo} — {ot.numero}</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => window.print()}
                      className="flex items-center gap-2 px-3 py-1.5 bg-blue-500 hover:bg-blue-600 rounded-lg text-xs font-semibold transition"
                    >
                      <Printer size={13} /> Imprimir / Guardar PDF
                    </button>
                    <button onClick={() => setPresupuestoPDF(null)} className="p-1.5 rounded-lg hover:bg-slate-700 transition">
                      <X size={15} />
                    </button>
                  </div>
                </div>

                {/* Printable content */}
                <div className="flex-1 overflow-y-auto bg-slate-100 print:bg-white print:overflow-visible">
                  <div className="max-w-3xl mx-auto my-8 bg-white shadow-xl rounded-xl print:shadow-none print:rounded-none print:my-0 print:max-w-none">
                    <div className="p-10 space-y-6 text-slate-800 font-sans">

                    {/* Header empresa — misma línea gráfica que facturas */}
                    <div className="flex justify-between items-start border-b-2 border-slate-900 pb-5">
                      <div className="flex items-center gap-4">
                        {empresa.logoBase64 && <img src={empresa.logoBase64} alt="Logo" className="h-14 object-contain" />}
                        <div>
                          <h1 className="text-lg font-extrabold text-slate-900 uppercase tracking-tight">{empresa.nombre}</h1>
                          {empresa.ciudad && <p className="text-xs text-slate-500">{empresa.ciudad}</p>}
                          {empresa.correo && <p className="text-xs text-slate-500">{empresa.correo}</p>}
                          {empresa.telefono && <p className="text-xs text-slate-500">{empresa.telefono}</p>}
                          {empresa.web && <p className="text-xs text-slate-500">{empresa.web}</p>}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{titulo}</p>
                        <p className="text-2xl font-black font-mono text-blue-600">{ot.numero}</p>
                        <p className="text-xs text-slate-500 mt-1">Fecha: {ot.fechaRecepcion}</p>
                        {copia?.aprobadoEn && <p className="text-xs font-semibold text-teal-700">Aprobado: {copia.aprobadoEn.slice(0, 10)}</p>}
                        {copia && !copia.aprobadoEn && copia.enviadoEn && <p className="text-xs text-slate-500">Enviado: {copia.enviadoEn.slice(0, 10)}</p>}
                        {ot.fechaEstimadaEntrega && !esResumen && !ot.fechaEntrega && (
                          <p className="text-xs text-slate-500">Entrega est.: {ot.fechaEstimadaEntrega}</p>
                        )}
                        {ot.fechaEntrega && esResumen && (
                          <p className="text-xs text-slate-500">Entregado: {ot.fechaEntrega}</p>
                        )}
                      </div>
                    </div>

                    {/* Cliente + Vehículo */}
                    <div className="grid grid-cols-2 gap-6">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Cliente</p>
                        <p className="font-semibold text-slate-800">{ot.clienteId === FLOTA_CLIENTE_ID ? `Flota propia — ${empresa.nombre}` : cli ? `${cli.nombre} ${cli.apellidos}` : '—'}</p>
                        {cli?.nifNiePasaporte && <p className="text-xs text-slate-500">DNI/NIE: {cli.nifNiePasaporte}</p>}
                        {cli?.telefono && <p className="text-xs text-slate-500">{cli.telefono}</p>}
                        {cli?.correo && <p className="text-xs text-slate-500">{cli.correo}</p>}
                        {cli?.direccion && <p className="text-xs text-slate-500">{cli.direccion}</p>}
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">Vehículo</p>
                        {veh ? (
                          <>
                            <p className="font-semibold text-slate-800">{veh.marca} {veh.modelo}</p>
                            {veh.matricula && <p className="text-xs text-slate-500">Matrícula: {veh.matricula}</p>}
                            {veh.bastidor && <p className="text-xs text-slate-500">Bastidor: {veh.bastidor}</p>}
                            {ot.kilometrajeEntrada > 0 && <p className="text-xs text-slate-500">Km entrada: {ot.kilometrajeEntrada.toLocaleString()} km</p>}
                            {ot.kilometrajeSalida && <p className="text-xs text-slate-500">Km salida: {ot.kilometrajeSalida.toLocaleString()} km</p>}
                          </>
                        ) : <p className="text-xs text-slate-400">—</p>}
                        {ot.tecnicoAsignado && <p className="text-xs text-slate-500 mt-1">Técnico: {ot.tecnicoAsignado}</p>}
                      </div>
                    </div>

                    {/* Avería / Diagnóstico */}
                    <div className="space-y-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Descripción del problema</p>
                        <p className="text-sm text-slate-700 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">{ot.descripcionProblema}</p>
                      </div>
                      {ot.diagnostico && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Diagnóstico técnico</p>
                          <p className="text-sm text-slate-700 bg-slate-50 rounded-lg px-3 py-2 border border-slate-100">{ot.diagnostico}</p>
                        </div>
                      )}
                    </div>

                    {/* Líneas */}
                    {ot.lineas.length > 0 && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-3">Detalle de trabajos y materiales</p>
                        <table className="w-full text-sm border-collapse">
                          <thead>
                            <tr className="border-b-2 border-slate-200">
                              <th className="py-2 text-left text-xs font-bold text-slate-500">Descripción</th>
                              <th className="py-2 text-center text-xs font-bold text-slate-500">Tipo</th>
                              <th className="py-2 text-right text-xs font-bold text-slate-500">Cant.</th>
                              <th className="py-2 text-right text-xs font-bold text-slate-500">Precio u.</th>
                              <th className="py-2 text-right text-xs font-bold text-slate-500">Subtotal</th>
                            </tr>
                          </thead>
                          <tbody>
                            {ot.lineas.map((l, i) => (
                              <tr key={l.id} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                                <td className="py-2 text-slate-800">{l.descripcion}</td>
                                <td className="py-2 text-center text-xs text-slate-500">{TIPO_META[l.tipo].label}</td>
                                <td className="py-2 text-right font-mono text-slate-600">{l.cantidad}</td>
                                <td className="py-2 text-right font-mono text-slate-600">{fmt2(l.precioUnitario)} €</td>
                                <td className="py-2 text-right font-mono font-semibold text-slate-800">{fmt2(l.subtotal)} €</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Totales */}
                    <div className="border-t-2 border-slate-200 pt-4 space-y-1.5">
                      <div className="flex justify-between text-sm text-slate-500">
                        <span>Base imponible</span>
                        <span className="font-mono">{fmt2(ot.subtotal)} €</span>
                      </div>
                      <div className="flex justify-between text-sm text-slate-500">
                        <span>IVA ({ot.ivaPct}%)</span>
                        <span className="font-mono">{fmt2(ot.totalIva)} €</span>
                      </div>
                      <div className="flex justify-between text-base font-bold text-slate-900 pt-2 border-t border-slate-200">
                        <span>TOTAL</span>
                        <span className="font-mono text-lg">{fmt2(ot.total)} €</span>
                      </div>
                    </div>

                    {ot.notas && (
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Observaciones</p>
                        <p className="text-xs text-slate-600">{ot.notas}</p>
                      </div>
                    )}

                    {/* Pie */}
                    <div className="border-t border-slate-100 pt-6 text-center text-[10px] text-slate-300">
                      {empresa.nombre} · {empresa.direccionFiscal} · {empresa.telefono} · {empresa.web}
                    </div>
                  </div>
                  </div>
                </div>
              </motion.div>
            </>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
