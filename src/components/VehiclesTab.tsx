import { useState, useMemo } from 'react';
import ModalShell from './ModalShell';
import { usePaginacion } from '../utils/usePaginacion';
import CondicionesAlquilerFields from './CondicionesAlquilerFields';
import { CONDICIONES_POR_DEFECTO, etiquetaTransmision } from '../utils/condicionesAlquiler';
import { useSeleccion } from '../utils/useSeleccion';
import { datoDuplicado } from '../utils/vehiculoDuplicado';
import { Vehiculo, Reserva, Cliente, OrdenTrabajo, OTEstado, TarifasAlquiler } from '../types';
import { cambiarTarifa, precioConvenio } from '../utils/tarifasAlquiler';
import { InputPrecio } from './InputPrecio';
import {
  Car, Search, Plus, Wrench, Calendar, Droplets, Shield, CreditCard, PenTool, Trash2, X, Check, Save, Download, ClipboardList
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import ConfirmDialog from './ConfirmDialog';
import Pagination from './Pagination';
import { formatDate } from '../utils/dateFormat';
import { SEGMENTOS_VEHICULOS, vehiculosDelSegmento, type SegmentoVehiculos } from '../utils/segmentoVehiculos';
import { downloadCsv, slugify } from '../utils/csvExport';
import { getEmpresaConfig } from '../data/empresaConfig';
import { genId } from '../utils/id';
import { fmt2 } from '../utils/moneda';
import CambioAceiteFields from './CambioAceiteFields';
import { errorCambioAceite, estadoProximoCambio, normalizarAceite } from '../utils/cambioAceite';
import { ResumenFiltros } from './ChecklistFiltros';
import type { EstadoFiltros } from '../utils/filtrosAceite';
import DisponibilidadVehiculo from './DisponibilidadVehiculo';
import { estaNoDisponible } from '../utils/noDisponible';

interface VehiclesTabProps {
  vehiculos: Vehiculo[];
  ordenesTrabajo?: OrdenTrabajo[];
  /** Check list del cambio de aceite de cada orden: { otId: { aire: true, diesel: false } }. */
  filtrosOT?: Record<string, EstadoFiltros>;
  hasAlquileres?: boolean;
  /** Para avisar de las reservas pendientes al retirar un coche del alquiler. */
  reservas?: Reserva[];
  clientes?: Cliente[];
  onAddVehiculo: (vehiculo: Vehiculo) => void;
  onUpdateVehiculo: (vehiculo: Vehiculo) => void;
  onDeleteVehiculo: (id: string) => void;
}

const OT_ESTADO_LABEL: Record<OTEstado, string> = {
  presupuesto: 'Presupuesto',
  recibido: 'Recibido',
  en_reparacion: 'En reparación',
  listo: 'Listo',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

const OT_ESTADO_COLOR: Record<OTEstado, string> = {
  presupuesto: 'bg-violet-100 text-violet-700',
  recibido: 'bg-slate-100 text-slate-600',
  en_reparacion: 'bg-orange-100 text-orange-700',
  listo: 'bg-cyan-100 text-cyan-700',
  entregado: 'bg-teal-100 text-teal-700',
  cancelado: 'bg-rose-100 text-rose-600',
};

export default function VehiclesTab({
  vehiculos,
  ordenesTrabajo = [],
  filtrosOT = {},
  hasAlquileres = false,
  reservas = [],
  clientes = [],
  onAddVehiculo,
  onUpdateVehiculo,
  onDeleteVehiculo
}: VehiclesTabProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedVehiculo, setSelectedVehiculo] = useSeleccion(vehiculos);
  const [expandedOtId, setExpandedOtId] = useState<string | null>(null);
  const [isAddingOpen, setIsAddingOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  // Form states
  const [formData, setFormData] = useState<Omit<Vehiculo, 'id' | 'fechaRegistro'>>({
    marca: '',
    modelo: '',
    matricula: '',
    bastidor: '',
    kilometraje: '' as unknown as number,
    itvVencimiento: '',
    seguroVencimiento: '',
    impuestoVencimiento: '',
    esFlotaAlquiler: false
  });

  const [editFormData, setEditFormData] = useState<Vehiculo | null>(null);
  const [addFormError, setAddFormError] = useState('');
  const [editFormError, setEditFormError] = useState('');
  const [confirmDialog, setConfirmDialog] = useState<{ isOpen: boolean; vehiculoId: string }>({ isOpen: false, vehiculoId: '' });
  // Filter vehicles
  // Flota propia de 2M o coches de clientes: la lista, las cifras de arriba y el CSV siguen lo elegido.
  const [segmento, setSegmento] = useState<SegmentoVehiculos>('todos');
  const delSegmento = useMemo(() => vehiculosDelSegmento(vehiculos, segmento), [vehiculos, segmento]);

  const filteredVehiculos = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return delSegmento
      .filter(veh =>
        veh.marca.toLowerCase().includes(term) ||
        veh.modelo.toLowerCase().includes(term) ||
        veh.matricula.toLowerCase().includes(term) ||
        veh.bastidor.toLowerCase().includes(term)
      )
      .sort((a, b) => b.id.localeCompare(a.id));
  }, [delSegmento, searchTerm]);

  const paginacion = usePaginacion(filteredVehiculos, 'vehiculos', segmento);
  const pagedVehiculos = paginacion.items;

  // Statistics
  const totalVehiculos = delSegmento.length;
  const DIAS_ALERTA = 30;
  const { itvAlerta, seguroAlerta } = useMemo(() => {
    const hoy = new Date();
    const limite = new Date(hoy.getTime() + DIAS_ALERTA * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    return {
      itvAlerta: delSegmento.filter(v => !!v.itvVencimiento && v.itvVencimiento <= limite).length,
      seguroAlerta: delSegmento.filter(v => !!v.seguroVencimiento && v.seguroVencimiento <= limite).length,
    };
  }, [delSegmento]);

  const handleOpenAdd = () => {
    setFormData({
      marca: '',
      modelo: '',
      matricula: '',
      bastidor: '',
      kilometraje: '' as unknown as number,
      itvVencimiento: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      seguroVencimiento: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      impuestoVencimiento: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
    });
    setIsAddingOpen(true);
  };

  const handleAddSubmit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (!formData.marca || !formData.modelo || !formData.matricula) {
      setAddFormError('Por favor, rellene de forma correcta la Marca, Modelo y Matrícula.');
      return;
    }
    const repetido = datoDuplicado(vehiculos, { id: '', matricula: formData.matricula, bastidor: formData.bastidor });
    if (repetido) {
      setAddFormError(`Ya existe otro vehículo con esa ${repetido}. Revisa que no estés dando de alta el mismo coche dos veces.`);
      return;
    }
    const errorAceite = errorCambioAceite(formData);
    if (errorAceite) { setAddFormError(errorAceite); return; }
    setAddFormError('');
    const nuevo: Vehiculo = {
      ...formData,
      ...normalizarAceite(formData),
      id: genId('veh'),
      fechaRegistro: new Date().toISOString().split('T')[0],
      kilometraje: Number(formData.kilometraje)
    };
    onAddVehiculo(nuevo);
    setIsAddingOpen(false);
  };

  const handleEditClick = (veh: Vehiculo) => {
    setEditFormError('');
    setEditFormData({ ...veh });
    setIsEditing(true);
  };

  const handleEditSubmit = (e: { preventDefault(): void }) => {
    e.preventDefault();
    if (editFormData) {
      const repetido = datoDuplicado(vehiculos, editFormData);
      if (repetido) {
        setEditFormError(`Ya existe otro vehículo con esa ${repetido}.`);
        return;
      }
      const errorAceite = errorCambioAceite(editFormData);
      if (errorAceite) { setEditFormError(errorAceite); return; }
      setEditFormError('');
      const guardado: Vehiculo = { ...editFormData, ...normalizarAceite(editFormData), kilometraje: Number(editFormData.kilometraje) };
      onUpdateVehiculo(guardado);
      setIsEditing(false);
      // Update selected interactive vehicle view if open
      if (selectedVehiculo?.id === editFormData.id) {
        setSelectedVehiculo(guardado);
      }
    }
  };

  // Actualiza una tarifa manteniendo las demás (el precio personalizado de convenios es opcional: vacío = sin convenio).
  const updateAddTarifa = (key: keyof TarifasAlquiler, value: string) =>
    setFormData(fd => ({ ...fd, tarifasAlquiler: cambiarTarifa(fd.tarifasAlquiler, key, value) }));
  const updateEditTarifa = (key: keyof TarifasAlquiler, value: string) =>
    setEditFormData(ef => ef ? { ...ef, tarifasAlquiler: cambiarTarifa(ef.tarifasAlquiler, key, value) } : ef);

  const handleDeleteClick = (id: string) => {
    setConfirmDialog({ isOpen: true, vehiculoId: id });
  };

  const handleDeleteConfirm = () => {
    onDeleteVehiculo(confirmDialog.vehiculoId);
    if (selectedVehiculo?.id === confirmDialog.vehiculoId) setSelectedVehiculo(null);
    setConfirmDialog({ isOpen: false, vehiculoId: '' });
  };

  const handleExportCsv = () => {
    const headers = ['Marca', 'Modelo', 'Matrícula', 'Bastidor', 'Km', 'ITV Vencimiento', 'Seguro Vencimiento', 'Aseguradora', 'Impuesto Vencimiento', 'Fecha Registro', 'Transmisión', 'Fianza (€)', 'Seguro ampliado (€/día)', 'Último cambio de aceite', 'Km del cambio de aceite', 'Próximo cambio de aceite', 'Km del próximo cambio de aceite', 'Propietario'];
    const rows = delSegmento.map(v => [v.marca, v.modelo, v.matricula, v.bastidor, String(v.kilometraje), v.itvVencimiento ?? '', v.seguroVencimiento ?? '', v.aseguradora ?? '', v.impuestoVencimiento ?? '', v.fechaRegistro,
      v.esFlotaAlquiler ? etiquetaTransmision(v.transmision) : '', v.esFlotaAlquiler && v.fianza ? String(v.fianza) : '', v.seguroAmpliadoDia != null ? String(v.seguroAmpliadoDia) : '',
      v.aceiteFecha ?? '', v.aceiteKm != null ? String(v.aceiteKm) : '', v.aceiteProximaFecha ?? '', v.aceiteProximoKm != null ? String(v.aceiteProximoKm) : '', v.esFlotaAlquiler ? 'Flota 2M' : 'Cliente']);
    downloadCsv(`${slugify(getEmpresaConfig().nombre)}_${segmento === 'todos' ? 'vehiculos' : segmento === 'flota' ? 'flota' : 'clientes'}_${new Date().toISOString().slice(0, 10)}.csv`, [headers, ...rows]);
  };

  return (
    <div className="space-y-6" id="vehicles-tab-root">
      {/* Metrics Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4" id="vehicles-metrics-banner">
        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4" id="metric-vehiculos">
          <div className="p-3 bg-blue-50 rounded-xl text-blue-600">
            <Car className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Vehículos</p>
            <h3 className="text-2xl font-bold text-slate-800">{totalVehiculos}</h3>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4" id="metric-itv">
          <div className={`p-3 rounded-xl ${itvAlerta > 0 ? 'bg-amber-50 text-amber-600' : 'bg-slate-50 text-slate-400'}`}>
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">ITV Próxima o Vencida</p>
            <h3 className={`text-2xl font-bold ${itvAlerta > 0 ? 'text-amber-600' : 'text-slate-800'}`}>{itvAlerta}</h3>
            <p className="text-[10px] text-slate-400">en los próximos 30 días</p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm flex items-center gap-4" id="metric-seguro">
          <div className={`p-3 rounded-xl ${seguroAlerta > 0 ? 'bg-rose-50 text-rose-500' : 'bg-slate-50 text-slate-400'}`}>
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Seguro Próximo o Vencido</p>
            <h3 className={`text-2xl font-bold ${seguroAlerta > 0 ? 'text-rose-500' : 'text-slate-800'}`}>{seguroAlerta}</h3>
            <p className="text-[10px] text-slate-400">en los próximos 30 días</p>
          </div>
        </div>
      </div>

      {/* Main split dashboard list + detail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Vehicles list */}
        <div className="lg:col-span-7 bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                <Car className="w-5 h-5 text-blue-600" />
                Flota de Vehículos
              </h2>
              <p className="text-xs text-slate-400">Fichas técnicas centralizadas de Backoffice</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleExportCsv}
                className="px-3 py-2 border border-slate-200 text-slate-600 hover:bg-slate-50 font-medium text-sm rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                title="Exportar a CSV lo que muestra el filtro"
              >
                <Download className="w-4 h-4" /> CSV
              </button>
              <button
                onClick={handleOpenAdd}
                id="btn-add-vehiculo"
                className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm rounded-xl transition duration-150 flex items-center gap-1.5 focus:outline-none cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Alta Vehículo
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por propietario" data-testid="segmento-vehiculos">
            {SEGMENTOS_VEHICULOS.map(o => (
              <button key={o.id} type="button" aria-pressed={segmento === o.id} onClick={() => setSegmento(o.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${segmento === o.id ? 'bg-blue-600 border-blue-600 text-white' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}>
                {o.etiqueta} <span className={segmento === o.id ? 'opacity-80' : 'text-slate-400'}>({vehiculosDelSegmento(vehiculos, o.id).length})</span>
              </button>
            ))}
          </div>

          {/* Search bar */}
          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
              <Search className="w-4 h-4" />
            </span>
            <input
              type="text"
              placeholder="Buscar por marca, modelo, matrícula o bastidor..."
              value={searchTerm}
              onChange={(e) => { setSearchTerm(e.target.value); paginacion.setPage(1); }}
              id="search-vehiculos"
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-slate-50 focus:bg-white transition"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm table-auto border-collapse" id="vehicles-table">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-semibold text-xs uppercase tracking-wider">
                  <th className="py-3 px-2">Vehículo</th>
                  <th className="py-3 px-2">Matrícula</th>
                  <th className="py-3 px-2">Kilometraje</th>
                  <th className="py-3 px-2 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {pagedVehiculos.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center">
                      <Car className="w-8 h-8 text-slate-200 mx-auto mb-2" />
                      <p className="text-xs font-semibold text-slate-400">
                        {searchTerm ? 'Ningún vehículo coincide con la búsqueda.' : segmento !== 'todos' && vehiculos.length > 0 ? 'No hay vehículos en este grupo.' : 'No hay vehículos registrados. Pulse «Alta Vehículo» para empezar.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  pagedVehiculos.map((veh) => (
                    <tr 
                      key={veh.id} 
                      id={`veh-row-${veh.id}`}
                      className={`hover:bg-slate-50/70 transition cursor-pointer ${selectedVehiculo?.id === veh.id ? 'bg-blue-50/40 border-l-2 border-blue-600 font-medium' : ''}`}
                      onClick={() => setSelectedVehiculo(veh)}
                    >
                      <td className="py-3.5 px-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-slate-800">{veh.marca} {veh.modelo}</span>
                            {veh.esFlotaAlquiler && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-blue-100 text-blue-700">Flota 2M</span>}
                            {estaNoDisponible(veh) && <span data-testid="chip-no-disponible" className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700">No disponible</span>}
                            {veh.transmision === 'automatico' && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-violet-100 text-violet-700">Automático</span>}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">{veh.bastidor}</div>
                        </div>
                      </td>
                      <td className="py-3.5 px-2">
                        <span className="inline-block px-2.5 py-0.5 bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-semibold rounded-md">
                          {veh.matricula}
                        </span>
                      </td>
                      <td className="py-3.5 px-2 font-mono text-slate-600 text-xs">
                        {veh.kilometraje.toLocaleString()} km
                      </td>
                      <td className="py-3.5 px-2 text-right space-x-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleEditClick(veh)}
                          id={`btn-edit-${veh.id}`}
                          title="Editar"
                          className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-slate-100 rounded-md transition"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteClick(veh.id)}
                          id={`btn-delete-${veh.id}`}
                          title="Eliminar"
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-slate-100 rounded-md transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            <Pagination {...paginacion.props} />
          </div>
        </div>

        {/* Selected Vehicle Detail - Tech Specs + Maintenance Book */}
        <div className="lg:col-span-5">
          {selectedVehiculo ? (
            <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-6" id={`detail-panel-${selectedVehiculo.id}`}>
              <div className="flex justify-between items-start border-b border-slate-50 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-blue-600 font-bold uppercase tracking-widest">Ficha Técnica Activa</span>
                    {selectedVehiculo.esFlotaAlquiler && hasAlquileres && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700">Flota 2M</span>
                    )}
                  </div>
                  <h3 className="text-xl font-extrabold text-slate-800 font-display">{selectedVehiculo.marca} {selectedVehiculo.modelo}</h3>
                  <p className="text-xs font-mono text-slate-400 mt-0.5">Bastidor: {selectedVehiculo.bastidor}</p>
                </div>
                <button
                  onClick={() => setSelectedVehiculo(null)}
                  title="Cerrar panel"
                  className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-slate-600 rounded-lg transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {selectedVehiculo.esFlotaAlquiler && hasAlquileres && (
                <DisponibilidadVehiculo key={selectedVehiculo.id} vehiculo={selectedVehiculo} reservas={reservas} clientes={clientes} onGuardar={onUpdateVehiculo} />
              )}

              {/* Specs Grid */}
              <div className="grid grid-cols-2 gap-4">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase flex items-center gap-1">
                    <Car className="w-3 h-3 text-blue-500" /> Matrícula
                  </div>
                  <div className="font-mono font-bold text-slate-700 mt-1">{selectedVehiculo.matricula}</div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase flex items-center gap-1">
                    <Wrench className="w-3 h-3 text-blue-500" /> Kilometraje
                  </div>
                  <div className="font-mono font-bold text-slate-700 mt-1">{selectedVehiculo.kilometraje.toLocaleString()} km</div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase flex items-center gap-1">
                    <Calendar className="w-3 h-3 text-amber-500" /> Vencimiento ITV
                  </div>
                  <div className="text-xs font-bold text-slate-700 mt-1 flex items-center gap-1.5">
                    {formatDate(selectedVehiculo.itvVencimiento)}
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                  </div>
                </div>

                <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase flex items-center gap-1">
                    <Shield className="w-3 h-3 text-red-500" /> Seguro
                  </div>
                  <div className="text-xs font-bold text-slate-700 mt-1 flex items-center gap-1.5">
                    {formatDate(selectedVehiculo.seguroVencimiento)}
                    <span className="w-1.5 h-1.5 rounded-full bg-red-400"></span>
                  </div>
                  {selectedVehiculo.aseguradora && (
                    <div className="text-[10px] text-slate-500 mt-0.5">{selectedVehiculo.aseguradora}</div>
                  )}
                </div>

                <div data-testid="ficha-cambio-aceite" className="col-span-2 p-3 bg-slate-50 rounded-xl border border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[10px] text-slate-400 font-semibold uppercase flex items-center gap-1">
                      <Droplets className="w-3 h-3 text-amber-500" /> Cambio de aceite
                    </div>
                    {(() => {
                      const e = estadoProximoCambio(selectedVehiculo.aceiteProximaFecha, new Date().toISOString().slice(0, 10));
                      if (!e || e === 'al_dia') return null;
                      return <span data-testid="estado-cambio-aceite" className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${e === 'vencido' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-800'}`}>{e === 'vencido' ? 'Vencido' : 'Próximo'}</span>;
                    })()}
                  </div>
                  {selectedVehiculo.aceiteFecha || selectedVehiculo.aceiteKm != null || selectedVehiculo.aceiteProximaFecha || selectedVehiculo.aceiteProximoKm != null ? (
                    <div className="text-xs font-semibold text-slate-700 mt-1 space-y-0.5">
                      <div>Último: {selectedVehiculo.aceiteFecha ? formatDate(selectedVehiculo.aceiteFecha) : '—'}{selectedVehiculo.aceiteKm != null && <> · {selectedVehiculo.aceiteKm.toLocaleString('es-ES')} km</>}</div>
                      <div>Próximo cambio: {selectedVehiculo.aceiteProximaFecha ? formatDate(selectedVehiculo.aceiteProximaFecha) : '—'}{selectedVehiculo.aceiteProximoKm != null && <> · o a los {selectedVehiculo.aceiteProximoKm.toLocaleString('es-ES')} km</>}</div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 mt-1">Sin registrar. Se añade al editar el vehículo.</div>
                  )}
                </div>

                <div className="col-span-2 p-3 bg-slate-50 rounded-xl border border-slate-100 flex justify-between items-center">
                  <div>
                    <div className="text-[10px] text-slate-400 font-semibold uppercase flex items-center gap-1">
                      <CreditCard className="w-3 h-3 text-teal-500" /> Impuesto de Circulación
                    </div>
                    <div className="text-xs font-semibold text-slate-700 mt-1">Próxima renovación: {formatDate(selectedVehiculo.impuestoVencimiento)}</div>
                  </div>
                  <span className="text-[10px] text-slate-300 font-mono">Alta: {formatDate(selectedVehiculo.fechaRegistro)}</span>
                </div>
              </div>

              {/* Tarifas de alquiler por temporada */}
              {selectedVehiculo.esFlotaAlquiler && hasAlquileres && (
                <div className="bg-blue-50/50 rounded-xl border border-blue-100 p-4">
                  <div className="text-[10px] text-blue-500 font-semibold uppercase flex items-center gap-1 mb-2">
                    <Calendar className="w-3 h-3 text-blue-500" /> Tarifas de alquiler (€/día)
                  </div>
                  <div className={`grid gap-2 ${precioConvenio(selectedVehiculo.tarifasAlquiler) != null ? 'grid-cols-4' : 'grid-cols-3'}`}>
                    {([
                      { key: 'temporadaAlta' as const, label: 'Alta' },
                      { key: 'temporadaMedia' as const, label: 'Media' },
                      { key: 'temporadaBaja' as const, label: 'Baja' },
                    ]).map(({ key, label }) => {
                      const precio = selectedVehiculo.tarifasAlquiler?.[key];
                      return (
                        <div key={key} className="bg-white rounded-lg border border-blue-100 p-2 text-center">
                          <div className="text-[10px] text-slate-400 font-semibold uppercase">{label}</div>
                          <div className="text-sm font-extrabold text-slate-800 mt-0.5">{precio != null ? `${fmt2(precio)} €` : '—'}</div>
                        </div>
                      );
                    })}
                    {precioConvenio(selectedVehiculo.tarifasAlquiler) != null && (
                      <div data-testid="tarjeta-convenio" className="bg-white rounded-lg border border-amber-200 p-2 text-center">
                        <div className="text-[10px] text-amber-600 font-semibold uppercase">Convenio</div>
                        <div className="text-sm font-extrabold text-slate-800 mt-0.5">{fmt2(precioConvenio(selectedVehiculo.tarifasAlquiler) ?? 0)} €</div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Condiciones de alquiler: transmisión, fianza y seguro */}
              {selectedVehiculo.esFlotaAlquiler && hasAlquileres && (
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'Transmisión', valor: etiquetaTransmision(selectedVehiculo.transmision) },
                    { label: 'Fianza habitual', valor: selectedVehiculo.fianza ? `${fmt2(selectedVehiculo.fianza)} €` : '—' },
                    { label: 'Seguro ampliado', valor: selectedVehiculo.seguroAmpliadoDia != null ? `${fmt2(selectedVehiculo.seguroAmpliadoDia)} €/día` : 'No ofrece' },
                  ].map(({ label, valor }) => (
                    <div key={label} className="bg-white rounded-lg border border-blue-100 p-2 text-center">
                      <div className="text-[10px] text-slate-400 font-semibold uppercase">{label}</div>
                      <div className="text-sm font-extrabold text-slate-800 mt-0.5">{valor}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Historial de Órdenes de Trabajo */}
              {(() => {
                const otsVehiculo = ordenesTrabajo
                  .filter(ot => ot.vehiculoId === selectedVehiculo.id)
                  .sort((a, b) => b.fechaActualizacion.localeCompare(a.fechaActualizacion));
                return (
                  <div className="bg-slate-50/60 rounded-xl border border-slate-100 p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <ClipboardList className="w-4 h-4 text-slate-500" />
                        <span className="text-sm font-bold text-slate-700">Historial de visitas al taller</span>
                      </div>
                      <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">{otsVehiculo.length} visitas</span>
                    </div>
                    {otsVehiculo.length === 0 ? (
                      <p className="text-xs text-slate-400 italic text-center py-3">Sin órdenes de trabajo registradas</p>
                    ) : (
                      <div className="space-y-2">
                        {otsVehiculo.map(ot => {
                          const isOpen = expandedOtId === ot.id;
                          return (
                            <div key={ot.id} className="bg-white rounded-lg border border-slate-100 overflow-hidden">
                              {/* Cabecera clicable */}
                              <button
                                onClick={() => setExpandedOtId(isOpen ? null : ot.id)}
                                className="w-full text-left p-3 hover:bg-slate-50 transition"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="text-xs font-mono font-bold text-slate-400 shrink-0">{ot.numero}</span>
                                    <span className="text-xs text-slate-700 truncate">{ot.descripcionProblema}</span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${OT_ESTADO_COLOR[ot.estado]}`}>
                                      {OT_ESTADO_LABEL[ot.estado]}
                                    </span>
                                    <span className="text-[10px] text-slate-400">{isOpen ? '▲' : '▼'}</span>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between mt-1 text-[10px] text-slate-400">
                                  <span>{formatDate(ot.fechaRecepcion)}</span>
                                  <span className="font-semibold text-slate-600">{fmt2(ot.total)} €</span>
                                </div>
                              </button>

                              {/* Check list del cambio de aceite: siempre a la vista en la visita */}
                              {ot.esCambioAceite && (
                                <div className="px-3 pb-3 -mt-1">
                                  <ResumenFiltros estado={filtrosOT[ot.id]} />
                                </div>
                              )}

                              {/* Historial expandido */}
                              {isOpen && (
                                <div className="border-t border-slate-100 px-3 pb-3 pt-2 bg-slate-50/50">
                                  <p className="text-[10px] font-semibold text-slate-400 uppercase mb-2">Historial de la OT</p>
                                  {ot.historial.length === 0 ? (
                                    <p className="text-xs text-slate-400 italic">Sin eventos registrados</p>
                                  ) : (
                                    <div className="relative pl-4">
                                      <div className="absolute left-1.5 top-1 bottom-1 w-px bg-slate-200" />
                                      {ot.historial.map((ev, idx) => {
                                        const prev = ot.historial[idx - 1];
                                        let diffLabel = '';
                                        if (prev) {
                                          const ms = new Date(ev.fecha).getTime() - new Date(prev.fecha).getTime();
                                          const mins = Math.round(ms / 60000);
                                          if (mins < 60) diffLabel = `${mins}m después`;
                                          else if (mins < 1440) diffLabel = `${Math.round(mins / 60)}h después`;
                                          else diffLabel = `${Math.round(mins / 1440)}d después`;
                                        }
                                        return (
                                          <div key={idx} className="mb-2 last:mb-0">
                                            {diffLabel && (
                                              <p className="text-[9px] text-slate-300 ml-2 mb-0.5">↓ {diffLabel}</p>
                                            )}
                                            <div className="flex items-start gap-2">
                                              <div className="w-2 h-2 rounded-full bg-blue-400 border-2 border-white shadow-sm mt-0.5 shrink-0 -ml-3" />
                                              <div>
                                                <p className="text-xs text-slate-700 leading-snug">{ev.descripcion}</p>
                                                <p className="text-[10px] text-slate-400">
                                                  {new Date(ev.fecha).toLocaleDateString('es-ES')} · {new Date(ev.fecha).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                                                </p>
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="bg-white p-12 rounded-2xl border border-slate-100 shadow-sm text-center flex flex-col items-center justify-center space-y-3 text-slate-400 h-full min-h-[400px]">
              <div className="p-4 bg-slate-50 rounded-full border border-slate-100">
                <Car className="w-10 h-10 text-slate-300" />
              </div>
              <h4 className="text-sm font-bold text-slate-700">Ficha Técnica e Historial Detallado</h4>
              <p className="text-xs max-w-xs">
                Seleccione un coche de la lista de la izquierda para ver su ficha técnica centralizada, libro de mantenimiento cronológico y alertas asociadas.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* MODAL: ADD VEHICLE */}
      <AnimatePresence>
        {isAddingOpen && (
          <ModalShell id="add-vehicle-modal" titulo="Alta de Nuevo Vehículo" icono={<Car className="w-5 h-5 text-blue-600" />} onClose={() => setIsAddingOpen(false)}>
              <form onSubmit={handleAddSubmit} className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Marca *</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={formData.marca}
                      onChange={e => setFormData({ ...formData, marca: e.target.value })}
                      placeholder="e.g. Toyota"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Modelo *</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={formData.modelo}
                      onChange={e => setFormData({ ...formData, modelo: e.target.value })}
                      placeholder="e.g. Auris"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Matrícula *</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={formData.matricula}
                      onChange={e => setFormData({ ...formData, matricula: e.target.value.toUpperCase() })}
                      placeholder="e.g. 1234-XYZ"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Número de Bastidor (VIN)</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={formData.bastidor}
                      onChange={e => setFormData({ ...formData, bastidor: e.target.value.toUpperCase() })}
                      placeholder="17 caracteres alfanuméricos"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase">Kilometraje actual (km)</label>
                  <input
                    type="number"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                    value={formData.kilometraje === ('' as unknown as number) ? '' : formData.kilometraje}
                    onChange={e => setFormData({ ...formData, kilometraje: e.target.value === '' ? '' as unknown as number : Number(e.target.value) })}
                    placeholder="0"
                    required
                    min="0"
                  />
                </div>

                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest font-display">Fechas de Control de Alertas</h4>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase">Vto. ITV</label>
                      <input
                        type="date"
                        className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formData.itvVencimiento}
                        onChange={e => setFormData({ ...formData, itvVencimiento: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase">Vto. Seguro</label>
                      <input
                        type="date"
                        className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formData.seguroVencimiento}
                        onChange={e => setFormData({ ...formData, seguroVencimiento: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase">Vto. Impuestos</label>
                      <input
                        type="date"
                        className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={formData.impuestoVencimiento}
                        onChange={e => setFormData({ ...formData, impuestoVencimiento: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase">Aseguradora</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={formData.aseguradora ?? ''}
                      onChange={e => setFormData({ ...formData, aseguradora: e.target.value })}
                      placeholder="Ej.: Mutua, FIATC…"
                    />
                  </div>
                  <CambioAceiteFields idBase="alta" valor={formData} onChange={c => setFormData(fd => ({ ...fd, ...c }))} />
                </div>

                {hasAlquileres && (
                  <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={formData.esFlotaAlquiler ?? false}
                        onChange={e => setFormData({ ...formData, esFlotaAlquiler: e.target.checked, ...(e.target.checked && formData.fianza == null ? CONDICIONES_POR_DEFECTO : {}) })}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-xs font-bold text-blue-800">Vehículo de alquiler</span>
                    </label>
                    <p className="text-[11px] text-blue-500 mt-1 ml-6">Solo los vehículos marcados aparecerán disponibles en Alquileres y Contratos.</p>

                    {formData.esFlotaAlquiler && (
                      <div className="mt-3 ml-6">
                        <p className="text-[11px] font-bold text-blue-800 mb-1.5">Tarifas por temporada (€/día)</p>
                        <div className="grid grid-cols-3 gap-2">
                          {([
                            { key: 'temporadaAlta' as const, label: 'Alta' },
                            { key: 'temporadaMedia' as const, label: 'Media' },
                            { key: 'temporadaBaja' as const, label: 'Baja' },
                          ]).map(({ key, label }) => (
                            <div key={key}>
                              <label className="block text-[10px] font-semibold text-blue-700 mb-0.5">{label}</label>
                              <div className="relative">
                                <InputPrecio
                                  
                                  value={formData.tarifasAlquiler?.[key] ?? ''}
                                  onChange={e => updateAddTarifa(key, e.target.value)}
                                  className="w-full border border-blue-200 rounded-lg pl-2 pr-6 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                                  placeholder="0"
                                />
                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">€</span>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="mt-2.5" data-testid="campo-precio-convenio">
                          <label htmlFor="precio-convenio-alta" className="block text-[10px] font-semibold text-blue-700 mb-0.5">Precio personalizado — convenios con clientes (opcional)</label>
                          <div className="relative sm:max-w-[14rem]">
                            <InputPrecio
                              id="precio-convenio-alta"
                              
                              value={formData.tarifasAlquiler?.precioPersonalizado ?? ''}
                              onChange={e => updateAddTarifa('precioPersonalizado', e.target.value)}
                              className="w-full border border-blue-200 rounded-lg pl-2 pr-12 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                              placeholder="Sin convenio"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">€/día</span>
                          </div>
                          <p className="text-[10px] text-blue-500 mt-1">Aparece como un botón «Convenio» al crear una reserva con este coche. Déjalo vacío si no hay ningún convenio.</p>
                        </div>
                      </div>
                    )}
                    {formData.esFlotaAlquiler && (
                      <CondicionesAlquilerFields value={formData} onChange={c => setFormData(fd => ({ ...fd, ...c }))} />
                    )}
                  </div>
                )}

                {addFormError && (
                  <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 font-medium">{addFormError}</p>
                )}
                <div className="border-t border-slate-100 pt-4 flex justify-end gap-2 text-sm font-medium">
                  <button
                    type="button"
                    onClick={() => { setIsAddingOpen(false); setAddFormError(''); }}
                    className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 transition text-slate-500"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-4 h-4" /> Guardar Nuevo
                  </button>
                </div>
              </form>
          </ModalShell>
        )}
      </AnimatePresence>

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title="Eliminar vehículo"
        message="¿Está completamente seguro de eliminar este vehículo? Se borrará su ficha técnica e historial de mantenimiento."
        confirmLabel="Sí, eliminar"
        variant="danger"
        onConfirm={handleDeleteConfirm}
        onCancel={() => setConfirmDialog({ isOpen: false, vehiculoId: '' })}
      />

      {/* MODAL: EDIT VEHICLE */}
      <AnimatePresence>
        {isEditing && editFormData && (
          <ModalShell id="edit-vehicle-modal" titulo="Editar Vehículo" icono={<PenTool className="w-5 h-5 text-blue-600" />} onClose={() => setIsEditing(false)}>
              <form onSubmit={handleEditSubmit} className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Marca *</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={editFormData.marca}
                      onChange={e => setEditFormData({ ...editFormData, marca: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Modelo *</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={editFormData.modelo}
                      onChange={e => setEditFormData({ ...editFormData, modelo: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Matrícula *</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={editFormData.matricula}
                      onChange={e => setEditFormData({ ...editFormData, matricula: e.target.value.toUpperCase() })}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase">Número de Bastidor (VIN)</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={editFormData.bastidor || ''}
                      onChange={e => setEditFormData({ ...editFormData, bastidor: e.target.value.toUpperCase() })}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase">Kilometraje actual (km)</label>
                  <input
                    type="number"
                    className="w-full mt-1 px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                    value={editFormData.kilometraje}
                    onChange={e => setEditFormData({ ...editFormData, kilometraje: Number(e.target.value) })}
                    required
                    min="0"
                  />
                </div>

                <div className="border-t border-slate-100 pt-4 space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest font-display">Fechas de Control de Alertas</h4>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase">Vto. ITV</label>
                      <input
                        type="date"
                        className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={editFormData.itvVencimiento ?? ''}
                        onChange={e => setEditFormData({ ...editFormData, itvVencimiento: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase">Vto. Seguro</label>
                      <input
                        type="date"
                        className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={editFormData.seguroVencimiento ?? ''}
                        onChange={e => setEditFormData({ ...editFormData, seguroVencimiento: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase">Vto. Impuesto</label>
                      <input
                        type="date"
                        className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                        value={editFormData.impuestoVencimiento ?? ''}
                        onChange={e => setEditFormData({ ...editFormData, impuestoVencimiento: e.target.value })}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 uppercase">Aseguradora</label>
                    <input
                      type="text"
                      className="w-full mt-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                      value={editFormData.aseguradora ?? ''}
                      onChange={e => setEditFormData({ ...editFormData, aseguradora: e.target.value })}
                      placeholder="Ej.: Mutua, FIATC…"
                    />
                  </div>
                  <CambioAceiteFields idBase="edicion" valor={editFormData} onChange={c => setEditFormData(ef => ef ? { ...ef, ...c } : ef)} />
                </div>

                {hasAlquileres && (
                  <div className="bg-blue-50 border border-blue-100 rounded-xl p-3">
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={editFormData.esFlotaAlquiler ?? false}
                        onChange={e => setEditFormData({ ...editFormData, esFlotaAlquiler: e.target.checked })}
                        className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-xs font-bold text-blue-800">Vehículo de alquiler</span>
                    </label>
                    <p className="text-[11px] text-blue-500 mt-1 ml-6">Solo los vehículos marcados aparecerán disponibles en Alquileres y Contratos.</p>

                    {editFormData.esFlotaAlquiler && (
                      <div className="mt-3 ml-6">
                        <p className="text-[11px] font-bold text-blue-800 mb-1.5">Tarifas por temporada (€/día)</p>
                        <div className="grid grid-cols-3 gap-2">
                          {([
                            { key: 'temporadaAlta' as const, label: 'Alta' },
                            { key: 'temporadaMedia' as const, label: 'Media' },
                            { key: 'temporadaBaja' as const, label: 'Baja' },
                          ]).map(({ key, label }) => (
                            <div key={key}>
                              <label className="block text-[10px] font-semibold text-blue-700 mb-0.5">{label}</label>
                              <div className="relative">
                                <InputPrecio
                                  
                                  value={editFormData.tarifasAlquiler?.[key] ?? ''}
                                  onChange={e => updateEditTarifa(key, e.target.value)}
                                  className="w-full border border-blue-200 rounded-lg pl-2 pr-6 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                                  placeholder="0"
                                />
                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">€</span>
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className="mt-2.5" data-testid="campo-precio-convenio">
                          <label htmlFor="precio-convenio-edicion" className="block text-[10px] font-semibold text-blue-700 mb-0.5">Precio personalizado — convenios con clientes (opcional)</label>
                          <div className="relative sm:max-w-[14rem]">
                            <InputPrecio
                              id="precio-convenio-edicion"
                              
                              value={editFormData.tarifasAlquiler?.precioPersonalizado ?? ''}
                              onChange={e => updateEditTarifa('precioPersonalizado', e.target.value)}
                              className="w-full border border-blue-200 rounded-lg pl-2 pr-12 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                              placeholder="Sin convenio"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400">€/día</span>
                          </div>
                          <p className="text-[10px] text-blue-500 mt-1">Aparece como un botón «Convenio» al crear una reserva con este coche. Déjalo vacío si no hay ningún convenio.</p>
                        </div>
                      </div>
                    )}
                    {editFormData.esFlotaAlquiler && (
                      <CondicionesAlquilerFields value={editFormData} onChange={c => setEditFormData(ef => ef ? { ...ef, ...c } : ef)} />
                    )}
                  </div>
                )}

                {editFormError && (
                  <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 font-medium">{editFormError}</p>
                )}

                <div className="border-t border-slate-100 pt-4 flex justify-end gap-2 text-sm font-medium">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-4 py-2 border border-slate-200 rounded-xl hover:bg-slate-50 transition text-slate-500"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition flex items-center gap-1 cursor-pointer"
                  >
                    <Save className="w-4 h-4" /> Guardar Cambios
                  </button>
                </div>
              </form>
          </ModalShell>
        )}
      </AnimatePresence>
    </div>
  );
}
