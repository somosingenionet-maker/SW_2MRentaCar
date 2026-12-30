/** Tarifas por temporada para vehículos de flota de alquiler. */
export interface TarifasAlquiler {
  temporadaAlta: number;
  temporadaMedia: number;
  temporadaBaja: number;
  /** Precio por día (€) pactado en convenios con clientes. Opcional: si no hay convenio, no se guarda. */
  precioPersonalizado?: number;
}

export interface Vehiculo {
  id: string;
  marca: string;
  modelo: string;
  anio?: number;
  color?: string;
  combustible?: 'gasolina' | 'diesel' | 'hibrido' | 'electrico' | 'otro';
  matricula: string;
  bastidor: string;
  kilometraje: number;
  itvVencimiento: string;       // YYYY-MM-DD
  seguroVencimiento: string;    // YYYY-MM-DD
  /** Compañía aseguradora de la póliza (texto libre: Mutua, FIATC…). */
  aseguradora?: string;
  impuestoVencimiento: string;  // YYYY-MM-DD
  fechaRegistro: string;
  /** Vehículo propio del taller para alquiler (módulo Rent-a-Car). */
  esFlotaAlquiler?: boolean;
  /** Coche de la flota retirado del alquiler desde su ficha (avería, uso propio…): no admite reservas nuevas. */
  noDisponible?: boolean;
  noDisponibleMotivo?: string | null;
  /** Tarifas de alquiler por temporada. Solo aplica si esFlotaAlquiler=true. */
  tarifasAlquiler?: TarifasAlquiler;
  /** Cambio del vehículo. */
  transmision?: 'manual' | 'automatico';
  /** Fianza (€) que se deja al recoger el coche. Solo alquiler. */
  fianza?: number;
  /** Precio por día (€) del seguro a todo riesgo. null o ausente = este vehículo no lo ofrece. */
  seguroAmpliadoDia?: number | null;
  /** Último cambio de aceite: fecha (YYYY-MM-DD), kilómetros del vehículo en ese momento y fecha del próximo cambio. Todo opcional. */
  aceiteFecha?: string | null;
  aceiteKm?: number | null;
  aceiteProximaFecha?: string | null;
  /** El próximo cambio también se recomienda a este kilometraje («o a los 100.000 km»). */
  aceiteProximoKm?: number | null;
}

// ─── Órdenes de Trabajo ───────────────────────────────────────────────────────

export type OTEstado =
  | 'presupuesto'
  | 'recibido'
  | 'en_reparacion'
  | 'listo'
  | 'entregado'
  | 'cancelado';

export type LineaOTTipo = 'mano_de_obra' | 'producto';

export interface EventoOT {
  fecha: string;       // ISO timestamp
  descripcion: string; // Texto legible del evento
}

export interface LineaOT {
  id: string;
  tipo: LineaOTTipo;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  /** Coste real para el taller. Usado en rentabilidad para calcular margen. */
  costoUnitario?: number;
  subtotal: number;
}

/** Quien pide un presupuesto sin estar registrado: texto libre hasta que lo aprueba. */
export interface ContactoPresupuesto {
  nombre: string;
  telefono?: string;
  correo?: string;
  vehiculo?: string;
  matricula?: string;
}

export interface OrdenTrabajo {
  id: string;
  numero: string;
  /** Vacíos en un presupuesto sin registrar (entonces está `contacto`). */
  vehiculoId?: string;
  clienteId?: string;
  contacto?: ContactoPresupuesto | null;
  estado: OTEstado;
  fechaRecepcion: string;
  fechaEstimadaEntrega?: string;
  fechaEntrega?: string;
  kilometrajeEntrada: number;
  kilometrajeSalida?: number;
  /** Síntoma descrito por el cliente. */
  descripcionProblema: string;
  /** Diagnóstico del mecánico. */
  diagnostico?: string;
  tecnicoAsignado?: string;
  lineas: LineaOT[];
  subtotal: number;
  ivaPct: number;
  totalIva: number;
  total: number;
  notas?: string;
  /** Indica si el presupuesto ya fue enviado al cliente. */
  presupuestoEstado?: 'pendiente' | 'enviado';
  /** true cuando el presupuesto fue aprobado por el cliente: se salta el estado 'presupuesto' al recibir el vehículo. */
  presupuestoAprobado?: boolean;
  /** Marca que ya se notificó al cliente cuando el estado es 'listo'. */
  notificacionEnviada?: boolean;
  /** Timestamp ISO de la última modificación — usado para ordenar la lista. */
  fechaActualizacion: string;
  /** Registro cronológico de eventos de esta OT. */
  historial: EventoOT[];
  /** Factura generada desde esta OT. */
  facturaId?: string;
  /** La orden es un cambio de aceite: lleva el check list de filtros (aire, aceite, diésel y habitáculo). */
  esCambioAceite?: boolean;
}

