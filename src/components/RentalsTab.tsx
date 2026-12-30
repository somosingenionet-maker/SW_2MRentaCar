import { useState, useEffect } from 'react';
import RegistroMovimientoModal, { TarjetaMovimiento } from './RegistroMovimientoModal';
import { estadoReserva as estadoDeReserva, esHistorica as esHistoricaReserva, finEfectivo, kmRecorridos, ESTADO_META } from '../utils/entregaDevolucion';
import ModalShell from './ModalShell';
import { usePaginacion } from '../utils/usePaginacion';
import { ofreceSeguro, totalAlquiler, etiquetaTransmision, parseFianza, fianzaSugerida, tarifaDeReferencia } from '../utils/condicionesAlquiler';
import { useSeleccion } from '../utils/useSeleccion';
import { Reserva, Vehiculo, Cliente, SolicitudReserva, MovimientoVehiculo, Complemento, MetodoPago } from '../types';
import SearchableSelect from './SearchableSelect';
import {
  Calendar, Plus, User, Car, FileText, Check, X, Download, ChevronLeft, ChevronRight, Search, Globe, AlertTriangle
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import ConfirmDialog from './ConfirmDialog';
import Pagination from './Pagination';
import { formatDate } from '../utils/dateFormat';
import { formatEuros, fmt2 } from '../utils/moneda';
import { avisoCarnetReserva } from '../utils/carnet';
import { validarHorasReserva, fechaConHora, ordenarProximas, ordenarHistorial } from '../utils/horaReserva';
import Hora24Field from './Hora24Field';
import { LUGARES_HABITUALES, lugaresReserva } from '../utils/lugarReserva';
import { buscarReservas } from '../utils/buscarReservas';
import { datosReservaWeb, lineasDePedidoWeb } from '../utils/pedidoWeb';
import { tarifaDeTemporada, precioConvenio } from '../utils/tarifasAlquiler';
import { FilaDuracion, DesgloseFicha } from './DuracionReserva';
import { extrasManuales, totalExtras, etiquetaPrecioComplemento, resumenExtras, filasEditorExtras, aplicarFilasEditor, type FilaEditorExtras } from '../utils/complementos';
import { EditorComplementos } from './EditorComplementos';
import { InputPrecio } from './InputPrecio';
import { CambioVehiculo } from './CambioVehiculo';
import { EditorPrecio } from './EditorPrecio';
import { EditorFechas } from './EditorFechas';
import { puedeCambiarFechas, aplicarCambioFechas, type BorradorFechas } from '../utils/cambioFechas';
import { ampliacionTrasCambio, ajustarBaseAmpliacion } from '../utils/ampliacionReserva';
import MetodoPagoCampo from './MetodoPagoCampo';
import TarjetaReserva, { type BorradorTarjeta } from './TarjetaReserva';
import { estaNoDisponible, textoNoDisponible } from '../utils/noDisponible';
import { METODOS_PAGO, ESTILO_METODO_PAGO, etiquetaMetodoPago, metodoPagoValido } from '../utils/metodoPago';
import { aplicarPrecio, importePositivo, importeAlquiler, type ModoPrecio } from '../utils/precioAlquiler';
import { VistaSemanaDia } from './VistaSemanaDia';
import { rangoVisible, moverAncla, anclaAlCambiarVista, etiquetaRango, diasSemana, type VistaCalendario } from '../utils/calendarioVistas';
import { hoyISO } from '../utils/fechas';
import { puedeCambiarVehiculo, reservaQueOcupa, avisosCambioVehiculo } from '../utils/cambioVehiculo';
import ContratoVisor from './ContratoVisor';
import { downloadCsv, slugify } from '../utils/csvExport';
import { genId } from '../utils/id';
import { getEmpresaConfig } from '../data/empresaConfig';
import {
  diasAlquiler, reservasSolapadas, vehiculosCompatibles, canceladaEnWeb, incluyeCobertura,
  estadoWebMeta, soloFecha, soloHora, webPasadasDelDia,
} from '../utils/solicitudes';

// Código ISO de país ("ES") → nombre en español ("España") para la ficha del cliente.
function nombrePais(codigo?: string): string | undefined {
  if (!codigo) return undefined;
  try { return new Intl.DisplayNames(['es'], { type: 'region' }).of(codigo.toUpperCase()) ?? codigo; }
  catch { return codigo; }
}
const soloDigitos = (t: string) => t.replace(/\D/g, '');

interface RentalsTabProps {
  reservas: Reserva[];
  vehiculos: Vehiculo[];
  clientes: Cliente[];
  solicitudes: SolicitudReserva[];
  onAddReserva: (reserva: Reserva) => void;
  onUpdateReserva: (reserva: Reserva) => void;
  /** Crea la reserva (y el cliente si es nuevo) y marca la solicitud como convertida. Rechaza si algo falla. */
  onConvertirSolicitud: (sol: SolicitudReserva, reserva: Reserva, clienteNuevo: Cliente | null) => Promise<void>;
  onDescartarSolicitud: (sol: SolicitudReserva) => Promise<void>;
  /** Guarda la ficha del cliente (para anotar su tarjeta desde la reserva). */
  onUpdateCliente?: (cliente: Cliente) => void;
  /** Nombre de quien trabaja con la app, para firmar entregas y devoluciones. */
  usuarioNombre?: string;
  /** Reservas con el contrato firmado en pantalla → fecha de la firma. */
  firmasVigentes?: Record<string, string>;
  onFirmaCambiada?: () => void;
  puedeAnularFirma?: boolean;
  /** Catálogo de complementos (sillitas, baca...) que se pueden añadir a una reserva manual. */
  complementos?: Complemento[];
}

export default function RentalsTab({
  complementos = [],
  usuarioNombre = '',
  firmasVigentes = {},
  onFirmaCambiada,
  puedeAnularFirma = false,
  reservas,
  vehiculos,
  clientes,
  solicitudes,
  onAddReserva,
  onUpdateReserva,
  onConvertirSolicitud,
  onDescartarSolicitud,
  onUpdateCliente
}: RentalsTabProps) {
  const [selectedReserva, setSelectedReserva] = useSeleccion(reservas);
  const [isAddingOpen, setIsAddingOpen] = useState(false);
  const [viewingContract, setViewingContract] = useState<Reserva | null>(null);
  // Idioma en que se ve, imprime y envía el contrato.

  // Form states
  const [formVehiculoId, setFormVehiculoId] = useState('');
  const [formClienteId, setFormClienteId] = useState('');
  const [formFechaInicio, setFormFechaInicio] = useState(new Date().toISOString().split('T')[0]);
  const [formFechaFin, setFormFechaFin] = useState(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
  // Horas de entrega y de devolución: obligatorias, sin valor por defecto para que se elijan a propósito.
  const [formHoraInicio, setFormHoraInicio] = useState('');
  const [formHoraFin, setFormHoraFin] = useState('');
  const [formLugarRecogida, setFormLugarRecogida] = useState('');
  const [formLugarDevolucion, setFormLugarDevolucion] = useState('');
  // Fianza de la reserva: parte del importe habitual del vehículo, pero el taller la puede cambiar.
  const [formFianza, setFormFianza] = useState('');
  // Cómo paga el cliente (opcional).
  const [formMetodoPago, setFormMetodoPago] = useState<MetodoPago | ''>('');
  // Cambio de la fianza de una reserva ya creada (desde la ficha de gestión).
  const [editandoFianza, setEditandoFianza] = useState<{ valor: string; error: string } | null>(null);
  // Edición de las horas de una reserva ya creada (desde la ficha de gestión).
  const [editandoFechas, setEditandoFechas] = useState<(BorradorFechas & { error: string }) | null>(null);
  const [editandoLugares, setEditandoLugares] = useState<{ recogida: string; devolucion: string } | null>(null);
  // Aviso tras cambiar las horas de una reserva cuando eso cambia los días (y quizá el total).
  const [avisoDias, setAvisoDias] = useState<string | null>(null);
  const [editandoComplementos, setEditandoComplementos] = useState<FilaEditorExtras[] | null>(null);
  const [avisoComplementos, setAvisoComplementos] = useState<string | null>(null);
  // Cambio del coche de una reserva ya creada: el coche elegido y el error de la última comprobación.
  const [cambiandoVehiculo, setCambiandoVehiculo] = useState<{ id: string; error: string } | null>(null);
  const [avisoVehiculo, setAvisoVehiculo] = useState<string | null>(null);
  // Cambio del precio del alquiler de una reserva ya creada (precio cerrado o tarifa por día).
  const [editandoPrecio, setEditandoPrecio] = useState<{ modo: ModoPrecio; valor: string; error: string } | null>(null);
  const [avisoPrecio, setAvisoPrecio] = useState<string | null>(null);
  const [formTarifa, setFormTarifa] = useState<number>(45.00);
  // Precio cerrado del alquiler (texto; vacío = se calcula por días × tarifa).
  const [formPrecioFijo, setFormPrecioFijo] = useState('');
  const [formTemporada, setFormTemporada] = useState<Reserva['temporada']>('media');
  const [formSeguro, setFormSeguro] = useState(true);
  // Complementos elegidos en el alta manual: { id del complemento: cantidad }.
  const [formExtras, setFormExtras] = useState<Record<string, number>>({});
  const [formError, setFormError] = useState('');
  const [confirmOverlap, setConfirmOverlap] = useState<{ isOpen: boolean; pendingReserva: Reserva | null }>({ isOpen: false, pendingReserva: null });
  const [confirmAnular, setConfirmAnular] = useState<{ isOpen: boolean; resId: string }>({ isOpen: false, resId: '' });
  // Solicitud de la web que se está asignando (null = alta manual) y el cliente
  // que se creará con sus datos si no existe ya en el CRM.
  const [solicitudActiva, setSolicitudActiva] = useState<SolicitudReserva | null>(null);
  const [clienteNuevo, setClienteNuevo] = useState<Cliente | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [confirmDescartar, setConfirmDescartar] = useState<SolicitudReserva | null>(null);
  // Vista de la tabla de reservas: activas/próximas vs historial (finalizadas o anuladas).
  const [leyendaAbierta, setLeyendaAbierta] = useState(false);
  const [movimientoModal, setMovimientoModal] = useState<{ tipo: 'entrega' | 'devolucion'; reserva: Reserva } | null>(null);
  const [reservaView, setReservaView] = useState<'activas' | 'historial'>('activas');
  // Buscador de la tabla: cliente, matrícula, número de reserva o de pedido web.
  const [busqueda, setBusqueda] = useState('');
  const [dayModal, setDayModal] = useState<{ iso: string; reservations: Reserva[] } | null>(null);
  // Pedidos de la web ya pasados de un día del calendario (solo consulta).
  const [webDiaModal, setWebDiaModal] = useState<{ iso: string; pedidos: SolicitudReserva[] } | null>(null);
  // Calendario: vista (mes, semana o día) y la fecha de referencia (cualquier día de lo que se está viendo).
  const [calVista, setCalVista] = useState<VistaCalendario>('mes');
  const [ancla, setAncla] = useState(() => hoyISO());

  const calculateDays = diasAlquiler;
  // La ficha de la reserva (ventana) no se cierra con Escape ni al pulsar fuera si hay otra ventana encima o algo a medio editar.
  const [editandoTarjeta, setEditandoTarjeta] = useState<BorradorTarjeta | null>(null);
  const hayModalEncima = !!(movimientoModal || viewingContract || confirmAnular.isOpen);
  const hayEdicionAbierta = !!(editandoFechas || editandoFianza || editandoLugares || editandoComplementos || cambiandoVehiculo || editandoPrecio || editandoTarjeta);

  const currentDuration = calculateDays(formFechaInicio, formFechaFin, formHoraInicio, formHoraFin);
  // Condiciones del vehículo elegido: el seguro y la fianza son suyos, no valores fijos.
  const vehiculoElegido = vehiculos.find(v => v.id === formVehiculoId);
  const seguroDiaElegido = vehiculoElegido?.seguroAmpliadoDia ?? null;
  const complementosActivos = complementos.filter(c => c.activo).sort((a, b) => a.orden - b.orden);
  const extrasForm = extrasManuales(complementosActivos, formExtras, currentDuration);
  const importeExtrasForm = totalExtras(extrasForm, currentDuration);
  const precioFijoForm = importePositivo(formPrecioFijo);
  const calculatedTotal = Math.round((totalAlquiler(currentDuration, formTarifa, seguroDiaElegido, formSeguro, precioFijoForm) + importeExtrasForm) * 100) / 100;

  const handleOpenAdd = () => {
    setSolicitudActiva(null);
    setClienteNuevo(null);
    const primero = vehiculos.find(v => v.esFlotaAlquiler && !v.noDisponible);
    setFormVehiculoId(primero?.id ?? '');
    setFormFianza(fianzaSugerida(primero));
    // Sin cliente preseleccionado: elegir uno a mano evita dejar la reserva a nombre de otra persona.
    setFormClienteId('');
    setFormFechaInicio(new Date().toISOString().split('T')[0]);
    setFormFechaFin(new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
    setFormHoraInicio('');
    setFormHoraFin('');
    setFormLugarRecogida('');
    setFormLugarDevolucion('');
    setFormExtras({});
    setFormTemporada('media');
    setFormPrecioFijo('');
    setFormMetodoPago('');
    setFormTarifa(primero?.tarifasAlquiler?.temporadaMedia ?? 45);
    setFormSeguro(ofreceSeguro(primero));
    setIsAddingOpen(true);
  };

  const buildReserva = (): Reserva => {
    const duration = calculateDays(formFechaInicio, formFechaFin, formHoraInicio, formHoraFin);
    if (solicitudActiva) {
      // Reserva de la web: se respeta lo que la web cobró (total con extras y descuentos).
      return {
        id: genId('res'),
        vehiculoId: formVehiculoId,
        clienteId: formClienteId,
        fechaInicio: formFechaInicio,
        fechaFin: formFechaFin,
        horaInicio: formHoraInicio,
        horaFin: formHoraFin,
        lugarRecogida: formLugarRecogida.trim() || undefined,
        lugarDevolucion: formLugarDevolucion.trim() || undefined,
        temporada: formTemporada,
        totalCobrado: solicitudActiva.total,
        estado: 'confirmada',
        fianza: parseFianza(formFianza) ?? undefined,
        metodoPago: formMetodoPago || undefined,
        origen: 'web',
        // Cada línea a su precio de lista y el descuento del pedido aparte; el total es el que cobró la web.
        ...datosReservaWeb(solicitudActiva, duration),
      };
    }
    const extras = extrasManuales(complementosActivos, formExtras, duration);
    const total = Math.round((totalAlquiler(duration, Number(formTarifa), seguroDiaElegido, formSeguro, precioFijoForm) + totalExtras(extras, duration)) * 100) / 100;
    return {
      id: genId('res'),
      vehiculoId: formVehiculoId,
      clienteId: formClienteId,
      fechaInicio: formFechaInicio,
      fechaFin: formFechaFin,
      horaInicio: formHoraInicio,
      horaFin: formHoraFin,
      lugarRecogida: formLugarRecogida.trim() || undefined,
      lugarDevolucion: formLugarDevolucion.trim() || undefined,
      temporada: formTemporada,
      // Con precio cerrado la tarifa por día es solo de referencia (precio ÷ días); lo que se cobra es el precio cerrado.
      tarifaDiaria: precioFijoForm != null ? tarifaDeReferencia(precioFijoForm, duration) : Number(formTarifa),
      precioFijo: precioFijoForm ?? undefined,
      totalCobrado: total,
      estado: 'confirmada',
      incluyeSeguroTodoRiesgo: formSeguro && seguroDiaElegido != null,
      fianza: parseFianza(formFianza) ?? undefined,
      metodoPago: formMetodoPago || undefined,
      seguroDia: formSeguro && seguroDiaElegido != null ? seguroDiaElegido : undefined,
      extras,
    };
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formVehiculoId || !formClienteId || !formFechaInicio || !formFechaFin) {
      setFormError('Por favor complete todos los datos requeridos.');
      return;
    }
    if (new Date(formFechaFin) < new Date(formFechaInicio)) {
      setFormError('La fecha de fin no puede ser anterior a la fecha de inicio.');
      return;
    }
    if (parseFianza(formFianza) === null) {
      setFormError('Indica la fianza de esta reserva (0 si no se pide fianza).');
      return;
    }
    if (!solicitudActiva && formPrecioFijo.trim() !== '' && precioFijoForm == null) {
      setFormError('El precio cerrado del alquiler debe ser un importe mayor que 0 (o déjalo vacío para calcularlo por días × tarifa).');
      return;
    }
    const errHoras = validarHorasReserva({ fechaInicio: formFechaInicio, fechaFin: formFechaFin, horaInicio: formHoraInicio, horaFin: formHoraFin });
    if (errHoras) {
      setFormError(errHoras);
      return;
    }
    const elegido = vehiculos.find(v => v.id === formVehiculoId);
    if (estaNoDisponible(elegido)) {
      setFormError(`Este vehículo está marcado como ${textoNoDisponible(elegido!)}. Elige otro o ponlo disponible en su ficha (Vehículos).`);
      return;
    }
    setFormError('');

    const overlaps = reservasSolapadas(reservas, formVehiculoId, formFechaInicio, formFechaFin);

    if (overlaps.length > 0) {
      setConfirmOverlap({ isOpen: true, pendingReserva: buildReserva() });
      return;
    }

    void finalizarReserva(buildReserva());
  };

  const cerrarModal = () => {
    setIsAddingOpen(false);
    setSolicitudActiva(null);
    setClienteNuevo(null);
    setFormError('');
  };

  const finalizarReserva = async (reserva: Reserva) => {
    if (!solicitudActiva) {
      onAddReserva(reserva);
      cerrarModal();
      return;
    }
    setGuardando(true);
    try {
      await onConvertirSolicitud(solicitudActiva, reserva, clienteNuevo && reserva.clienteId === clienteNuevo.id ? clienteNuevo : null);
      cerrarModal();
    } catch (err) {
      console.error('Error asignando solicitud de la web', err);
      setFormError('No se pudo guardar la reserva. Revisa la conexión e inténtalo de nuevo.');
    } finally {
      setGuardando(false);
    }
  };

  const handleOverlapConfirm = () => {
    if (confirmOverlap.pendingReserva) void finalizarReserva(confirmOverlap.pendingReserva);
    setConfirmOverlap({ isOpen: false, pendingReserva: null });
  };

  // Abre el modal de reserva con los datos del pedido de la web ya rellenados.
  const handleOpenAsignar = (sol: SolicitudReserva) => {
    const email = sol.clienteEmail.trim().toLowerCase();
    const tel = soloDigitos(sol.clienteTelefono);
    const existente = (sol.clienteId ? clientes.find(c => c.id === sol.clienteId) : undefined)
      ?? clientes.find(c => (email && c.correo.trim().toLowerCase() === email))
      ?? clientes.find(c => tel.length >= 7 && soloDigitos(c.telefono) === tel);

    let nuevo: Cliente | null = null;
    if (!existente) {
      nuevo = {
        id: genId('cli'),
        nombre: sol.clienteNombre,
        apellidos: sol.clienteApellidos,
        nifNiePasaporte: sol.clienteDocumento ?? '',
        correo: sol.clienteEmail,
        telefono: sol.clienteTelefono,
        direccion: sol.clienteDireccion ?? '',
        ciudad: sol.clienteCiudad,
        pais: nombrePais(sol.clientePais),
        esClienteAlquiler: true,
        interacciones: [],
        fechaRegistro: new Date().toISOString().split('T')[0],
        vehiculosAsociados: [],
      };
    }

    const ini = soloFecha(sol.fechaRecogida) || new Date().toISOString().split('T')[0];
    const fin = soloFecha(sol.fechaDevolucion) || ini;
    // Primer coche del modelo pedido que esté libre en esas fechas.
    const compatibles = vehiculosCompatibles(sol, vehiculos);
    const libre = compatibles.find(v => !v.noDisponible && reservasSolapadas(reservas, v.id, ini, fin).length === 0);

    setSolicitudActiva(sol);
    setClienteNuevo(nuevo);
    setFormVehiculoId(libre?.id ?? '');
    setFormFianza(fianzaSugerida(libre));
    setFormClienteId(existente?.id ?? nuevo!.id);
    setFormFechaInicio(ini);
    setFormFechaFin(fin);
    // La web ya trae la hora de recogida y de devolución del pedido.
    setFormHoraInicio(soloHora(sol.fechaRecogida));
    setFormHoraFin(soloHora(sol.fechaDevolucion));
    setFormLugarRecogida(sol.lugarRecogida ?? '');
    setFormLugarDevolucion(sol.lugarDevolucion ?? '');
    setFormTemporada('media');
    setFormPrecioFijo('');
    setFormMetodoPago('');
    setFormSeguro(incluyeCobertura(sol.extras));
    setFormError('');
    setIsAddingOpen(true);
  };

  const handleGuardarMovimiento = (m: MovimientoVehiculo) => {
    if (!movimientoModal) return;
    onUpdateReserva({ ...movimientoModal.reserva, [movimientoModal.tipo]: m });
    setMovimientoModal(null);
  };

  const handleStatusChange = (resId: string, nuevoEstado: Reserva['estado']) => {
    const res = reservas.find(r => r.id === resId);
    if (res) {
      onUpdateReserva({
        ...res,
        estado: nuevoEstado
      });
      if (selectedReserva?.id === resId) {
        setSelectedReserva({ ...res, estado: nuevoEstado });
      }
    }
  };

  // Al elegir otra reserva se descarta una edición de horas a medias.
  useEffect(() => { setEditandoFechas(null); setEditandoFianza(null); setEditandoLugares(null); setAvisoDias(null); setEditandoComplementos(null); setAvisoComplementos(null); setCambiandoVehiculo(null); setAvisoVehiculo(null); setEditandoPrecio(null); setAvisoPrecio(null); setEditandoTarjeta(null); }, [selectedReserva?.id]);

  const handleGuardarFianza = () => {
    if (!selectedReserva || !editandoFianza) return;
    const valor = parseFianza(editandoFianza.valor);
    if (valor === null) { setEditandoFianza({ ...editandoFianza, error: 'Indica un importe válido (0 si no hay fianza).' }); return; }
    const actualizada = { ...selectedReserva, fianza: valor };
    onUpdateReserva(actualizada);
    setSelectedReserva(actualizada);
    setEditandoFianza(null);
  };

  const abrirEdicionFechas = (res: Reserva) =>
    setEditandoFechas({ fechaInicio: res.fechaInicio, fechaFin: res.fechaFin, horaInicio: res.horaInicio ?? '', horaFin: res.horaFin ?? '', valor: null, error: '' });

  // Ampliar, acortar o mover un alquiler: fechas y horas nuevas, con el total recalculado (o el que se confirme). El contrato se genera
  // siempre con los datos de la reserva, así que se actualiza solo; si ya estaba firmado, hay que volver a firmarlo.
  const handleGuardarFechas = () => {
    if (!selectedReserva || !editandoFechas) return;
    const permiso = puedeCambiarFechas(selectedReserva);
    if (!permiso.ok) { setEditandoFechas({ ...editandoFechas, error: permiso.motivo }); return; }
    const r = aplicarCambioFechas(selectedReserva, reservas, editandoFechas, permiso.inicioBloqueado);
    if (!r.ok) { setEditandoFechas({ ...editandoFechas, error: r.error }); return; }
    if (r.sinCambios && (r.cambios.totalCobrado === selectedReserva.totalCobrado) && (r.cambios.precioFijo ?? null) === (selectedReserva.precioFijo ?? null)) { setEditandoFechas(null); return; }
    // Si se amplía, lo que valía antes queda como «inicial» y los días nuevos con su importe, aparte.
    const ampliacion = ampliacionTrasCambio(selectedReserva.ampliacion, {
      diasAntes: r.diasAntes, diasDespues: r.diasDespues, totalAntes: selectedReserva.totalCobrado, totalDespues: r.cambios.totalCobrado, fechaFinNueva: r.cambios.fechaFin,
      modo: r.extension?.modo, precioDia: r.extension?.precioDia,
    });
    const actualizada = { ...selectedReserva, ...r.cambios, ampliacion };
    onUpdateReserva(actualizada);
    setSelectedReserva(actualizada);
    setEditandoFechas(null);
    const accion = r.diasDespues > r.diasAntes ? 'ampliado' : r.diasDespues < r.diasAntes ? 'acortado' : 'modificado';
    const firmada = firmasVigentes[selectedReserva.id]
      ? ' El contrato ya estaba firmado: ábrelo («Generar e Imprimir Contrato»), anula la firma y vuelve a firmar con las fechas nuevas.'
      : ' El contrato ya recoge las fechas nuevas.';
    setAvisoDias(`Alquiler ${accion}: del ${formatDate(actualizada.fechaInicio)} al ${formatDate(actualizada.fechaFin)} (${r.diasDespues} ${r.diasDespues === 1 ? 'día' : 'días'}, antes ${r.diasAntes}). Total: ${fmt2(actualizada.totalCobrado)} €.${firmada}`);
  };

  const handleGuardarComplementos = () => {
    if (!selectedReserva || !editandoComplementos) return;
    const dias = diasAlquiler(selectedReserva.fechaInicio, selectedReserva.fechaFin, selectedReserva.horaInicio, selectedReserva.horaFin);
    const r = aplicarFilasEditor(selectedReserva, editandoComplementos, dias);
    const actualizada = { ...selectedReserva, extras: r.extras, totalCobrado: r.total, ampliacion: ajustarBaseAmpliacion(selectedReserva.ampliacion, r.total - selectedReserva.totalCobrado) };
    onUpdateReserva(actualizada);
    setSelectedReserva(actualizada);
    setEditandoComplementos(null);
    setAvisoComplementos(r.cambio === 0 ? null : `Complementos actualizados: el total pasa a ${fmt2(r.total)} € (${r.cambio > 0 ? '+' : '−'}${fmt2(Math.abs(r.cambio))} €).`);
  };

  const handleCambiarVehiculo = () => {
    if (!selectedReserva || !cambiandoVehiculo?.id) return;
    const nuevo = vehiculos.find(v => v.id === cambiandoVehiculo.id);
    if (!nuevo || nuevo.id === selectedReserva.vehiculoId) return;
    if (estaNoDisponible(nuevo)) {
      setCambiandoVehiculo({ ...cambiandoVehiculo, error: `Ese coche está marcado como no disponible${nuevo.noDisponibleMotivo ? ` (${nuevo.noDisponibleMotivo})` : ''}. Elige otro.` });
      return;
    }
    const ocupa = reservaQueOcupa(reservas, selectedReserva, nuevo.id);
    if (ocupa) {
      const cli = clientes.find(c => c.id === ocupa.clienteId);
      setCambiandoVehiculo({ ...cambiandoVehiculo, error: `Ese coche ya tiene otra reserva en esas fechas (${cli ? `${cli.nombre} ${cli.apellidos}` : 'otro cliente'}, ${formatDate(ocupa.fechaInicio)} → ${formatDate(ocupa.fechaFin)}). Elige otro o anula esa reserva.` });
      return;
    }
    const antes = vehiculos.find(v => v.id === selectedReserva.vehiculoId);
    const actualizada = { ...selectedReserva, vehiculoId: nuevo.id };
    onUpdateReserva(actualizada);
    setSelectedReserva(actualizada);
    setCambiandoVehiculo(null);
    setAvisoVehiculo(`Vehículo cambiado${antes ? ` de ${antes.marca} ${antes.modelo} (${antes.matricula})` : ''} a ${nuevo.marca} ${nuevo.modelo} (${nuevo.matricula}).`);
  };

  const handleGuardarPrecio = () => {
    if (!selectedReserva || !editandoPrecio) return;
    const dias = diasAlquiler(selectedReserva.fechaInicio, selectedReserva.fechaFin, selectedReserva.horaInicio, selectedReserva.horaFin);
    const r = aplicarPrecio(selectedReserva, editandoPrecio.modo, editandoPrecio.valor, dias);
    if (!r.ok) { setEditandoPrecio({ ...editandoPrecio, error: r.error }); return; }
    const actualizada = { ...selectedReserva, tarifaDiaria: r.tarifaDiaria, precioFijo: r.precioFijo, totalCobrado: r.totalCobrado, ampliacion: ajustarBaseAmpliacion(selectedReserva.ampliacion, r.totalCobrado - selectedReserva.totalCobrado) };
    onUpdateReserva(actualizada);
    setSelectedReserva(actualizada);
    setEditandoPrecio(null);
    setAvisoPrecio(r.totalCobrado === selectedReserva.totalCobrado && r.precioFijo === (selectedReserva.precioFijo ?? null)
      ? null
      : `Precio actualizado: ${r.precioFijo != null ? `precio cerrado ${fmt2(r.precioFijo)} €` : `tarifa ${fmt2(r.tarifaDiaria)} €/día`}. El total pasa a ${fmt2(r.totalCobrado)} €.`);
  };

  const handleGuardarLugares = () => {
    if (!selectedReserva || !editandoLugares) return;
    const actualizada = {
      ...selectedReserva,
      lugarRecogida: editandoLugares.recogida.trim() || undefined,
      lugarDevolucion: editandoLugares.devolucion.trim() || undefined,
    };
    onUpdateReserva(actualizada);
    setSelectedReserva(actualizada);
    setEditandoLugares(null);
  };

  const handleExportCsv = () => {
    const headers = ['ID', 'Vehículo', 'Matrícula', 'Cliente', 'Fecha Inicio', 'Hora entrega', 'Fecha Fin', 'Hora devolución', 'Días', 'Tarifa/día (€)', 'Seguro', 'Total (€)', 'Estado', 'Método de pago', 'Complementos'];
    const rows = reservas.map(res => {
      const veh = vehiculos.find(v => v.id === res.vehiculoId);
      const cli = clientes.find(c => c.id === res.clienteId);
      const days = calculateDays(res.fechaInicio, res.fechaFin, res.horaInicio, res.horaFin);
      return [
        res.id,
        veh ? `${veh.marca} ${veh.modelo}` : res.vehiculoId,
        veh?.matricula ?? '',
        cli ? `${cli.nombre} ${cli.apellidos}` : res.clienteId,
        res.fechaInicio,
        res.horaInicio ?? '',
        res.fechaFin,
        res.horaFin ?? '',
        String(days),
        String(res.tarifaDiaria),
        res.incluyeSeguroTodoRiesgo ? 'Sí' : 'No',
        String(res.totalCobrado),
        res.estado,
        etiquetaMetodoPago(res.metodoPago),
        resumenExtras(res.extras)
      ];
    });
    downloadCsv(`${slugify(empresaCfg.nombre)}_alquileres_${new Date().toISOString().slice(0, 10)}.csv`, [headers, ...rows]);
  };


  // Solo vehículos marcados como alquiler
  const vehiculosAlquiler = vehiculos.filter(v => v.esFlotaAlquiler);
  const empresaCfg = getEmpresaConfig();

  // ── Calendar helpers ──────────────────────────────────────────────
  const calYear = Number(ancla.slice(0, 4));
  const calMonth = Number(ancla.slice(5, 7)) - 1;

  // Build grid: 7 cols Mon–Dom (ISO week), padded to fill 6 rows
  const calDays: (Date | null)[] = [];
  const firstOfMonth = new Date(calYear, calMonth, 1);
  const lastOfMonth = new Date(calYear, calMonth + 1, 0);
  const startPad = (firstOfMonth.getDay() + 6) % 7; // Mon=0
  for (let i = 0; i < startPad; i++) calDays.push(null);
  for (let d = 1; d <= lastOfMonth.getDate(); d++) calDays.push(new Date(calYear, calMonth, d));
  while (calDays.length % 7 !== 0) calDays.push(null);

  const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const todayIso = toIso(new Date());

  // El calendario solo muestra reservas activas o futuras: las que ya terminaron
  // (fechaFin anterior a hoy) o están anuladas no se pintan.
  const reservasForDay = (iso: string) =>
    reservas.filter(r => !esHistoricaReserva(r, todayIso) && r.fechaInicio <= iso && finEfectivo(r, todayIso) >= iso);

  // Clasificación para las vistas de la tabla.
  // Histórica = anulada o devuelta (o terminada por fechas sin haberse llegado a entregar).
  // Un coche entregado que aún no ha vuelto sigue activo aunque haya pasado su fecha de fin.
  const esHistorica = (r: Reserva) => esHistoricaReserva(r, todayIso);
  // Activas y próximas: la entrega más cercana primero. Historial: lo más reciente primero.
  const reservasActivas = ordenarProximas(reservas.filter(r => !esHistorica(r)));
  const reservasHistorial = ordenarHistorial(reservas.filter(esHistorica));
  const reservasVista = buscarReservas(reservaView === 'historial' ? reservasHistorial : reservasActivas, { clientes, vehiculos, solicitudes }, busqueda);
  const paginacion = usePaginacion(reservasVista, 'reservas', `${reservaView}|${busqueda}`);
  const pagedReservas = paginacion.items;

  // Etiqueta de estado de una reserva (anulada, por entregar, en curso, retrasada, finalizada…).
  const estadoReserva = (r: Reserva): { label: string; cls: string } => ESTADO_META[estadoDeReserva(r, todayIso)];

  const vehicleColors: Record<string, string> = {};
  const PALETTE = [
    'bg-blue-100 text-blue-800 border-blue-200',
    'bg-violet-100 text-violet-800 border-violet-200',
    'bg-emerald-100 text-emerald-800 border-emerald-200',
    'bg-amber-100 text-amber-800 border-amber-200',
    'bg-rose-100 text-rose-800 border-rose-200',
    'bg-cyan-100 text-cyan-800 border-cyan-200',
    'bg-orange-100 text-orange-800 border-orange-200',
  ];
  // Con decenas de coches una paleta de 7 colores se repetiría sin sentido: los colores
  // se reparten solo entre los vehículos que tienen reservas en lo que se está viendo (mes, semana o día).
  const rango = rangoVisible(ancla, calVista);
  const reservasDelMes = reservas.filter(r =>
    !esHistorica(r) && r.fechaInicio <= rango.fin && finEfectivo(r, todayIso) >= rango.ini);
  const vehiculosDelMes = vehiculosAlquiler
    .filter(v => reservasDelMes.some(r => r.vehiculoId === v.id))
    .sort((a, b) => a.matricula.localeCompare(b.matricula));
  vehiculosDelMes.forEach((v, i) => { vehicleColors[v.id] = PALETTE[i % PALETTE.length]; });
  const VEHICULOS_LEYENDA_INICIAL = 6;
  // ¿Este mes tiene pedidos de la web ya pasados? Se pintan en gris solo para consultar.
  const diasVisibles = calVista === 'mes' ? calDays.filter((d): d is Date => !!d).map(toIso) : calVista === 'semana' ? diasSemana(ancla) : [ancla];
  const hayWebPasadasEnMes = diasVisibles.some(iso => webPasadasDelDia(solicitudes, iso).length > 0);
  const periodoVisible = calVista === 'mes' ? 'este mes' : calVista === 'semana' ? 'esta semana' : 'este día';
  // ─────────────────────────────────────────────────────────────────

  // Bandeja de la web: pedidos sin asignar + reservas ya asignadas cuyo pedido
  // se canceló después en la web (el equipo debe decidir si anularlas aquí).
  const compatiblesIds = new Set(solicitudActiva ? vehiculosCompatibles(solicitudActiva, vehiculos).map(v => v.id) : []);
  const opcionesVehiculo = [...vehiculosAlquiler]
    .sort((a, b) => Number(!!a.noDisponible) - Number(!!b.noDisponible) || Number(compatiblesIds.has(b.id)) - Number(compatiblesIds.has(a.id)))
    .map(v => {
      const ocupado = !!formFechaInicio && !!formFechaFin && reservasSolapadas(reservas, v.id, formFechaInicio, formFechaFin).length > 0;
      return {
        value: v.id,
        label: `${v.marca} ${v.modelo}`,
        sublabel: `Matrícula: ${v.matricula}${compatiblesIds.has(v.id) ? ' · Modelo pedido' : ''}${v.noDisponible ? ` · ${textoNoDisponible(v)}` : ocupado ? ' · Ocupado en esas fechas' : ''}`,
      };
    });
  const opcionesCliente = [
    ...(clienteNuevo ? [{ value: clienteNuevo.id, label: `${clienteNuevo.nombre} ${clienteNuevo.apellidos} (cliente nuevo)`, sublabel: 'Se creará con los datos de la web' }] : []),
    ...clientes.map(c => ({ value: c.id, label: `${c.nombre} ${c.apellidos}`, sublabel: c.nifNiePasaporte })),
  ];

  const solicitudesVisibles = solicitudes
    .filter(sol => {
      if (sol.estadoGestion === 'pendiente') return true;
      if (sol.estadoGestion !== 'convertida' || !canceladaEnWeb(sol)) return false;
      return reservas.find(r => r.id === sol.reservaId)?.estado === 'confirmada';
    })
    .sort((a, b) => {
      const ca = canceladaEnWeb(a) ? 1 : 0, cb = canceladaEnWeb(b) ? 1 : 0;
      if (ca !== cb) return ca - cb;
      return (a.fechaRecogida ?? '9999').localeCompare(b.fechaRecogida ?? '9999');
    });
  const pagWeb = usePaginacion(solicitudesVisibles, 'reservas-web');
  const pendientesWeb = solicitudesVisibles.filter(x => x.estadoGestion === 'pendiente' && !canceladaEnWeb(x)).length;

  const descripcionVehiculoWeb = (sol: SolicitudReserva) => sol.vehiculoNombre || 'Vehículo sin identificar';
  const fechaHoraWeb = (iso?: string | null) =>
    iso ? `${formatDate(soloFecha(iso))}${soloHora(iso) ? ' · ' + soloHora(iso) : ''}` : 'Fecha no reconocida';

  return (
    <div className="space-y-6 text-slate-700" id="rentals-tab-root">

      {/* ── Reservas recibidas por la web ── */}
      {solicitudesVisibles.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden" id="web-requests-panel">
          <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-3 flex-wrap">
            <h2 className="text-sm font-bold text-slate-800 flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-600" />
              Reservas de la web
              {pendientesWeb > 0 && (
                <span className="px-2 py-0.5 bg-rose-500 text-white text-[10px] font-extrabold rounded-full">{pendientesWeb} por asignar</span>
              )}
            </h2>
            <p className="text-[11px] text-slate-400">La web reserva un modelo, no un coche concreto: asigna el vehículo para crear la reserva.</p>
          </div>
          <div className="divide-y divide-slate-50">
            {pagWeb.items.map(sol => {
              const estadoWeb = estadoWebMeta(sol);
              const cancelada = canceladaEnWeb(sol);
              const reservaAsignada = sol.estadoGestion === 'convertida' ? reservas.find(r => r.id === sol.reservaId) : undefined;
              return (
                <div key={sol.id} className={`px-5 py-3.5 flex flex-col lg:flex-row lg:items-center gap-3 ${cancelada ? 'bg-rose-50/30' : ''}`}>
                  <div className="lg:w-1/4 min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">{sol.clienteNombre} {sol.clienteApellidos}</div>
                    <div className="text-[10px] text-slate-400 truncate">{sol.clienteEmail}</div>
                    <div className="text-[10px] text-slate-400">{sol.clienteTelefono}</div>
                  </div>
                  <div className="lg:flex-1 min-w-0 text-xs">
                    <div className="font-bold text-slate-700 flex items-center gap-1.5">
                      <Car className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      <span className="truncate">{descripcionVehiculoWeb(sol)}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {fechaHoraWeb(sol.fechaRecogida)} → {fechaHoraWeb(sol.fechaDevolucion)}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {sol.lugarRecogida ?? '—'}{sol.lugarDevolucion && sol.lugarDevolucion !== sol.lugarRecogida ? ` → ${sol.lugarDevolucion}` : ''}
                      {sol.extras.length > 0 && ` · Extras: ${sol.extras.map(e => e.nombre).join(', ')}`}
                    </div>
                  </div>
                  <div className="lg:w-40 text-left lg:text-right">
                    <div className="font-mono font-extrabold text-sm text-slate-800">{fmt2(sol.total)} €</div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex ${estadoWeb.cls}`}>{estadoWeb.label}</span>
                  </div>
                  <div className="lg:w-56 flex lg:justify-end gap-2 flex-wrap">
                    {sol.estadoGestion === 'pendiente' ? (
                      <>
                        {!cancelada && (
                          <button
                            onClick={() => handleOpenAsignar(sol)}
                            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition cursor-pointer flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" /> Asignar vehículo
                          </button>
                        )}
                        <button
                          onClick={() => setConfirmDescartar(sol)}
                          className="px-3 py-1.5 border border-slate-200 text-slate-500 hover:bg-slate-50 text-xs font-bold rounded-lg transition cursor-pointer"
                        >
                          Descartar
                        </button>
                      </>
                    ) : (
                      <div className="text-[11px] text-rose-600 font-semibold flex items-start gap-1.5 lg:max-w-56">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>
                          Cancelada en la web, pero la reserva sigue activa aquí.
                          {reservaAsignada && (
                            <button onClick={() => setSelectedReserva(reservaAsignada)} className="ml-1 underline cursor-pointer">Ver reserva</button>
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="px-5 pb-3"><Pagination {...pagWeb.props} /></div>
        </div>
      )}

      {/* Visual Calendar Block & List split */}
      <div className="grid grid-cols-1 gap-6">
        
        {/* Reservation Visual Timeline calendar */}
        <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2 font-display">
                <Calendar className="w-5 h-5 text-blue-600" />
                Planificador y Calendario de Disponibilidad
              </h2>
              <p className="text-xs text-slate-400">Ver reservas cruzadas en tiempo real para control de flota</p>
            </div>
            
            <div className="flex gap-2">
            <button
              onClick={handleExportCsv}
              className="px-3 py-2 border border-slate-200 text-slate-600 hover:bg-slate-50 font-medium text-sm rounded-xl transition flex items-center gap-1.5 cursor-pointer"
              title="Exportar reservas a CSV"
            >
              <Download className="w-4 h-4" /> CSV
            </button>
            <button
              onClick={handleOpenAdd}
              id="btn-add-reserva"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-xl transition flex items-center gap-1.5 focus:outline-none cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Nueva Reserva
            </button>
            </div>
          </div>

          {vehiculosAlquiler.some(v => v.noDisponible) && (
            <div data-testid="flota-no-disponible" className="flex flex-wrap items-center gap-1.5 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
              <span className="font-bold">No disponibles:</span>
              {vehiculosAlquiler.filter(v => v.noDisponible).map(v => (
                <span key={v.id} className="rounded-full border border-rose-200 bg-white px-2 py-0.5 font-semibold">
                  {v.marca} {v.modelo} · {v.matricula}{v.noDisponibleMotivo ? ` — ${v.noDisponibleMotivo}` : ''}
                </span>
              ))}
            </div>
          )}

          {/* ── Monthly Calendar ── */}
          <div className="border border-slate-100 rounded-xl overflow-hidden">
            {/* Nav header */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-slate-50 border-b border-slate-100">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setAncla(moverAncla(ancla, calVista, -1))}
                  title={calVista === 'mes' ? 'Mes anterior' : calVista === 'semana' ? 'Semana anterior' : 'Día anterior'}
                  className="p-1.5 hover:bg-slate-200 rounded-lg transition text-slate-500 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setAncla(moverAncla(ancla, calVista, 1))}
                  title={calVista === 'mes' ? 'Mes siguiente' : calVista === 'semana' ? 'Semana siguiente' : 'Día siguiente'}
                  className="p-1.5 hover:bg-slate-200 rounded-lg transition text-slate-500 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button" data-testid="calendario-hoy" onClick={() => setAncla(todayIso)}
                  className="ml-1 px-2 py-1 text-[11px] font-bold text-slate-500 border border-slate-200 rounded-lg bg-white hover:bg-slate-100 cursor-pointer"
                >Hoy</button>
              </div>
              <span data-testid="calendario-titulo" className="text-sm font-bold text-slate-700 order-last sm:order-none w-full sm:w-auto text-center">
                {etiquetaRango(ancla, calVista)}
              </span>
              <div role="group" aria-label="Vista del calendario" className="flex rounded-lg border border-slate-200 bg-white p-0.5">
                {([['mes', 'Mes'], ['semana', 'Semana'], ['dia', 'Día']] as const).map(([v, etiqueta]) => (
                  <button
                    key={v} type="button" data-testid={`vista-${v}-boton`} aria-pressed={calVista === v}
                    onClick={() => { if (v !== calVista) { setAncla(anclaAlCambiarVista(ancla, calVista, todayIso)); setCalVista(v); } }}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition cursor-pointer ${calVista === v ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}
                  >{etiqueta}</button>
                ))}
              </div>
            </div>

            {calVista !== 'mes' && (
              <VistaSemanaDia
                vista={calVista}
                dias={calVista === 'semana' ? diasSemana(ancla) : [ancla]}
                hoy={todayIso}
                reservasDelDia={reservasForDay}
                webPasadasDelDia={iso => webPasadasDelDia(solicitudes, iso)}
                clientes={clientes}
                vehiculos={vehiculosAlquiler}
                colorDe={id => vehicleColors[id] ?? PALETTE[0]}
                onSeleccionar={setSelectedReserva}
                onWeb={(iso, pedidos) => setWebDiaModal({ iso, pedidos })}
              />
            )}

            {calVista === 'mes' && (<>
            {/* Day-of-week headers */}
            <div className="grid grid-cols-7 border-b border-slate-100">
              {['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d => (
                <div key={d} className="py-2 text-center text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  {d}
                </div>
              ))}
            </div>

            {/* Day cells */}
            <div className="grid grid-cols-7">
              {calDays.map((day, idx) => {
                if (!day) {
                  return <div key={`pad-${idx}`} className="min-h-[72px] bg-slate-50/40 border-b border-r border-slate-50" />;
                }
                const iso = toIso(day);
                const isToday = iso === todayIso;
                const isPast = iso < todayIso;
                const dayReservations = reservasForDay(iso);
                const visible = dayReservations.slice(0, 2);
                const overflow = dayReservations.length - 2;
                const webPasadas = webPasadasDelDia(solicitudes, iso);

                return (
                  <div
                    key={iso}
                    className={`min-h-[72px] p-1.5 border-b border-r border-slate-100 transition ${isPast ? 'bg-slate-50/60' : 'bg-white'}`}
                  >
                    <span className={`text-[11px] font-bold mb-1 block w-5 h-5 flex items-center justify-center rounded-full ${
                      isToday ? 'bg-blue-600 text-white' : isPast ? 'text-slate-300' : 'text-slate-600'
                    }`}>
                      {day.getDate()}
                    </span>
                    <div className="space-y-0.5">
                      {visible.map(res => {
                        const cli = clientes.find(c => c.id === res.clienteId);
                        const colorClass = vehicleColors[res.vehiculoId] ?? PALETTE[0];
                        const isStart = res.fechaInicio === iso;
                        return (
                          <div
                            key={res.id}
                            onClick={() => setSelectedReserva(res)}
                            title={`${cli?.nombre ?? 'Cliente'} · ${fechaConHora(res.fechaInicio, res.horaInicio, formatDate)} → ${fechaConHora(res.fechaFin, res.horaFin, formatDate)}`}
                            className={`text-[9px] font-bold px-1 py-0.5 rounded border cursor-pointer hover:opacity-80 transition truncate ${colorClass}`}
                          >
                            {isStart ? '▶ ' : ''}{cli?.nombre ?? '···'}
                          </div>
                        );
                      })}
                      {overflow > 0 && (
                        <button
                          onClick={(e) => { e.stopPropagation(); setDayModal({ iso, reservations: dayReservations }); }}
                          className="text-[9px] text-blue-500 font-semibold pl-1 hover:text-blue-700 hover:underline cursor-pointer"
                        >+{overflow} más</button>
                      )}
                      {webPasadas.length > 0 && (
                        <button
                          type="button"
                          data-testid="web-pasada"
                          onClick={(e) => { e.stopPropagation(); setWebDiaModal({ iso, pedidos: webPasadas }); }}
                          title={webPasadas.map(s => `Pedido web ${s.referenciaExterna} · ${s.vehiculoNombre} · ${s.clienteNombre} ${s.clienteApellidos}`.trim()).join('\n')}
                          className="w-full text-left text-[9px] font-semibold px-1 py-0.5 rounded border border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200 transition truncate cursor-pointer"
                        >
                          Web · {webPasadas.length === 1 ? (webPasadas[0].clienteNombre || 'pedido') : `${webPasadas.length} pedidos`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            </>)}

            {/* Leyenda: solo los coches con reservas en este mes */}
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-100">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-2">
                  Vehículos con reservas {periodoVisible}
                  <span className="px-1.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-500 normal-case tracking-normal">
                    {vehiculosDelMes.length} de {vehiculosAlquiler.length}
                  </span>
                </span>
                {vehiculosDelMes.length > VEHICULOS_LEYENDA_INICIAL && (
                  <button
                    type="button"
                    onClick={() => setLeyendaAbierta(v => !v)}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    {leyendaAbierta ? 'Ver menos' : `Ver los ${vehiculosDelMes.length}`}
                  </button>
                )}
              </div>
              {vehiculosDelMes.length === 0 ? (
                <p className="text-[11px] text-slate-400 mt-2">
                  {vehiculosAlquiler.length === 0 ? 'Sin vehículos de alquiler registrados.' : `Ningún vehículo tiene reservas ${periodoVisible}.`}
                </p>
              ) : (
                <div className={`mt-2 flex flex-wrap gap-1.5 ${leyendaAbierta ? 'max-h-40 overflow-y-auto pr-1' : ''}`}>
                  {(leyendaAbierta ? vehiculosDelMes : vehiculosDelMes.slice(0, VEHICULOS_LEYENDA_INICIAL)).map(v => (
                    <span key={v.id} title={`${v.marca} ${v.modelo}`} className={`inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-1 rounded-full border ${vehicleColors[v.id] ?? PALETTE[0]}`}>
                      <span className="font-mono font-bold">{v.matricula}</span>
                      <span className="opacity-80">{v.marca} {v.modelo}</span>
                    </span>
                  ))}
                </div>
              )}
              {hayWebPasadasEnMes && (
                <p className="mt-2 text-[10px] text-slate-400 flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded border border-slate-200 bg-slate-100" />
                  Pedidos de la web ya pasados: púlsalos para ver el detalle (solo consulta).
                </p>
              )}
            </div>
          </div>

          {/* Day detail modal */}
          <AnimatePresence>
            {dayModal && (
              <ModalShell
                titulo={`Reservas del ${formatDate(dayModal.iso)}`}
                icono={<Calendar className="w-5 h-5 text-blue-600" />}
                onClose={() => setDayModal(null)}
                ancho="max-w-sm"
              >
                <div className="divide-y divide-slate-50">
                  {dayModal.reservations.map(res => {
                    const veh = vehiculosAlquiler.find(v => v.id === res.vehiculoId);
                    const cli = clientes.find(c => c.id === res.clienteId);
                    const colorClass = vehicleColors[res.vehiculoId] ?? PALETTE[0];
                    return (
                      <div
                        key={res.id}
                        onClick={() => { setSelectedReserva(res); setDayModal(null); }}
                        className="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-slate-50 transition"
                      >
                        <span className={`text-[10px] font-bold px-2 py-1 rounded border ${colorClass}`}>
                          {veh?.matricula ?? '···'}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-semibold text-slate-700 truncate">{cli?.nombre} {cli?.apellidos}</div>
                          <div className="text-[10px] text-slate-400">{veh?.marca} {veh?.modelo} · {fechaConHora(res.fechaInicio, res.horaInicio, formatDate)} → {fechaConHora(res.fechaFin, res.horaFin, formatDate)}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </ModalShell>
            )}
          </AnimatePresence>

          {/* Pedidos de la web ya pasados de un día (solo consulta) */}
          <AnimatePresence>
            {webDiaModal && (
              <ModalShell
                id="web-dia-modal"
                titulo={`Pedidos de la web del ${formatDate(webDiaModal.iso)}`}
                icono={<Calendar className="w-5 h-5 text-slate-500" />}
                onClose={() => setWebDiaModal(null)}
                ancho="max-w-md"
              >
                <p className="px-4 pt-3 text-[11px] text-slate-400">
                  Pedidos anteriores a la app o ya cumplidos. No requieren ninguna acción; se muestran solo como referencia.
                </p>
                <div className="divide-y divide-slate-100">
                  {webDiaModal.pedidos.map(s => {
                    const meta = estadoWebMeta(s);
                    const cuando = (f?: string | null) => f ? `${formatDate(soloFecha(f))}${soloHora(f) ? ` ${soloHora(f)}` : ''}` : '—';
                    return (
                      <div key={s.id} className="px-4 py-3 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-700">Pedido web #{s.referenciaExterna}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meta.cls}`}>{meta.label}</span>
                        </div>
                        <div className="text-xs font-semibold text-slate-700">{s.vehiculoNombre || 'Vehículo sin indicar'}</div>
                        <div className="text-[11px] text-slate-500">
                          {s.clienteNombre} {s.clienteApellidos}{s.clienteTelefono ? ` · ${s.clienteTelefono}` : ''}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {cuando(s.fechaRecogida)} → {cuando(s.fechaDevolucion)}
                        </div>
                        {(s.lugarRecogida || s.lugarDevolucion) && (
                          <div className="text-[11px] text-slate-400">
                            {s.lugarRecogida ?? '—'}{s.lugarDevolucion && s.lugarDevolucion !== s.lugarRecogida ? ` → ${s.lugarDevolucion}` : ''}
                          </div>
                        )}
                        <div className="text-[11px] font-semibold text-slate-600">
                          {formatEuros(s.total)}{s.metodoPago ? ` · ${s.metodoPago}` : ''}{s.pagado ? ' · pagado' : ''}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </ModalShell>
            )}
          </AnimatePresence>

          {/* Grid list of reservations */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 border-b border-slate-50 pb-2 flex-wrap">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-widest">
                {reservaView === 'historial' ? 'Historial de Reservas' : 'Reservas Activas y Próximas'}
                <span className="block normal-case tracking-normal font-medium text-[11px] text-slate-400 mt-0.5">Pulsa una reserva de la tabla o del calendario para gestionarla.</span>
              </h3>
              <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => { setReservaView('activas'); paginacion.setPage(1); }}
                  className={`px-3 py-1.5 transition cursor-pointer ${reservaView === 'activas' ? 'bg-blue-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}
                >
                  Activas y próximas ({reservasActivas.length})
                </button>
                <button
                  type="button"
                  onClick={() => { setReservaView('historial'); paginacion.setPage(1); }}
                  className={`px-3 py-1.5 transition cursor-pointer border-l border-slate-200 ${reservaView === 'historial' ? 'bg-blue-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}
                >
                  Historial ({reservasHistorial.length})
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <input
                type="search"
                aria-label="Buscar reservas"
                placeholder="Buscar por cliente, matrícula, nº de reserva o pedido web..."
                value={busqueda}
                onChange={e => setBusqueda(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50 focus:bg-white transition font-sans"
              />
            </div>
            {busqueda.trim() && (
              <p className="text-[11px] text-slate-500 font-semibold" data-testid="resultados-busqueda">
                {reservasVista.length} {reservasVista.length === 1 ? 'reserva encontrada' : 'reservas encontradas'} en {reservaView === 'historial' ? 'el historial' : 'activas y próximas'}
              </p>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs table-auto border-collapse">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-400 font-semibold uppercase tracking-wider">
                    <th className="py-2.5 px-2">ID</th>
                    <th className="py-2.5 px-2">Vehículo</th>
                    <th className="py-2.5 px-2">Cliente</th>
                    <th className="py-2.5 px-2">Fechas Alquiler</th>
                    <th className="py-2.5 px-2">Método de pago</th>
                    <th className="py-2.5 px-2 text-right font-medium">Finanzas</th>
                    <th className="py-2.5 px-2 text-right">Estado / Contratos</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {reservasVista.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center">
                        <Calendar className="w-8 h-8 text-slate-200 mx-auto mb-2" />
                        <p className="text-xs font-semibold text-slate-400">
                          {busqueda.trim()
                            ? `Ninguna reserva de esta lista coincide con «${busqueda.trim()}».${reservaView === 'activas' ? ' Prueba en el Historial.' : ' Prueba en Activas y próximas.'}`
                            : reservaView === 'historial'
                            ? 'No hay reservas finalizadas ni anuladas todavía.'
                            : 'No hay reservas activas ni próximas. Pulse «Nueva Reserva» para crear una.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    pagedReservas.map(res => {
                      const veh = vehiculos.find(v => v.id === res.vehiculoId);
                      const cli = clientes.find(c => c.id === res.clienteId);
                      return (
                        <tr 
                          key={res.id} 
                          id={`res-row-${res.id}`}
                          className={`hover:bg-slate-50 transition cursor-pointer ${selectedReserva?.id === res.id ? 'bg-indigo-50/20 font-medium' : ''}`}
                          onClick={() => setSelectedReserva(res)}
                        >
                          <td className="py-3 px-2 font-mono text-slate-400">
                            {res.id.slice(-6)}
                          </td>
                          <td className="py-3 px-2">
                            {veh ? (
                              <div>
                                <span className="font-bold text-slate-800">{veh.marca} {veh.modelo}</span>
                                <span className="block text-[10px] font-mono text-slate-500">{veh.matricula}</span>
                              </div>
                            ) : (
                              <span className="text-rose-500 italic">Vehículo no disponible</span>
                            )}
                          </td>
                          <td className="py-3 px-2">
                            {cli ? (
                              <div>
                                <span className="font-semibold text-slate-700">{cli.nombre} {cli.apellidos}</span>
                                <span className="block text-[10px] font-mono text-slate-500">{cli.nifNiePasaporte}</span>
                              </div>
                            ) : (
                              <span className="text-slate-400 italic">Eliminado</span>
                            )}
                          </td>
                          <td className="py-3 px-2 whitespace-nowrap">
                            <span className="font-bold text-slate-600 block">{formatDate(res.fechaInicio)} al {formatDate(res.fechaFin)}</span>
                            {(res.horaInicio || res.horaFin) && (
                              <span className="text-[10px] text-slate-500 font-semibold block">Entrega {res.horaInicio ?? '—'} · Devolución {res.horaFin ?? '—'}</span>
                            )}
                            <span className="text-[10px] text-slate-400 font-medium">{calculateDays(res.fechaInicio, res.fechaFin, res.horaInicio, res.horaFin)} días de contrato</span>
                          </td>
                          <td className="py-3 px-2 whitespace-nowrap" data-testid="metodo-pago-fila">
                            {etiquetaMetodoPago(res.metodoPago)
                              ? <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${ESTILO_METODO_PAGO[metodoPagoValido(res.metodoPago)!]}`}>{etiquetaMetodoPago(res.metodoPago)}</span>
                              : <span className="text-slate-300" title="Sin indicar">—</span>}
                          </td>
                          <td className="py-3 px-2 text-right">
                            <span className="font-mono font-extrabold text-slate-800 block text-xs">{fmt2(res.totalCobrado)} €</span>
                            <span className="text-[9px] text-slate-400">{res.precioFijo != null ? 'precio cerrado' : `${fmt2(res.tarifaDiaria)}€/día`} {res.incluyeSeguroTodoRiesgo && '+ todo riesgo'}</span>
                          </td>
                          <td className="py-3 px-2 text-right space-x-1" onClick={e => e.stopPropagation()}>
                            {(() => {
                              const e = estadoReserva(res);
                              return <span className={`px-2 py-1 rounded text-[10px] font-bold inline-flex ${e.cls}`}>{e.label}</span>;
                            })()}
                            {res.ampliacion && res.ampliacion.extras.length > 0 && (() => {
                              const diasExtra = res.ampliacion.extras.reduce((n, x) => n + x.dias, 0);
                              return (
                                <span data-testid="etiqueta-extras" title={`Se ampliaron ${diasExtra} ${diasExtra === 1 ? 'día' : 'días'}: ${fmt2(res.ampliacion.totalBase)} € la reserva inicial + ${fmt2(res.totalCobrado - res.ampliacion.totalBase)} € de extras`}
                                  className="px-2 py-1 rounded text-[10px] font-extrabold uppercase tracking-wide inline-flex bg-amber-100 text-amber-800">
                                  Extras
                                </span>
                              );
                            })()}
                            {firmasVigentes[res.id] && (
                              <span title={`Contrato firmado el ${formatDate(firmasVigentes[res.id].slice(0, 10))}`}
                                className="px-2 py-1 rounded text-[10px] font-bold inline-flex items-center gap-0.5 bg-emerald-50 text-emerald-700">
                                <Check className="w-3 h-3" /> Firmado
                              </span>
                            )}
                            <button
                              onClick={() => setViewingContract(res)}
                              title="Ver contrato"
                              className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[10px] font-bold transition flex items-center gap-0.5 inline-flex"
                            >
                              <FileText className="w-3 h-3 text-blue-600" /> Contrato
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <Pagination {...paginacion.props} />
          </div>
        </div>

        {/* Ficha de la reserva: ventana ancha de dos columnas (la reserva a la izquierda, el dinero a la derecha, las acciones abajo) */}
        <AnimatePresence>
          {selectedReserva && (
            <ModalShell
              id={`res-detail-${selectedReserva.id}`}
              ancho="max-w-5xl"
              icono={<FileText className="w-5 h-5 text-blue-600" />}
              titulo={<span>Gestión de Reserva <span className="text-slate-400 font-bold">· Contrato #{selectedReserva.id.slice(-6)}</span></span>}
              onClose={() => setSelectedReserva(null)}
              cerrarConEscape={!hayModalEncima && !hayEdicionAbierta}
              cerrarAlPulsarFuera={!hayModalEncima && !hayEdicionAbierta}
            >
              <div className="p-6 space-y-6 text-slate-700">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start text-xs">
                  <div className="space-y-3.5" data-testid="ficha-columna-reserva">
                    {/* Vehicle */}
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex gap-2.5 items-center">
                      <Car className="w-5 h-5 text-blue-600" />
                      <div>
                        <span className="text-[9px] text-slate-400 font-bold block uppercase">Vehículo Alquilado</span>
                        {(() => {
                          const v = vehiculos.find(veh => veh.id === selectedReserva.vehiculoId);
                          return v ? (
                            <span className="font-bold text-slate-800">{v.marca} {v.modelo} ({v.matricula})</span>
                          ) : (
                            <span className="text-rose-600 italic">No disponible</span>
                          );
                        })()}
                      </div>
                    </div>
                    {(() => {
                      const v = vehiculos.find(x => x.id === selectedReserva.vehiculoId);
                      if (!estaNoDisponible(v) || esHistoricaReserva(selectedReserva, todayIso)) return null;
                      return (
                        <p role="alert" data-testid="reserva-no-disponible" className="-mt-1.5 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700">
                          Este coche está marcado como {textoNoDisponible(v!).replace('No disponible', 'no disponible')}.{puedeCambiarVehiculo(selectedReserva).ok ? ' Cámbialo antes de la entrega.' : ''}
                        </p>
                      );
                    })()}
                    {(() => {
                      const puede = puedeCambiarVehiculo(selectedReserva);
                      if (!puede.ok) return selectedReserva.estado === 'cancelada' ? null : (
                        <p data-testid="sin-cambio-vehiculo" className="-mt-1.5 text-[10px] text-slate-400">No se puede cambiar el vehículo. {puede.motivo}</p>
                      );
                      if (!cambiandoVehiculo) return (
                        <>
                          {avisoVehiculo && <p role="status" data-testid="aviso-vehiculo" className="-mt-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">{avisoVehiculo}</p>}
                          <button type="button" data-testid="cambiar-vehiculo" onClick={() => { setAvisoVehiculo(null); setCambiandoVehiculo({ id: '', error: '' }); }}
                            className="-mt-1.5 w-full cursor-pointer rounded-lg border border-slate-200 bg-white py-1.5 text-[11px] font-bold text-blue-700 transition hover:bg-blue-50">
                            Cambiar vehículo
                          </button>
                        </>
                      );
                      const nuevo = vehiculos.find(v => v.id === cambiandoVehiculo.id);
                      return (
                        <CambioVehiculo
                          opciones={vehiculosAlquiler.filter(v => v.id !== selectedReserva.vehiculoId).map(v => ({
                            value: v.id, label: `${v.marca} ${v.modelo}`,
                            sublabel: `Matrícula: ${v.matricula}${v.noDisponible ? ` · ${textoNoDisponible(v)}` : reservaQueOcupa(reservas, selectedReserva, v.id) ? ' · Ocupado en esas fechas' : ''}`,
                          }))}
                          valor={cambiandoVehiculo.id}
                          avisos={nuevo ? avisosCambioVehiculo(selectedReserva, nuevo) : []}
                          error={cambiandoVehiculo.error}
                          firmada={!!firmasVigentes[selectedReserva.id]}
                          onCambiar={id => setCambiandoVehiculo({ id, error: '' })}
                          onGuardar={handleCambiarVehiculo}
                          onCancelar={() => setCambiandoVehiculo(null)}
                        />
                      );
                    })()}

                    {/* Cliente */}
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 flex gap-2.5 items-center">
                      <User className="w-5 h-5 text-blue-600" />
                      <div>
                        <span className="text-[9px] text-slate-400 font-bold block uppercase">Cliente Signatario</span>
                        {(() => {
                          const c = clientes.find(cli => cli.id === selectedReserva.clienteId);
                          return c ? (
                            <span className="font-bold text-slate-800">{c.nombre} {c.apellidos} ({c.nifNiePasaporte})</span>
                          ) : (
                            <span className="text-rose-600 italic">Desasociado</span>
                          );
                        })()}
                      </div>
                    </div>

                    {onUpdateCliente && (() => {
                      const c = clientes.find(cli => cli.id === selectedReserva.clienteId);
                      return c ? <TarjetaReserva key={selectedReserva.id} cliente={c} edicion={editandoTarjeta} onEdicion={setEditandoTarjeta} onGuardar={onUpdateCliente} /> : null;
                    })()}

                    {/* Dates & Times */}
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-100 space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Entrega al cliente:</span>
                        <strong className="font-bold text-slate-700 text-right">
                          {fechaConHora(selectedReserva.fechaInicio, selectedReserva.horaInicio, formatDate)}
                          {!selectedReserva.horaInicio && <span className="ml-1.5 text-[10px] font-semibold text-amber-600">sin hora</span>}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Devolución del vehículo:</span>
                        <strong className="font-bold text-slate-700 text-right">
                          {fechaConHora(selectedReserva.fechaFin, selectedReserva.horaFin, formatDate)}
                          {!selectedReserva.horaFin && <span className="ml-1.5 text-[10px] font-semibold text-amber-600">sin hora</span>}
                        </strong>
                      </div>
                      {(() => {
                        const permiso = puedeCambiarFechas(selectedReserva);
                        if (!permiso.ok) return selectedReserva.estado === 'cancelada' ? null : (
                          <p data-testid="sin-cambio-fechas" className="mt-1 text-[10px] text-slate-400">No se pueden cambiar las fechas. {permiso.motivo}</p>
                        );
                        if (editandoFechas) return (
                          <EditorFechas
                            reserva={selectedReserva} borrador={editandoFechas} inicioBloqueado={permiso.inicioBloqueado}
                            firmada={!!firmasVigentes[selectedReserva.id]} error={editandoFechas.error}
                            onCambiar={c => setEditandoFechas({ ...editandoFechas, ...c, error: '' })}
                            onGuardar={handleGuardarFechas} onCancelar={() => setEditandoFechas(null)}
                          />
                        );
                        const sinHoras = !selectedReserva.horaInicio || !selectedReserva.horaFin;
                        return (
                          <button type="button" data-testid="cambiar-fechas" onClick={() => { setAvisoDias(null); abrirEdicionFechas(selectedReserva); }}
                            className={`w-full mt-1 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${sinHoras ? 'bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100' : 'bg-white text-blue-700 border border-slate-200 hover:bg-blue-50'}`}>
                            {sinHoras ? 'Indicar la hora de entrega y de devolución' : selectedReserva.entrega ? 'Ampliar o acortar el alquiler (cambiar fechas y horas)' : 'Cambiar las fechas y las horas'}
                          </button>
                        );
                      })()}
                      {(() => {
                        const lugares = lugaresReserva(selectedReserva, solicitudes.find(s => s.reservaId === selectedReserva.id));
                        return (
                          <div className="border-t border-slate-100/50 pt-1.5 space-y-1.5" data-testid="lugares-ficha">
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-400">Lugar de entrega:</span>
                              <strong className="font-bold text-slate-700 text-right">{lugares.recogida || <span className="text-[10px] font-semibold text-amber-600">sin indicar</span>}</strong>
                            </div>
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-400">Lugar de devolución:</span>
                              <strong className="font-bold text-slate-700 text-right">{lugares.devolucion || <span className="text-[10px] font-semibold text-amber-600">sin indicar</span>}</strong>
                            </div>
                            {selectedReserva.estado !== 'cancelada' && (editandoLugares ? (
                              <div className="space-y-2" data-testid="editar-lugares">
                                <input type="text" list="lugares-habituales-ficha" aria-label="Lugar de entrega" placeholder="Lugar de entrega"
                                  className="w-full px-3 h-[34px] border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                                  value={editandoLugares.recogida} onChange={e => setEditandoLugares({ ...editandoLugares, recogida: e.target.value })} />
                                <input type="text" list="lugares-habituales-ficha" aria-label="Lugar de devolución" placeholder="Lugar de devolución"
                                  className="w-full px-3 h-[34px] border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                                  value={editandoLugares.devolucion} onChange={e => setEditandoLugares({ ...editandoLugares, devolucion: e.target.value })} />
                                <datalist id="lugares-habituales-ficha">
                                  {LUGARES_HABITUALES.map(l => <option key={l} value={l} />)}
                                </datalist>
                                <div className="flex justify-end gap-2 text-[11px] font-bold">
                                  <button type="button" onClick={() => setEditandoLugares(null)} className="px-3 py-1.5 border border-slate-200 rounded-lg text-slate-500 hover:bg-slate-50 cursor-pointer">Cancelar</button>
                                  <button type="button" onClick={handleGuardarLugares} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg cursor-pointer">Guardar lugares</button>
                                </div>
                              </div>
                            ) : (
                              <button type="button" onClick={() => setEditandoLugares({ recogida: lugares.recogida, devolucion: lugares.devolucion })}
                                className={`w-full py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${!lugares.recogida || !lugares.devolucion ? 'bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100' : 'bg-white text-slate-500 border border-slate-200 hover:bg-slate-50'}`}>
                                {!lugares.recogida || !lugares.devolucion ? 'Indicar el lugar de entrega y de devolución' : 'Cambiar los lugares'}
                              </button>
                            ))}
                          </div>
                        );
                      })()}
                      <FilaDuracion reserva={selectedReserva} />
                      {avisoDias && <p role="status" data-testid="aviso-dias" className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1">{avisoDias}</p>}
                    </div>
                  </div>
                  <div className="space-y-3.5" data-testid="ficha-columna-dinero">
                    {/* Desglose económico: cada concepto a su precio, el descuento aparte y la fianza fuera del total */}
                    <div className="p-3 bg-blue-50 text-blue-900 rounded-xl border border-blue-100/30 space-y-2">
                      <DesgloseFicha reserva={selectedReserva} />
                      {selectedReserva.estado !== 'cancelada' && selectedReserva.origen !== 'web' && (editandoPrecio ? (() => {
                        const dias = diasAlquiler(selectedReserva.fechaInicio, selectedReserva.fechaFin, selectedReserva.horaInicio, selectedReserva.horaFin);
                        const prueba = aplicarPrecio(selectedReserva, editandoPrecio.modo, editandoPrecio.valor, dias);
                        return (
                          <EditorPrecio
                            modo={editandoPrecio.modo} valor={editandoPrecio.valor} dias={dias}
                            totalNuevo={prueba.ok ? prueba.totalCobrado : null} totalActual={selectedReserva.totalCobrado}
                            error={editandoPrecio.error} firmada={!!firmasVigentes[selectedReserva.id]}
                            onModo={modo => setEditandoPrecio({ modo, valor: modo === 'fijo' ? String(importeAlquiler(selectedReserva, dias)) : String(selectedReserva.tarifaDiaria), error: '' })}
                            onValor={valor => setEditandoPrecio({ ...editandoPrecio, valor, error: '' })}
                            onGuardar={handleGuardarPrecio}
                            onCancelar={() => setEditandoPrecio(null)}
                          />
                        );
                      })() : (
                        <button type="button" data-testid="editar-precio"
                          onClick={() => {
                            setAvisoPrecio(null);
                            setEditandoPrecio(selectedReserva.precioFijo != null
                              ? { modo: 'fijo', valor: String(selectedReserva.precioFijo), error: '' }
                              : { modo: 'dia', valor: String(selectedReserva.tarifaDiaria), error: '' });
                          }}
                          className="w-full cursor-pointer rounded-lg border border-blue-200 bg-white/70 py-1.5 text-[11px] font-bold text-blue-700 transition hover:bg-white">
                          Cambiar el precio del alquiler
                        </button>
                      ))}
                      {avisoPrecio && <p role="status" data-testid="aviso-precio" className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">{avisoPrecio}</p>}
                      {selectedReserva.estado !== 'cancelada' && (editandoComplementos ? (
                        <EditorComplementos
                          reserva={selectedReserva}
                          filas={editandoComplementos}
                          dias={diasAlquiler(selectedReserva.fechaInicio, selectedReserva.fechaFin, selectedReserva.horaInicio, selectedReserva.horaFin)}
                          firmada={!!firmasVigentes[selectedReserva.id]}
                          onCambiar={(clave, cantidad) => setEditandoComplementos(fs => fs && fs.map(f => f.clave === clave ? { ...f, cantidad } : f))}
                          onGuardar={handleGuardarComplementos}
                          onCancelar={() => setEditandoComplementos(null)}
                        />
                      ) : (
                        <button type="button" data-testid="editar-complementos"
                          onClick={() => { setAvisoComplementos(null); setEditandoComplementos(filasEditorExtras(selectedReserva.extras, complementos)); }}
                          className="w-full cursor-pointer rounded-lg border border-blue-200 bg-white/70 py-1.5 text-[11px] font-bold text-blue-700 transition hover:bg-white">
                          Editar complementos
                        </button>
                      ))}
                      {avisoComplementos && <p role="status" data-testid="aviso-complementos" className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">{avisoComplementos}</p>}
                      <div className="border-t border-dashed border-blue-200 pt-2 space-y-1.5">
                        <div className="flex justify-between items-center gap-2 text-xs font-semibold" id="reserva-fianza-ficha">
                          <span>Fianza (depósito aparte, no incluida en el total):</span>
                          {editandoFianza ? (
                            <span className="flex items-center gap-1.5">
                              <InputPrecio
                                aria-label="Fianza en euros"
                                className="w-24 px-2 h-[30px] border border-blue-200 rounded-md text-right text-xs text-slate-800 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                                value={editandoFianza.valor}
                                onChange={e => setEditandoFianza({ valor: e.target.value, error: '' })}
                                autoFocus
                              />
                              <span>€</span>
                              <button type="button" onClick={handleGuardarFianza} className="px-2 py-1 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold cursor-pointer">Guardar</button>
                              <button type="button" onClick={() => setEditandoFianza(null)} className="px-2 py-1 rounded-md border border-blue-200 text-blue-800 text-[10px] font-bold cursor-pointer">Cancelar</button>
                            </span>
                          ) : (
                            <span className="flex items-center gap-2">
                              <span>{selectedReserva.fianza != null && selectedReserva.fianza > 0 ? `${fmt2(selectedReserva.fianza)} €` : 'Sin fianza'}</span>
                              {selectedReserva.estado !== 'cancelada' && (
                                <button type="button" onClick={() => setEditandoFianza({ valor: String(selectedReserva.fianza ?? 0), error: '' })}
                                  className="text-[10px] font-bold text-blue-800 underline cursor-pointer">Cambiar</button>
                              )}
                            </span>
                          )}
                        </div>
                        {editandoFianza?.error && <p role="alert" className="text-[11px] text-rose-600 font-medium">{editandoFianza.error}</p>}
                        <div className="flex justify-between items-center gap-2 text-xs font-semibold" data-testid="metodo-pago-ficha">
                          <label htmlFor="metodo-pago-reserva">Método de pago:</label>
                          <select
                            id="metodo-pago-reserva"
                            value={metodoPagoValido(selectedReserva.metodoPago) ?? ''}
                            disabled={selectedReserva.estado === 'cancelada'}
                            onChange={e => {
                              const actualizada = { ...selectedReserva, metodoPago: metodoPagoValido(e.target.value) };
                              onUpdateReserva(actualizada);
                              setSelectedReserva(actualizada);
                            }}
                            className="h-[30px] rounded-md border border-blue-200 bg-white px-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-60"
                          >
                            <option value="">Sin indicar</option>
                            {METODOS_PAGO.map(m => <option key={m.id} value={m.id}>{m.etiqueta}</option>)}
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 border-t border-slate-100 pt-5 items-start text-xs" data-testid="ficha-acciones">
                  {/* Entrega y devolución del vehículo */}
                  {(selectedReserva.estado !== 'cancelada' || selectedReserva.entrega || selectedReserva.devolucion) && (
                    <div className="space-y-2">
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Entrega y devolución</span>
                      <TarjetaMovimiento
                        titulo="Entrega al cliente"
                        mov={selectedReserva.entrega}
                        bloqueada={selectedReserva.estado === 'cancelada' ? 'La reserva está anulada.' : undefined}
                        onRegistrar={() => setMovimientoModal({ tipo: 'entrega', reserva: selectedReserva })}
                        onEditar={() => setMovimientoModal({ tipo: 'entrega', reserva: selectedReserva })}
                      />
                      <TarjetaMovimiento
                        titulo="Devolución del vehículo"
                        mov={selectedReserva.devolucion}
                        bloqueada={!selectedReserva.entrega ? 'Registra primero la entrega.' : selectedReserva.estado === 'cancelada' ? 'La reserva está anulada.' : undefined}
                        onRegistrar={() => setMovimientoModal({ tipo: 'devolucion', reserva: selectedReserva })}
                        onEditar={() => setMovimientoModal({ tipo: 'devolucion', reserva: selectedReserva })}
                      />
                      {kmRecorridos(selectedReserva.entrega, selectedReserva.devolucion) != null && (
                        <p className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2">
                          Kilómetros recorridos: {kmRecorridos(selectedReserva.entrega, selectedReserva.devolucion)!.toLocaleString('es-ES')} km
                        </p>
                      )}
                    </div>
                  )}
                  <div className="space-y-3 md:col-start-2">
                  {/* State Management actions */}
                  <div className="space-y-2">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Estado del contrato</span>
                    <div className="flex items-center justify-between gap-2">
                      {(() => {
                        const e = estadoReserva(selectedReserva);
                        return <span className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex ${e.cls}`}>{e.label}</span>;
                      })()}
                      {selectedReserva.estado === 'cancelada' ? (
                        <button
                          onClick={() => handleStatusChange(selectedReserva.id, 'confirmada')}
                          className="py-1.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Reactivar
                        </button>
                      ) : (
                        <button
                          onClick={() => setConfirmAnular({ isOpen: true, resId: selectedReserva.id })}
                          className="py-1.5 px-3 rounded-lg text-xs font-bold transition cursor-pointer bg-rose-50 text-rose-600 hover:bg-rose-100 flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" /> Anular reserva
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      onClick={() => setViewingContract(selectedReserva)}
                      className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <FileText className="w-4 h-4" /> Generar e Imprimir Contrato
                    </button>
                    {firmasVigentes[selectedReserva.id] && (
                      <p className="mt-1.5 text-center text-[11px] font-bold text-emerald-700 flex items-center justify-center gap-1">
                        <Check className="w-3.5 h-3.5" /> Firmado por el cliente el {formatDate(firmasVigentes[selectedReserva.id].slice(0, 10))}
                      </p>
                    )}
                  </div>
                  </div>
                </div>
              </div>
            </ModalShell>
          )}
        </AnimatePresence>
      </div>

      {/* MODAL: ENTREGA / DEVOLUCIÓN */}
      <AnimatePresence>
        {movimientoModal && (() => {
          const veh = vehiculos.find(v => v.id === movimientoModal.reserva.vehiculoId);
          return (
            <RegistroMovimientoModal
              key={`${movimientoModal.reserva.id}-${movimientoModal.tipo}`}
              tipo={movimientoModal.tipo}
              vehiculoNombre={veh ? `${veh.marca} ${veh.modelo} · ${veh.matricula}` : 'Vehículo no disponible'}
              previsto={movimientoModal.tipo === 'entrega'
                ? fechaConHora(movimientoModal.reserva.fechaInicio, movimientoModal.reserva.horaInicio, formatDate)
                : fechaConHora(movimientoModal.reserva.fechaFin, movimientoModal.reserva.horaFin, formatDate)}
              kmFicha={veh?.kilometraje ?? 0}
              entrega={movimientoModal.reserva.entrega}
              inicial={movimientoModal.reserva[movimientoModal.tipo]}
              responsableDefecto={usuarioNombre}
              onSave={handleGuardarMovimiento}
              onClose={() => setMovimientoModal(null)}
            />
          );
        })()}
      </AnimatePresence>

      {/* MODAL: CREATE RESERVATION */}
      <AnimatePresence>
        {isAddingOpen && (
          <ModalShell id="create-reservation-modal" titulo={solicitudActiva ? 'Asignar reserva de la web' : 'Alta de Reserva de Alquiler'} icono={<Calendar className="w-5 h-5 text-blue-600" />} onClose={cerrarModal}>
              {vehiculos.length === 0 || (clientes.length === 0 && !clienteNuevo) ? (
                <div className="p-6 text-center text-slate-500 text-xs space-y-3">
                  <p>⚠️ Se necesitan vehículos y clientes registrados en el CRM para poder formalizar reservas.</p>
                  <button
                    onClick={cerrarModal}
                    className="px-4 py-2 bg-slate-800 text-white rounded-lg text-xs font-semibold"
                  >
                    Cerrar
                  </button>
                </div>
              ) : (
                <form onSubmit={handleAddSubmit} className="p-6 space-y-4 font-sans">
                  {solicitudActiva && (
                    <div className="p-3 bg-blue-50 border border-blue-100 rounded-xl text-xs text-blue-900 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-blue-800">
                        <Globe className="w-3.5 h-3.5" /> Pedido web #{solicitudActiva.referenciaExterna}
                        <span className={`ml-auto px-2 py-0.5 rounded text-[10px] font-bold ${estadoWebMeta(solicitudActiva).cls}`}>{estadoWebMeta(solicitudActiva).label}</span>
                      </div>
                      <div><strong>{solicitudActiva.clienteNombre} {solicitudActiva.clienteApellidos}</strong> · {solicitudActiva.clienteTelefono}</div>
                      <div>Pidió: <strong>{descripcionVehiculoWeb(solicitudActiva)}</strong></div>
                      <div>Recogida: {fechaHoraWeb(solicitudActiva.fechaRecogida)} · {solicitudActiva.lugarRecogida ?? '—'}</div>
                      <div>Devolución: {fechaHoraWeb(solicitudActiva.fechaDevolucion)} · {solicitudActiva.lugarDevolucion ?? '—'}</div>
                      <div data-testid="lineas-pedido-web" className="mt-1 pt-1 border-t border-blue-100 space-y-0.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-blue-600">Lo que cobró la web</div>
                        {lineasDePedidoWeb(solicitudActiva).map((l, i) => (
                          <div key={i} className="flex justify-between gap-3">
                            <span>{l.texto}</span>
                            <span className={`font-mono shrink-0 ${l.importe < 0 ? 'text-emerald-700' : ''}`}>{l.importe < 0 ? '−' : ''}{fmt2(Math.abs(l.importe))} €</span>
                          </div>
                        ))}
                      </div>
                      {solicitudActiva.carnetCategoria && <div>Carnet: categoría {solicitudActiva.carnetCategoria}</div>}
                      {solicitudActiva.clienteDocumento && <div>Documento: <strong>{solicitudActiva.clienteDocumento}</strong></div>}
                      {!solicitudActiva.clienteDocumento && (clienteNuevo || !clientes.find(c => c.id === formClienteId)?.nifNiePasaporte) && (
                        <div className="text-amber-700 font-semibold">⚠ Falta el NIF/NIE/pasaporte: pídelo al cliente (botón «Pedir datos» en Clientes) o complétalo en su ficha.</div>
                      )}
                    </div>
                  )}
                  {/* Vehiculo selector */}
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Vehículo de Flota *</label>
                    <SearchableSelect
                      options={opcionesVehiculo}
                      value={formVehiculoId}
                      onChange={(val) => {
                        setFormVehiculoId(val);
                        const veh = vehiculos.find(v => v.id === val);
                        // Al cambiar de coche, la fianza vuelve a su importe habitual (se puede volver a cambiar).
                        setFormFianza(fianzaSugerida(veh));
                        // Si el coche nuevo no tiene el convenio que estaba elegido, se vuelve a la temporada media.
                        const temporada = formTemporada === 'convenio' && precioConvenio(veh?.tarifasAlquiler) == null ? 'media' : formTemporada;
                        if (temporada !== formTemporada) setFormTemporada(temporada);
                        const precio = tarifaDeTemporada(veh?.tarifasAlquiler, temporada);
                        if (precio !== null) setFormTarifa(precio);
                        // El seguro depende del coche: se marca por defecto si lo ofrece y se quita si no.
                        if (!solicitudActiva) setFormSeguro(ofreceSeguro(veh));
                      }}
                      placeholder="Seleccionar vehículo..."
                      emptyMessage="No hay vehículos de alquiler disponibles"
                      required
                    />
                    {solicitudActiva && compatiblesIds.size === 0 && (
                      <p className="text-[10px] text-amber-700 mt-1">
                        No hay ningún coche de la flota de alquiler del modelo pedido ({descripcionVehiculoWeb(solicitudActiva)}). Elige otro manualmente, o márcalo como «flota de alquiler» en Vehículos si ya lo tienes registrado.
                      </p>
                    )}
                    {solicitudActiva && compatiblesIds.size > 0 && !formVehiculoId && (
                      <p className="text-[10px] text-amber-700 mt-1">
                        Los coches de este modelo están ocupados en esas fechas. Revisa la lista: los ocupados aparecen marcados.
                      </p>
                    )}
                  </div>

                  {/* Cliente CRM selector */}
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Cliente Beneficiario (CRM) *</label>
                    <SearchableSelect
                      options={opcionesCliente}
                      value={formClienteId}
                      onChange={setFormClienteId}
                      placeholder="Buscar cliente..."
                      emptyMessage="Sin clientes registrados"
                      required
                    />
                  </div>

                  {/* Fechas y horas de entrega y de devolución (primera fila las fechas, segunda las horas) */}
                  <div className="grid grid-cols-2 gap-x-4 gap-y-3 items-start">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Fecha de entrega *</label>
                      <input
                        type="date"
                        className="w-full mt-1 px-3 h-[38px] border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formFechaInicio}
                        onChange={e => setFormFechaInicio(e.target.value)}
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Fecha de devolución *</label>
                      <input
                        type="date"
                        className="w-full mt-1 px-3 h-[38px] border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formFechaFin}
                        onChange={e => setFormFechaFin(e.target.value)}
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Hora de entrega *</label>
                      <Hora24Field
                        id="reserva-hora-inicio"
                        etiqueta="Hora de entrega"
                        value={formHoraInicio}
                        onChange={v => { setFormHoraInicio(v); if (formError) setFormError(''); }}
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Hora de devolución *</label>
                      <Hora24Field
                        id="reserva-hora-fin"
                        etiqueta="Hora de devolución"
                        value={formHoraFin}
                        onChange={v => { setFormHoraFin(v); if (formError) setFormError(''); }}
                      />
                    </div>

                    <div>
                      <label htmlFor="reserva-lugar-recogida" className="block text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Lugar de entrega</label>
                      <input
                        id="reserva-lugar-recogida" list="lugares-habituales" type="text"
                        className="w-full mt-1 px-3 h-[38px] border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formLugarRecogida}
                        onChange={e => setFormLugarRecogida(e.target.value)}
                      />
                    </div>

                    <div>
                      <label htmlFor="reserva-lugar-devolucion" className="block text-xs font-bold text-slate-500 uppercase whitespace-nowrap">Lugar de devolución</label>
                      <input
                        id="reserva-lugar-devolucion" list="lugares-habituales" type="text"
                        className="w-full mt-1 px-3 h-[38px] border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formLugarDevolucion}
                        onChange={e => setFormLugarDevolucion(e.target.value)}
                      />
                      <datalist id="lugares-habituales">
                        {LUGARES_HABITUALES.map(l => <option key={l} value={l} />)}
                      </datalist>
                    </div>
                  </div>

                  {/* Temporada + tarifa */}
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Temporada *</label>
                    {(() => {
                      const veh = vehiculos.find(v => v.id === formVehiculoId);
                      const tarifas = veh?.tarifasAlquiler;
                      const TEMPORADAS: { key: Reserva['temporada']; label: string }[] = [
                        { key: 'alta', label: 'Temporada Alta' },
                        { key: 'media', label: 'Temporada Media' },
                        { key: 'baja', label: 'Temporada Baja' },
                        // Precio pactado en convenios con clientes: solo si el coche lo tiene.
                        ...(precioConvenio(tarifas) != null ? [{ key: 'convenio' as const, label: 'Convenio' }] : []),
                      ];
                      return (
                        <div className={`grid gap-2 ${TEMPORADAS.length > 3 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`} data-testid="selector-temporada">
                          {TEMPORADAS.map(({ key, label }) => {
                            const precio = tarifaDeTemporada(tarifas, key);
                            const active = formTemporada === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => {
                                  setFormTemporada(key);
                                  if (precio !== null) setFormTarifa(precio);
                                }}
                                className={`flex flex-col items-center py-2 px-1 rounded-lg border text-xs transition ${active ? 'border-blue-500 bg-blue-50 text-blue-700 font-bold' : 'border-slate-200 text-slate-600 hover:border-slate-300'}`}
                              >
                                <span>{label}</span>
                                {precio !== null && <span className="font-mono mt-0.5 text-[11px]">{fmt2(precio)}€/día</span>}
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                    {!solicitudActiva && (
                      <>
                    <div className="relative mt-2">
                      <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400 font-semibold text-xs">€/Día</span>
                      <InputPrecio
                        className="w-full pl-14 pr-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                        value={formTarifa}
                        onChange={e => setFormTarifa(Math.round(Number(e.target.value) * 100) / 100)}
                        disabled={precioFijoForm != null}
                        required={precioFijoForm == null}
                      />
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">La tarifa se autocompleta según la temporada. Puedes editarla manualmente si aplica un precio especial.</p>
                    <div className="mt-3 p-3 bg-slate-50 rounded-lg border border-slate-100" data-testid="campo-precio-cerrado">
                      <label htmlFor="reserva-precio-cerrado" className="block text-xs font-bold text-slate-500 uppercase">Precio cerrado del alquiler (€) — opcional</label>
                      <InputPrecio
                        id="reserva-precio-cerrado"
                        className="w-full mt-1 px-3 h-[38px] border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 font-mono"
                        value={formPrecioFijo}
                        onChange={e => setFormPrecioFijo(e.target.value)}
                        placeholder="Sin precio cerrado"
                      />
                      <p className="text-[10px] text-slate-400 mt-1">Para un alquiler pactado a un precio total fijo. Sustituye a días × tarifa; el seguro y los complementos se suman aparte.</p>
                    </div>
                      </>
                    )}
                  </div>

                  {/* Seguro a todo riesgo: solo si el vehículo lo ofrece, con su precio */}
                  {!solicitudActiva && vehiculoElegido && !ofreceSeguro(vehiculoElegido) && (
                    <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                      Este vehículo no ofrece seguro a todo riesgo.
                    </p>
                  )}
                  {!solicitudActiva && ofreceSeguro(vehiculoElegido) && (
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 flex items-start gap-2">
                    <input
                      type="checkbox"
                      id="opt-seguro"
                      checked={formSeguro}
                      onChange={e => setFormSeguro(e.target.checked)}
                      className="mt-0.5 rounded cursor-pointer"
                    />
                    <label htmlFor="opt-seguro" className="text-xs text-slate-600 block cursor-pointer select-none">
                      <strong className="font-bold text-slate-700">Incluir Cobertura de Seguro a Todo Riesgo</strong>
                      <span className="block text-[10px] text-slate-400">Suplemento de +{fmt2(seguroDiaElegido ?? 0)} €/día. Protege el vehículo contra accidentes, fuegos o colisiones en vía pública.</span>
                    </label>
                  </div>
                  )}

                  {/* Complementos del catálogo: precio por día o precio fijo */}
                  {!solicitudActiva && complementosActivos.length > 0 && (
                    <div className="p-3 bg-slate-50 rounded-lg border border-slate-100 space-y-2" data-testid="form-complementos">
                      <p className="text-xs font-bold text-slate-500 uppercase">Complementos (opcional)</p>
                      {complementosActivos.map(c => (
                        <div key={c.id} className="flex items-center justify-between gap-3">
                          <label htmlFor={`comp-${c.id}`} className="text-xs text-slate-700 min-w-0">
                            <strong className="font-bold block truncate">{c.nombre}</strong>
                            <span className="text-[10px] text-slate-400">{etiquetaPrecioComplemento(c)}</span>
                          </label>
                          <select
                            id={`comp-${c.id}`}
                            value={formExtras[c.id] ?? 0}
                            onChange={e => setFormExtras(prev => ({ ...prev, [c.id]: Number(e.target.value) }))}
                            className="w-16 h-[34px] border border-slate-200 rounded-lg text-sm bg-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                          >
                            {[0, 1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                          </select>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Temporary total preview */}
                  <div className="p-3.5 bg-blue-50 font-sans text-blue-800 rounded-xl border border-blue-100 flex justify-between items-center text-xs">
                    <div>
                      <span className="font-bold uppercase tracking-wider block text-[9px] text-blue-600">
                        {solicitudActiva ? 'TOTAL COBRADO EN LA WEB' : 'PRESUPUESTO ESTIMADO'}
                      </span>
                      <span>
                        {solicitudActiva
                          ? `${currentDuration} días${solicitudActiva.descuento > 0 && solicitudActiva.vehiculoSubtotal != null ? ` · incluye ${fmt2(solicitudActiva.descuento)} € de descuento` : ''}${solicitudActiva.pagado ? ' · pagado' : ' · pago al recoger'}`
                          : `Alquiler: ${precioFijoForm != null ? `precio cerrado ${fmt2(precioFijoForm)} € (${currentDuration} días)` : `${currentDuration} días a ${fmt2(formTarifa)}€ / día`}${importeExtrasForm > 0 ? ` + complementos ${fmt2(importeExtrasForm)} €` : ''}`}
                      </span>
                    </div>
                    <div className="text-right font-mono text-base font-extrabold text-blue-900">
                      {fmt2(solicitudActiva ? solicitudActiva.total : calculatedTotal)} €
                    </div>
                  </div>

                  {/* Fianza: la fija el taller en cada reserva; se propone la habitual del vehículo */}
                  <div>
                    <label htmlFor="reserva-fianza" className="block text-xs font-bold text-slate-500 uppercase">Fianza a dejar al recoger (€) *</label>
                    <InputPrecio
                      id="reserva-fianza"
                      className="w-full mt-1 px-3 h-[38px] border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={formFianza}
                      onChange={e => { setFormFianza(e.target.value); if (formError) setFormError(''); }}
                      placeholder="0"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      {vehiculoElegido
                        ? `Importe habitual de este vehículo: ${fmt2(vehiculoElegido.fianza ?? 0)} €. Cámbialo si para esta reserva se pide otro; pon 0 si no hay fianza.`
                        : 'Elige un vehículo para ver su importe habitual.'}
                      {vehiculoElegido?.transmision ? ` · Cambio ${etiquetaTransmision(vehiculoElegido.transmision).toLowerCase()}` : ''}
                    </p>
                  </div>

                  <MetodoPagoCampo value={formMetodoPago} onChange={setFormMetodoPago} />

                  {(() => {
                    const cli = clientes.find(c => c.id === formClienteId);
                    const aviso = avisoCarnetReserva(cli ?? null, formFechaFin, formatDate);
                    if (!aviso) return null;
                    return (
                      <p role="status" data-testid="aviso-carnet" className={`text-xs rounded-lg px-3 py-2 font-medium border ${aviso.nivel === 'critico' ? 'text-rose-700 bg-rose-50 border-rose-200' : 'text-amber-700 bg-amber-50 border-amber-200'}`}>
                        ⚠ {aviso.texto}
                      </p>
                    );
                  })()}
                  {formError && (
                    <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 font-medium">{formError}</p>
                  )}
                  {/* Save */}
                  <div className="border-t border-slate-100 pt-4 flex justify-end gap-2 text-sm font-medium">
                    <button
                      type="button"
                      onClick={cerrarModal}
                      className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 transition text-slate-500"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={guardando}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-wait text-white rounded-xl transition flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-4 h-4" /> {guardando ? 'Guardando...' : solicitudActiva ? 'Crear reserva' : 'Registrar Alquiler'}
                    </button>
                  </div>
                </form>
              )}
          </ModalShell>
        )}
      </AnimatePresence>

      <ConfirmDialog
        isOpen={confirmOverlap.isOpen}
        title="Conflicto de disponibilidad"
        message="Este vehículo ya tiene una reserva activa para parte del rango de fechas seleccionado. ¿Desea forzar la reserva de todas formas?"
        confirmLabel="Sí, forzar reserva"
        variant="warning"
        onConfirm={handleOverlapConfirm}
        onCancel={() => setConfirmOverlap({ isOpen: false, pendingReserva: null })}
      />

      <ConfirmDialog
        isOpen={confirmDescartar !== null}
        title="Descartar solicitud de la web"
        message={`¿Descartar el pedido de ${confirmDescartar?.clienteNombre ?? ''} ${confirmDescartar?.clienteApellidos ?? ''}? Dejará de aparecer en la bandeja. El pedido se conserva en la web.`}
        confirmLabel="Sí, descartar"
        cancelLabel="No, mantener"
        variant="warning"
        onConfirm={() => {
          const sol = confirmDescartar;
          setConfirmDescartar(null);
          if (sol) onDescartarSolicitud(sol).catch(err => console.error('Error descartando solicitud', err));
        }}
        onCancel={() => setConfirmDescartar(null)}
      />

      <ConfirmDialog
        isOpen={confirmAnular.isOpen}
        title="Anular reserva"
        message="¿Seguro que deseas anular esta reserva? El vehículo volverá a quedar disponible para esas fechas y la reserva pasará al historial como anulada."
        confirmLabel="Sí, anular reserva"
        cancelLabel="No, mantener"
        variant="danger"
        onConfirm={() => {
          handleStatusChange(confirmAnular.resId, 'cancelada');
          setConfirmAnular({ isOpen: false, resId: '' });
        }}
        onCancel={() => setConfirmAnular({ isOpen: false, resId: '' })}
      />

      {/* Contrato de la reserva (visor con idioma, impresión y envío) */}
      <AnimatePresence>
        {viewingContract && (
          <ContratoVisor
            reserva={viewingContract}
            cliente={clientes.find(c => c.id === viewingContract.clienteId)}
            vehiculo={vehiculos.find(v => v.id === viewingContract.vehiculoId)}
            solicitud={solicitudes.find(s => s.reservaId === viewingContract.id)}
            empresa={empresaCfg}
            puedeAnularFirma={puedeAnularFirma}
            onFirmaCambiada={onFirmaCambiada}
            onClose={() => setViewingContract(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