export interface InteraccionCliente {
  id: string;
  fecha: string;
  tipo: 'llamada' | 'email' | 'visita' | 'whatsapp' | 'registro_contrato';
  notas: string;
}

/** Forma de pago de una reserva. */
export type MetodoPago = 'efectivo' | 'tarjeta' | 'transferencia';

/** Segundo conductor de un cliente de alquiler: nombre, documento y número del permiso de conducir. */
export interface SegundoConductor {
  nombre: string;
  dni: string;
  permiso: string;
}

export interface Cliente {
  id: string;
  nombre: string;
  apellidos: string;
  nifNiePasaporte: string;
  correo: string;
  telefono: string;
  direccion: string;
  ciudad?: string;
  pais?: string;
  /** Carnet de conducir: número y fechas (AAAA-MM-DD) de expedición y vencimiento. */
  carnetNumero?: string;
  carnetExpedicion?: string;
  carnetVencimiento?: string;
  /** Tarjeta del cliente: número (solo dígitos) y caducidad MM/AA. El CVV no se guarda nunca. */
  tarjetaNumero?: string;
  tarjetaCaducidad?: string;
  /** Segundo conductor del alquiler (casilla «Añadir segundo conductor»). null = sin segundo conductor. */
  segundoConductor?: SegundoConductor | null;
  /**
   * Cuando es `true`, el cliente es exclusivo de alquiler y no se le asocia
   * un vehículo de flota propio (el selector de vehículo se oculta en el CRM).
   */
  esClienteAlquiler?: boolean;
  /** El cliente pidió no recibir avisos (recordatorios de aceite, etc.). */
  noAvisar?: boolean;
  interacciones: InteraccionCliente[];
  fechaRegistro: string;
  /** IDs de los vehículos de flota (taller) asociados a este cliente. */
  vehiculosAsociados?: string[];
}

type TemporadaAlquiler = 'alta' | 'media' | 'baja' | 'convenio';

export interface Reserva {
  id: string;
  vehiculoId: string;
  clienteId: string;
  fechaInicio: string; // YYYY-MM-DD
  fechaFin: string;    // YYYY-MM-DD
  /** Hora de entrega del coche al cliente (HH:mm, hora local). Las reservas anteriores a este campo no la tienen. */
  horaInicio?: string;
  /** Hora de devolución del coche (HH:mm, hora local). */
  horaFin?: string;
  /** Dónde se entrega el coche al cliente y dónde se devuelve (texto libre). */
  lugarRecogida?: string;
  lugarDevolucion?: string;
  temporada: TemporadaAlquiler;
  /** Tarifa aplicada en el momento de crear la reserva. No cambia si se editan las tarifas del vehículo. */
  tarifaDiaria: number;
  totalCobrado: number;
  estado: 'confirmada' | 'cancelada';
  incluyeSeguroTodoRiesgo: boolean;
  /** Fianza (€) acordada para esta reserva. Parte del importe habitual del vehículo, pero el taller la fija en cada reserva (0 = sin fianza). */
  fianza?: number;
  /** Precio por día (€) del seguro en el momento de crear la reserva. */
  seguroDia?: number;
  /** De dónde viene: creada a mano o asignada desde una solicitud de la web. */
  origen?: 'manual' | 'web';
  /** Cómo paga el cliente el alquiler. Vacío = sin indicar. */
  metodoPago?: MetodoPago | null;
  /** Precio total pactado del ALQUILER (no días × tarifa). El seguro y los complementos se suman aparte. Vacío = por días × tarifa. */
  precioFijo?: number | null;
  /** Registro de la entrega del coche al cliente. */
  entrega?: MovimientoVehiculo | null;
  /** Registro de la devolución del coche. */
  devolucion?: MovimientoVehiculo | null;
  /** Complementos que lleva la reserva (sillitas, baca, portabicicletas...). No incluye coberturas: las modelan los campos de seguro. */
  extras?: ExtraReserva[];
  /** Descuento total aplicado en la web (cupón u otro). Las líneas de la reserva van a precio de lista y este importe se resta aparte. */
  descuento?: number;
  /** Código(s) del cupón de la web, si el pedido lo trae. */
  cupon?: string;
  /** Si el alquiler se ha ampliado: lo que valía al principio y cada ampliación (días extra y su importe). null/ausente = nunca se amplió. */
  ampliacion?: AmpliacionReserva | null;
}

/** Ampliaciones de un alquiler: el total inicial se conserva y cada ampliación suma sus días y su importe aparte. */
export interface AmpliacionReserva {
  /** Días del alquiler antes de la primera ampliación. */
  diasBase: number;
  /** Total (€) antes de la primera ampliación. */
  totalBase: number;
  extras: {
    dias: number;
    importe: number;
    /** Fecha de devolución (AAAA-MM-DD) tras esta ampliación. */
    hasta: string;
    /** Cómo se pactó: un precio cerrado por los días adicionales, o un valor por día. Ausente en ampliaciones antiguas. */
    modo?: 'cerrado' | 'dia';
    /** Valor por día pactado (solo con modo «dia»). */
    precioDia?: number;
  }[];
}

/**
 * Un complemento de una reserva. En las de la web se guarda lo que cobró la web (`total`, ya con sus descuentos).
 * En las manuales se guarda además el `precio` y si es `porDia`, para recalcular el total si cambian los días.
 */
export interface ExtraReserva {
  nombre: string;
  cantidad: number;
  total: number;
  precio?: number;
  porDia?: boolean;
}

/** Complemento del catálogo (Empresa) que se puede añadir a una reserva manual: precio por día o precio fijo. */
export interface Complemento {
  id: string;
  nombre: string;
  precio: number;
  porDia: boolean;
  activo: boolean;
  orden: number;
}

/** Servicio del taller con su precio, para las líneas de mano de obra de las órdenes (Empresa → Servicios del taller). */
export interface ServicioTaller {
  id: string;
  nombre: string;
  precio: number;
  /** Si no está activo no se ofrece al crear órdenes (las que ya lo llevan no cambian). */
  activo: boolean;
  orden: number;
}

export type NivelCombustible = 'lleno' | 'tres_cuartos' | 'medio' | 'cuarto' | 'reserva';

/** Estado del coche en el momento de entregarlo o de recibirlo de vuelta. */
export interface MovimientoVehiculo {
  /** Fecha y hora reales (ISO). */
  fechaHora: string;
  km: number;
  combustible: NivelCombustible;
  /** Entrega: daños que ya tenía. Devolución: daños nuevos o incidencias. Vacío = ninguno. */
  danos: string;
  /** Quién lo registró. */
  responsable: string;
}

/** Extra contratado junto al vehículo en una solicitud (sillita, cobertura...). */
export interface SolicitudExtra {
  nombre: string;
  cantidad: number;
  /** Lo que cobró la web por esta línea, ya con su parte del descuento. */
  total: number;
  /** Precio de lista de la línea, antes de descuentos. Los pedidos antiguos sin este dato usan `total`. */
  subtotal?: number;
}

/**
 * Pedido de alquiler llegado de un canal externo (hoy la web). Es una bandeja
 * de entrada: la web reserva un MODELO ("Fiat Doblo o similar"), no un coche
 * concreto, así que no se crea la Reserva hasta que alguien asigna el vehículo.
 */
export interface SolicitudReserva {
  id: string;
  origen: string;
  referenciaExterna: string;
  /** Estado del pedido en la web (on-hold, processing, cancelled...). */
  estadoExterno: string;
  /** historica: pedido anterior a la app o ya cumplido; no es trabajo pendiente pero sí historial del cliente. */
  estadoGestion: 'pendiente' | 'convertida' | 'descartada' | 'historica';
  clienteNombre: string;
  clienteApellidos: string;
  clienteEmail: string;
  clienteTelefono: string;
  clienteDireccion?: string;
  clienteCiudad?: string;
  clientePais?: string;
  carnetCategoria?: string;
  /** NIF/NIE/pasaporte, si la web ya lo pide en el pago. */
  clienteDocumento?: string;
  /** Fecha y hora local 'YYYY-MM-DDTHH:mm'. Null si la web mandó un formato no reconocido. */
  fechaRecogida?: string | null;
  fechaDevolucion?: string | null;
  lugarRecogida?: string;
  lugarDevolucion?: string;
  vehiculoNombre: string;
  vehiculoWebId?: string;
  /** Lo que se cobra por el vehículo solo, ya con descuento. */
  vehiculoTotal: number;
  /** Precio de lista del alquiler del vehículo, antes de descuentos. Ausente en pedidos antiguos. */
  vehiculoSubtotal?: number;
  /** Cupones aplicados al pedido (código e importe descontado). Puede haber descuento sin cupón: el descuento total está en `descuento`. */
  cupones?: { codigo: string; importe: number }[];
  extras: SolicitudExtra[];
  descuento: number;
  total: number;
  metodoPago?: string;
  pagado: boolean;
  fechaPedido?: string;
  clienteId?: string;
  reservaId?: string;
}

export type AlertaTipo = 'itv' | 'seguro' | 'impuesto' | 'aceite';

export interface Alerta {
  id: string;
  vehiculoId: string;
  tipo: AlertaTipo;
  descripcion: string;
  estado: 'activa' | 'pendiente' | 'atendida';
  /** Fecha límite para alertas por vencimiento (ITV, seguro, impuesto). */
  fechaLimite?: string;
  /** Kilometraje límite para alertas por odómetro (mantenimiento). */
  kilometrajeLimite?: number;
}

export interface NotificacionCliente {
  id: string;
  clienteId: string;
  vehiculoId?: string;
  /** «omitido» = el taller decidió no avisar (queda anotado para que el aviso no vuelva a salir). */
  tipoEnvio: 'email' | 'sms' | 'whatsapp' | 'omitido';
  asunto?: string;
  mensaje: string;
  fechaEnvio: string;
  leido: boolean;
  tipoEvento: 'mantenimiento_preventivo' | 'itv_proxima' | 'reserva_confirmada' | 'vencimiento_seguro' | 'reparacion_lista' | 'aceite_entrega' | 'aceite_recordatorio' | 'aceite_vencido';
  /** Qué dato motivó el aviso (fecha del próximo cambio u orden de trabajo): evita repetir el mismo aviso. */
  referencia?: string;
}

export interface Tecnico {
  id: string;
  nombre: string;
  especialidad?: string;
  /** Opcional: para abrir WhatsApp directamente con el mecánico. */
  telefono?: string;
  activo: boolean;
  /** Cuándo se creó su enlace del taller (null/ausente = no tiene enlace activo). El token nunca se descarga: en la base solo está su hash. */
  enlaceCreadoEn?: string | null;
}

/**
 * Cita de la Agenda del taller: programación previa a la creación de la OT.
 * Admite datos libres (contactoNombre/contactoTelefono/vehiculoDescripcion)
 * para clientes o vehículos que aún no están registrados — se completan al
 * convertir la cita en Orden de Trabajo.
 */
export interface Cita {
  id: string;
  fechaHora: string; // ISO timestamp
  duracionMinutos: number;
  clienteId?: string;
  vehiculoId?: string;
  contactoNombre?: string;
  contactoTelefono?: string;
  vehiculoDescripcion?: string;
  motivo: string;
  tecnicoId?: string;
  estado: 'pendiente' | 'confirmada' | 'cancelada' | 'convertida';
  notas?: string;
  otId?: string;
}

/** Datos que el cliente envía desde el formulario público de autorregistro. */
interface DatosRegistro {
  nombre: string;
  apellidos: string;
  tipoDocumento: 'dni' | 'nie' | 'pasaporte';
  documento: string;
  correo: string;
  telefono: string;
  direccion: string;
  ciudad: string;
  pais: string;
  /** Carnet de conducir. Los enlaces enviados antes de pedirlo no lo traen. */
  carnetNumero?: string;
  carnetExpedicion?: string;
  carnetVencimiento?: string;
  consentimientoEn: string;
}

/**
 * Enlace de autorregistro enviado a un cliente (o a una persona nueva si no
 * lleva clienteId). Lo que el cliente envíe queda en `datos` hasta que el
 * personal lo revise y lo aplique a la ficha.
 */
export interface InvitacionCliente {
  id: string;
  clienteId?: string;
  estado: 'pendiente' | 'completada' | 'aplicada' | 'cancelada';
  expiraEn: string;
  datos?: DatosRegistro;
  idioma?: 'es' | 'en';
  completadaEn?: string;
  creadaEn: string;
}

/** Identificador de módulo funcional. Controla qué pestañas ve cada usuario. */
export type ModuloId = 'vehiculos' | 'clientes' | 'taller' | 'alertas' | 'rentabilidad' | 'facturas' | 'alquileres' | 'citas';

export interface Usuario {
  id: string;
  nombre: string;
  email: string;
  rol: 'super_admin' | 'admin' | 'usuario';
  modulos: ModuloId[];
  activo: boolean;
  fechaCreacion: string;
}

export interface LineaDocumento {
  id: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface Factura {
  id: string;
  numero: string;
  clienteId: string;
  vehiculoId?: string;
  /** Ids de las órdenes de trabajo importadas a esta factura (ver FacturasTab). */
  intervencionIds: string[];
  fecha: string;
  fechaVencimiento: string;
  estado: 'borrador' | 'emitida' | 'pagada' | 'vencida' | 'cancelada';
  lineas: LineaDocumento[];
  notas: string;
  subtotal: number;
  ivaPct: number;
  totalIva: number;
  total: number;
}

/** Datos de la empresa que aparecen en el contrato. */
export interface EmpresaContrato {
  nombre: string;
  razonSocial: string;
  nif: string;
  direccionFiscal: string;
  ciudad: string;
  pais: string;
  telefono: string;
}

/** Copia congelada de lo que el cliente firmó: el contrato no cambia aunque se editen la reserva, el cliente o el coche. */
export interface SnapshotContrato {
  reserva: Pick<Reserva, 'id' | 'vehiculoId' | 'clienteId' | 'fechaInicio' | 'fechaFin' | 'horaInicio' | 'horaFin' | 'lugarRecogida' | 'lugarDevolucion' | 'tarifaDiaria' | 'precioFijo' | 'metodoPago' | 'totalCobrado' | 'incluyeSeguroTodoRiesgo' | 'fianza' | 'seguroDia' | 'extras' | 'descuento' | 'cupon' | 'ampliacion'> & {
    /** Días de alquiler tal como se contaron al firmar. Los contratos sin firmar lo calculan al vuelo. */
    dias?: number;
  };
  cliente: Pick<Cliente, 'nombre' | 'apellidos' | 'nifNiePasaporte' | 'correo' | 'telefono' | 'direccion' | 'ciudad' | 'pais' | 'carnetNumero' | 'carnetExpedicion' | 'carnetVencimiento' | 'segundoConductor'> | null;
  vehiculo: Pick<Vehiculo, 'marca' | 'modelo' | 'matricula' | 'bastidor' | 'transmision' | 'aseguradora' | 'kilometraje'> | null;
  empresa: EmpresaContrato;
  /** Pedido de la web del que viene la reserva, si lo hay. */
  solicitud: Pick<SolicitudReserva, 'referenciaExterna' | 'lugarRecogida' | 'lugarDevolucion'> | null;
}

/** Contrato firmado en pantalla por el cliente. Lo firmado no se edita: solo se anula. */
export interface ContratoFirmado {
  id: string;
  reservaId: string;
  idioma: 'es' | 'en';
  contrato: SnapshotContrato;
  /** Imagen de la firma (PNG en data URL). */
  firmaPng: string;
  /** SHA-256 (hex, mayúsculas) del contrato, el idioma, la firma y la fecha. */
  huella: string;
  /** Fecha y hora de la firma (ISO). */
  firmadoEn: string;
  firmadoPor?: string;
  dispositivo?: string;
  anuladoEn?: string | null;
  anuladoPor?: string | null;
  anuladoMotivo?: string | null;
}

/** Copia fija de lo que decía el presupuesto de una orden en un momento dado. */
export interface ContenidoPresupuesto extends Pick<OrdenTrabajo,
  'numero' | 'clienteId' | 'fechaRecepcion' | 'fechaEstimadaEntrega' | 'kilometrajeEntrada' | 'tecnicoAsignado'
  | 'descripcionProblema' | 'diagnostico' | 'notas' | 'lineas' | 'subtotal' | 'ivaPct' | 'totalIva' | 'total'> {
  cliente?: Pick<Cliente, 'nombre' | 'apellidos' | 'nifNiePasaporte' | 'telefono' | 'correo' | 'direccion'>;
  vehiculo?: Pick<Vehiculo, 'marca' | 'modelo' | 'matricula' | 'bastidor'>;
  empresa: { nombre: string; ciudad: string; correo: string; telefono: string; web: string; direccionFiscal: string };
}

export interface PresupuestoGuardado {
  id: string;
  otId: string;
  /** Por qué se guardó: al enviarlo, al aprobarlo o a mano. */
  motivo: 'enviado' | 'aprobado' | 'copia';
  contenido: ContenidoPresupuesto;
  total: number;
  creadoEn: string;
  creadoPor?: string;
}
