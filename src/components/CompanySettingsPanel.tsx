import React, { useState, useRef } from 'react';
import ModalShell from './ModalShell';
import { Upload, RotateCcw, Check, Building2, Wrench, Plus, Edit2, Trash2, Link2, Copy, MessageCircle, Ban, Palette, Package, ClipboardList } from 'lucide-react';
import { EmpresaConfig, DEFAULT_EMPRESA_CONFIG } from '../data/empresaConfig';
import { genId } from '../utils/id';
import { Tecnico, Complemento, ServicioTaller } from '../types';
import ComplementosPanel from './ComplementosPanel';
import ServiciosPanel from './ServiciosPanel';
import { contrastText } from '../utils/color';
import { crearEnlaceTecnico, revocarEnlaceTecnico } from '../data/tecnicosDb';
import { enlaceWhatsApp, mensajeEnlaceMecanico } from '../utils/tallerMecanico';
import { formatDate } from '../utils/dateFormat';

interface Props {
  config: EmpresaConfig;
  onSave: (config: EmpresaConfig) => void;
  tecnicos: Tecnico[];
  onAddTecnico: (t: Tecnico) => void;
  onUpdateTecnico: (t: Tecnico) => void;
  onDeleteTecnico: (id: string) => void;
  /** El enlace del mecánico se creó (fecha) o se revocó (null): para reflejarlo en la lista. */
  onEnlaceTecnico: (id: string, creadoEn: string | null) => void;
  complementos: Complemento[];
  onAddComplemento: (c: Complemento) => void;
  onUpdateComplemento: (c: Complemento) => void;
  onDeleteComplemento: (id: string) => void;
  /** Servicios del taller con precio, para las líneas de mano de obra de las órdenes. */
  servicios?: ServicioTaller[];
  onAddServicio?: (s: ServicioTaller) => void;
  onUpdateServicio?: (s: ServicioTaller) => void;
  onDeleteServicio?: (id: string) => void;
  /** Sección que se abre primero (por defecto, los datos de la empresa). */
  seccionInicial?: Seccion;
  onClose: () => void;
}

export type Seccion = 'empresa' | 'apariencia' | 'taller' | 'servicios' | 'alquiler';

const SECCIONES: { id: Seccion; titulo: string; descripcion: string; icono: typeof Building2 }[] = [
  { id: 'empresa', titulo: 'Datos de la empresa', descripcion: 'Identidad, datos fiscales y contacto. Salen en los contratos y las facturas.', icono: Building2 },
  { id: 'apariencia', titulo: 'Logo y color', descripcion: 'La imagen de la empresa en la aplicación y en los documentos.', icono: Palette },
  { id: 'taller', titulo: 'Taller y técnicos', descripcion: 'Capacidad del taller y mecánicos, con su enlace personal para ver y marcar sus trabajos.', icono: Wrench },
  { id: 'servicios', titulo: 'Servicios del taller', descripcion: 'Servicios con su precio (mano de obra, cambio de aceite, pre-ITV…) para añadirlos rápido a las órdenes.', icono: ClipboardList },
  { id: 'alquiler', titulo: 'Complementos', descripcion: 'Sillitas, baca, portabicicletas… que se pueden añadir a una reserva manual.', icono: Package },
];

const BRAND_COLORS = [
  { label: 'Azul',       value: '#2563eb' },
  { label: 'Índigo',     value: '#4f46e5' },
  { label: 'Violeta',    value: '#7c3aed' },
  { label: 'Rosa',       value: '#db2777' },
  { label: 'Rojo',       value: '#dc2626' },
  { label: 'Naranja',    value: '#ea580c' },
  { label: 'Ámbar',      value: '#d97706' },
  { label: 'Verde',      value: '#16a34a' },
  { label: 'Teal',       value: '#0d9488' },
  { label: 'Cian',       value: '#0891b2' },
  { label: 'Slate',      value: '#475569' },
  { label: 'Negro',      value: '#111827' },
];

export default function CompanySettingsPanel({ config, onSave, tecnicos, onAddTecnico, onUpdateTecnico, onDeleteTecnico, onEnlaceTecnico, complementos, onAddComplemento, onUpdateComplemento, onDeleteComplemento, servicios = [], onAddServicio = () => undefined, onUpdateServicio = () => undefined, onDeleteServicio = () => undefined, seccionInicial = 'empresa', onClose }: Props) {
  const [seccion, setSeccion] = useState<Seccion>(seccionInicial);
  const [draft, setDraft] = useState<EmpresaConfig>({ ...config });
  const [saved, setSaved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Técnicos (viven en App/Supabase; aquí solo se editan vía callbacks)
  const [tecnicoForm, setTecnicoForm] = useState<{ nombre: string; especialidad: string; telefono: string; activo: boolean; error: string } | null>(null);
  const [editingTecnicoId, setEditingTecnicoId] = useState<string | null>(null);
  // Enlace del mecánico recién creado (solo se puede ver ahora), operación en curso y confirmación pendiente.
  const [enlaceNuevo, setEnlaceNuevo] = useState<{ tecnicoId: string; url: string } | null>(null);
  const [enlaceOcupado, setEnlaceOcupado] = useState<string | null>(null);
  const [enlaceError, setEnlaceError] = useState('');
  // Técnico para el que se pide confirmar el borrado (se pregunta antes de eliminar: no se puede deshacer).
  const [borrarTecnico, setBorrarTecnico] = useState<string | null>(null);
  const [confirmarEnlace, setConfirmarEnlace] = useState<{ id: string; tipo: 'nuevo' | 'revocar' } | null>(null);
  const [copiado, setCopiado] = useState(false);

  const openTecnicoForm = (t?: Tecnico) => {
    setEditingTecnicoId(t?.id ?? null);
    setTecnicoForm({ nombre: t?.nombre ?? '', especialidad: t?.especialidad ?? '', telefono: t?.telefono ?? '', activo: t?.activo ?? true, error: '' });
  };

  const handleSaveTecnico = () => {
    if (!tecnicoForm?.nombre.trim()) return;
    const nombre = tecnicoForm.nombre.trim();
    // Las órdenes se enlazan al técnico por nombre: dos con el mismo nombre se mezclarían los coches.
    if (tecnicos.some(t => t.id !== editingTecnicoId && t.nombre.trim().toLowerCase() === nombre.toLowerCase())) {
      setTecnicoForm({ ...tecnicoForm, error: 'Ya hay un técnico con ese nombre. Usa otro (por ejemplo, con el apellido).' });
      return;
    }
    const datos = { nombre, especialidad: tecnicoForm.especialidad.trim(), telefono: tecnicoForm.telefono.trim() || undefined, activo: tecnicoForm.activo };
    if (editingTecnicoId) {
      const existente = tecnicos.find(t => t.id === editingTecnicoId);
      if (existente) onUpdateTecnico({ ...existente, ...datos });
    } else {
      onAddTecnico({ id: genId('tec'), ...datos });
    }
    setTecnicoForm(null);
    setEditingTecnicoId(null);
  };

  const crearEnlace = async (t: Tecnico) => {
    setConfirmarEnlace(null);
    setEnlaceOcupado(t.id);
    setEnlaceError('');
    try {
      const { token, creadoEn } = await crearEnlaceTecnico(t.id);
      onEnlaceTecnico(t.id, creadoEn);
      setCopiado(false);
      setEnlaceNuevo({ tecnicoId: t.id, url: `${window.location.origin}/?taller=${token}` });
    } catch (err) {
      console.error('Error creando el enlace del mecánico', err);
      setEnlaceError('No se pudo crear el enlace. Inténtalo de nuevo.');
    } finally {
      setEnlaceOcupado(null);
    }
  };

  const revocarEnlace = async (t: Tecnico) => {
    setConfirmarEnlace(null);
    setEnlaceOcupado(t.id);
    setEnlaceError('');
    try {
      await revocarEnlaceTecnico(t.id);
      onEnlaceTecnico(t.id, null);
      if (enlaceNuevo?.tecnicoId === t.id) setEnlaceNuevo(null);
    } catch (err) {
      console.error('Error revocando el enlace del mecánico', err);
      setEnlaceError('No se pudo desactivar el enlace. Inténtalo de nuevo.');
    } finally {
      setEnlaceOcupado(null);
    }
  };

  const copiarEnlace = async () => {
    if (!enlaceNuevo) return;
    try { await navigator.clipboard.writeText(enlaceNuevo.url); setCopiado(true); } catch { setCopiado(false); }
  };

  const set = (field: keyof EmpresaConfig, value: string) =>
    setDraft(prev => ({ ...prev, [field]: value }));

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => set('logoBase64', ev.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handleSave = () => {
    onSave(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const handleReset = () => setDraft({ ...DEFAULT_EMPRESA_CONFIG });
  // Datos de empresa (logo, color, capacidad...) editados y aún sin guardar. Técnicos, servicios y complementos se guardan al momento.
  const hayCambios = JSON.stringify(draft) !== JSON.stringify({ ...DEFAULT_EMPRESA_CONFIG, ...config });

  // Derive initials for logo preview
  const initials = draft.nombre
    .split(' ')
    .slice(0, 2)
    .map(w => w[0])
    .join('')
    .toUpperCase() || '?';

  return (
    <ModalShell
      titulo="Configuración de Empresa"
      icono={<Building2 className="w-5 h-5 text-blue-600" />}
      onClose={onClose}
      ancho="max-w-5xl"
      pie={
        <div className="px-5 py-4 flex items-center justify-between gap-3 bg-slate-50 flex-wrap">
          <div className="flex items-center gap-4 flex-wrap">
            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restaurar datos de empresa por defecto
            </button>
            {hayCambios && (
              <span data-testid="cambios-sin-guardar" className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">
                Cambios sin guardar
              </span>
            )}
          </div>
          <div className="flex gap-2 items-center">
            <span className="hidden md:block text-[11px] text-slate-400 mr-1">Los técnicos, los servicios y los complementos se guardan al momento.</span>
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg border border-slate-200 transition"
            >
              Cerrar
            </button>
            <button
              onClick={handleSave}
              className="px-4 py-2 text-xs font-bold text-white rounded-lg transition flex items-center gap-1.5"
              style={{ backgroundColor: saved ? '#16a34a' : draft.brandColor }}
            >
              {saved ? <><Check className="w-3.5 h-3.5" /> Guardado</> : 'Guardar cambios'}
            </button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col md:flex-row min-h-[34rem]">
        {/* Navegación por secciones */}
        <nav role="tablist" aria-label="Secciones de la configuración" className="md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-slate-100 bg-slate-50/70 p-3 flex md:flex-col gap-1 overflow-x-auto">
          {SECCIONES.map(sec => {
            const Icono = sec.icono;
            const cuenta = sec.id === 'taller' ? tecnicos.length : sec.id === 'servicios' ? servicios.length : sec.id === 'alquiler' ? complementos.length : null;
            const activa = seccion === sec.id;
            return (
              <button
                key={sec.id}
                role="tab"
                id={`tab-${sec.id}`}
                aria-selected={activa}
                aria-controls={`panel-${sec.id}`}
                onClick={() => setSeccion(sec.id)}
                className={`shrink-0 flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-left text-xs font-bold transition cursor-pointer ${activa ? 'bg-white text-slate-900 shadow-sm border border-slate-200' : 'text-slate-500 hover:bg-white/70 hover:text-slate-700 border border-transparent'}`}
              >
                <Icono className={`w-4 h-4 shrink-0 ${activa ? 'text-orange-500' : 'text-slate-400'}`} />
                <span className="whitespace-nowrap md:whitespace-normal">{sec.titulo}</span>
                {cuenta != null && <span className="ml-auto text-[10px] font-bold text-slate-400 bg-slate-100 rounded-full px-1.5 py-0.5">{cuenta}</span>}
              </button>
            );
          })}
        </nav>

        {/* Contenido de la sección */}
        <div role="tabpanel" id={`panel-${seccion}`} aria-labelledby={`tab-${seccion}`} className="flex-1 min-w-0 p-4 md:p-5 space-y-4 bg-slate-50/40">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">{SECCIONES.find(x => x.id === seccion)!.titulo}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{SECCIONES.find(x => x.id === seccion)!.descripcion}</p>
          </div>

          {seccion === 'empresa' && (
            <div className="grid md:grid-cols-2 gap-4" data-testid="seccion-empresa">
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 ">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">Identidad</h3>
                <p className="text-xs text-slate-400 mt-0.5">Cómo se llama la empresa y cómo se presenta.</p>
              </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre de la empresa *</label>
              <input
                type="text"
                value={draft.nombre}
                onChange={e => set('nombre', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                placeholder="Mi Empresa S.L."
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Descripción / Tagline</label>
              <input
                type="text"
                value={draft.tagline}
                onChange={e => set('tagline', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                placeholder="Sistema de gestión de flota..."
              />
            </div>
          
            </section>
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 ">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">Datos fiscales</h3>
                <p className="text-xs text-slate-400 mt-0.5">Se muestran en los contratos de alquiler y en las facturas.</p>
              </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Razón social</label>
              <input
                type="text"
                value={draft.razonSocial}
                onChange={e => set('razonSocial', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                placeholder="Mi Empresa S.L."
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">NIF / CIF</label>
              <input
                type="text"
                value={draft.nif}
                onChange={e => set('nif', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                placeholder="B-00000000"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Dirección fiscal</label>
              <input
                type="text"
                value={draft.direccionFiscal}
                onChange={e => set('direccionFiscal', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                placeholder="Calle Mayor 45, Planta 2, Madrid"
              />
            </div>
          
            </section>
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 md:col-span-2 sm:grid sm:grid-cols-3 sm:gap-3 sm:space-y-0">
              <div className="sm:col-span-3">
                <h3 className="text-sm font-extrabold text-slate-800">Datos de contacto</h3>
                
              </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Correo electrónico</label>
              <input
                type="email"
                value={draft.correo}
                onChange={e => set('correo', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                placeholder="contacto@empresa.com"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Teléfono</label>
              <input
                type="text"
                value={draft.telefono}
                onChange={e => set('telefono', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                placeholder="(+34) 600 000 000"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Sitio web</label>
              <input
                type="text"
                value={draft.web}
                onChange={e => set('web', e.target.value)}
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                placeholder="www.miempresa.com"
              />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:col-span-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Ciudad</label>
                <input
                  type="text"
                  value={draft.ciudad}
                  onChange={e => set('ciudad', e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                  placeholder="Madrid, Barcelona..."
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">País</label>
                <input
                  type="text"
                  value={draft.pais}
                  onChange={e => set('pais', e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
                  placeholder="España"
                />
              </div>
            </div>
          
            </section>
            </div>
          )}

          {seccion === 'apariencia' && (
            <div className="grid lg:grid-cols-2 gap-4 items-start" data-testid="seccion-apariencia">
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 ">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">Logo</h3>
                <p className="text-xs text-slate-400 mt-0.5">Aparece en el menú, en los contratos, en las facturas y en las órdenes.</p>
              </div>
            <div className="flex items-center gap-4">
              <div
                className="w-16 h-16 rounded-xl flex items-center justify-center overflow-hidden shrink-0 shadow-md border border-slate-200"
                style={{ backgroundColor: draft.brandColor }}
              >
                {draft.logoBase64 ? (
                  <img src={draft.logoBase64} alt="logo" className="w-full h-full object-contain" />
                ) : (
                  <span className="text-white font-black text-xl tracking-tighter">{initials}</span>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <button
                  onClick={() => fileRef.current?.click()}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold rounded-lg border border-blue-200 transition"
                >
                  <Upload className="w-3.5 h-3.5" /> Subir imagen
                </button>
                {draft.logoBase64 && (
                  <button
                    onClick={() => set('logoBase64', '')}
                    className="text-xs text-slate-400 hover:text-rose-500 transition text-left"
                  >
                    Eliminar logo
                  </button>
                )}
                <p className="text-[10px] text-slate-400">PNG, JPG o SVG — máx. 2 MB</p>
              </div>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleLogoUpload} />
            </div>
          
            </section>
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 ">
              <div>
                <h3 className="text-sm font-extrabold text-slate-800">Color de marca</h3>
                <p className="text-xs text-slate-400 mt-0.5">Colorea los botones y el encabezado de la aplicación.</p>
              </div>
            {/* Preset palette */}
            <div className="grid grid-cols-6 gap-2 mb-3">
              {BRAND_COLORS.map(c => (
                <button
                  key={c.value}
                  title={c.label}
                  onClick={() => set('brandColor', c.value)}
                  className="w-8 h-8 rounded-lg border-2 transition-transform hover:scale-110 shadow-sm"
                  style={{
                    backgroundColor: c.value,
                    borderColor: draft.brandColor === c.value ? '#ffffff' : 'transparent',
                    outline: draft.brandColor === c.value ? `2px solid ${c.value}` : 'none',
                    outlineOffset: '1px',
                  }}
                />
              ))}
            </div>

            {/* Custom color picker */}
            <div className="flex items-center gap-3">
              <input
                type="color"
                value={draft.brandColor}
                onChange={e => set('brandColor', e.target.value)}
                className="w-10 h-10 rounded-lg border border-slate-200 cursor-pointer p-0.5"
              />
              <div>
                <p className="text-xs text-slate-500">Color personalizado</p>
                <p className="text-xs font-mono text-slate-700">{draft.brandColor}</p>
              </div>
            </div>

            {/* Live preview */}
            {(() => {
              const previewText = contrastText(draft.brandColor);
              return (
                <div className="mt-4 rounded-xl overflow-hidden border border-slate-200 shadow-sm">
                  <div className="px-4 py-3 text-xs flex items-center gap-2.5" style={{ backgroundColor: draft.brandColor, color: previewText }}>
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center font-black text-sm shrink-0"
                      style={{ backgroundColor: `${previewText === '#ffffff' ? '#00000033' : '#ffffff33'}`, color: previewText }}
                    >
                      {initials}
                    </div>
                    <div>
                      <p className="font-bold leading-tight">{draft.nombre || 'Nombre empresa'}</p>
                      <p className="text-[9px] opacity-70">{draft.tagline || 'Descripción'}</p>
                    </div>
                    <div className="ml-auto flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10px] font-bold" style={{ backgroundColor: `${previewText === '#ffffff' ? '#00000033' : '#ffffff33'}` }}>
                      ✉ {draft.correo || 'correo@empresa.com'}
                    </div>
                  </div>
                  <div className="px-4 py-2 bg-white text-[10px] text-slate-500 flex items-center gap-2">
                    <span className="font-semibold" style={{ color: draft.brandColor }}>Vista previa del header</span>
                    <span className="ml-auto font-mono">{draft.brandColor} · texto {previewText === '#ffffff' ? 'blanco' : 'negro'}</span>
                  </div>
                </div>
              );
            })()}
          
            </section>
            </div>
          )}

          {seccion === 'taller' && (
            <div className="space-y-4" data-testid="seccion-taller">
        {/* Capacidad del taller */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2">
          <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-orange-500" /> Capacidad del taller
          </h3>
          <label className="block text-xs font-semibold text-slate-600">Vehículos que caben a la vez</label>
          <input
            type="number"
            min="0"
            step="1"
            value={draft.capacidadTaller || ''}
            onChange={e => setDraft(prev => ({ ...prev, capacidadTaller: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))}
            className="w-32 border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
            placeholder="Sin límite"
          />
          <p className="text-[11px] text-slate-400">La Agenda muestra cuántos vehículos hay en el taller frente a este número y avisa al acercarse o pasarse. Déjalo vacío si no quieres límite.</p>
        </section>
        {/* Técnicos */}
            <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-orange-500" /> Técnicos del taller
            </h3>
            <button
              onClick={() => openTecnicoForm()}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold rounded-lg transition cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Añadir
            </button>
          </div>

          {tecnicoForm !== null && (
            <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 space-y-2">
              <input
                type="text"
                value={tecnicoForm.nombre}
                onChange={e => setTecnicoForm(f => f ? { ...f, nombre: e.target.value } : f)}
                placeholder="Nombre del técnico *"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
              <input
                type="text"
                value={tecnicoForm.especialidad}
                onChange={e => setTecnicoForm(f => f ? { ...f, especialidad: e.target.value } : f)}
                placeholder="Especialidad (opcional)"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
              <input
                type="tel"
                value={tecnicoForm.telefono}
                onChange={e => setTecnicoForm(f => f ? { ...f, telefono: e.target.value } : f)}
                placeholder="Teléfono con prefijo, para WhatsApp (opcional)"
                className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                <input type="checkbox" checked={tecnicoForm.activo} onChange={e => setTecnicoForm(f => f ? { ...f, activo: e.target.checked } : f)} />
                Activo (si se desmarca, su enlace del taller deja de funcionar)
              </label>
              {tecnicoForm.error && <p role="alert" className="text-xs font-semibold text-rose-600">{tecnicoForm.error}</p>}
              <div className="flex gap-2 justify-end">
                <button onClick={() => { setTecnicoForm(null); setEditingTecnicoId(null); }} className="px-3 py-1.5 text-xs font-semibold text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition cursor-pointer">Cancelar</button>
                <button onClick={handleSaveTecnico} className="px-3 py-1.5 text-xs font-bold text-white bg-orange-500 hover:bg-orange-600 rounded-lg transition flex items-center gap-1 cursor-pointer">
                  <Check className="w-3 h-3" /> Guardar
                </button>
              </div>
            </div>
          )}

          {tecnicos.length === 0 ? (
            <p className="text-xs text-slate-400 italic text-center py-3">Sin técnicos registrados.</p>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
              {tecnicos.map(t => (
                <div key={t.id} className="bg-slate-50 border border-slate-100 rounded-xl px-3 py-2.5 space-y-2" data-testid="fila-tecnico">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-slate-700">{t.nombre}{!t.activo && <span className="ml-2 text-[10px] font-bold text-slate-400 uppercase">Inactivo</span>}</p>
                      {(t.especialidad || t.telefono) && <p className="text-xs text-slate-400">{[t.especialidad, t.telefono].filter(Boolean).join(' · ')}</p>}
                    </div>
                    <div className="flex gap-1">
                      <button onClick={() => openTecnicoForm(t)} aria-label={`Editar ${t.nombre}`} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition cursor-pointer"><Edit2 className="w-3.5 h-3.5" /></button>
                      <button onClick={() => setBorrarTecnico(t.id)} aria-label={`Eliminar ${t.nombre}`} className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                    </div>
                  </div>

                  {borrarTecnico === t.id && (
                    <div data-testid="confirmar-borrar-tecnico" role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 space-y-2">
                      <p className="text-xs font-semibold text-rose-900">¿Eliminar a {t.nombre}? No se puede deshacer.</p>
                      <p className="text-[11px] text-rose-800">
                        {t.enlaceCreadoEn ? 'Su enlace del taller dejará de funcionar. ' : ''}Las órdenes que tenga asignadas se quedan a su nombre y nadie las verá en su lista hasta que las asignes a otro mecánico.
                        {t.activo ? ' Si solo quieres que deje de trabajar, mejor edítalo y desmarca «Activo».' : ''}
                      </p>
                      <div className="flex gap-2 text-[11px] font-bold">
                        <button onClick={() => { onDeleteTecnico(t.id); setBorrarTecnico(null); }} className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white cursor-pointer">Sí, eliminar</button>
                        <button onClick={() => setBorrarTecnico(null)} className="px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-600 cursor-pointer">No, conservar</button>
                      </div>
                    </div>
                  )}

                  {/* Enlace personal del mecánico */}
                  <div className="flex items-center gap-2 flex-wrap text-[11px]">
                    <Link2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    {t.enlaceCreadoEn
                      ? <span className="font-semibold text-emerald-700">Enlace activo desde {formatDate(t.enlaceCreadoEn.slice(0, 10))}</span>
                      : <span className="text-slate-400">Sin enlace del taller</span>}
                    {confirmarEnlace?.id === t.id ? (
                      <span className="flex items-center gap-1.5">
                        <span className="font-semibold text-amber-700">{confirmarEnlace.tipo === 'nuevo' ? 'El enlace actual dejará de funcionar.' : '¿Desactivar su enlace?'}</span>
                        <button onClick={() => (confirmarEnlace.tipo === 'nuevo' ? void crearEnlace(t) : void revocarEnlace(t))} className="px-2 py-1 rounded-md bg-amber-500 text-white font-bold cursor-pointer">Sí</button>
                        <button onClick={() => setConfirmarEnlace(null)} className="px-2 py-1 rounded-md border border-slate-300 text-slate-600 font-bold cursor-pointer">No</button>
                      </span>
                    ) : (
                      <>
                        <button disabled={enlaceOcupado === t.id}
                          onClick={() => (t.enlaceCreadoEn ? setConfirmarEnlace({ id: t.id, tipo: 'nuevo' }) : void crearEnlace(t))}
                          className="px-2 py-1 rounded-md bg-orange-500 hover:bg-orange-600 text-white font-bold cursor-pointer disabled:opacity-60">
                          {enlaceOcupado === t.id ? 'Creando…' : t.enlaceCreadoEn ? 'Nuevo enlace' : 'Crear enlace'}
                        </button>
                        {t.enlaceCreadoEn && (
                          <button onClick={() => setConfirmarEnlace({ id: t.id, tipo: 'revocar' })} className="px-2 py-1 rounded-md border border-slate-300 text-slate-600 font-bold inline-flex items-center gap-1 cursor-pointer">
                            <Ban className="w-3 h-3" /> Desactivar
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {enlaceNuevo?.tecnicoId === t.id && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-2.5 space-y-2" data-testid="enlace-nuevo">
                      <p className="text-[11px] font-semibold text-emerald-900">Este enlace solo se muestra ahora. Envíaselo a {t.nombre}; si lo pierdes, crea uno nuevo.</p>
                      <input readOnly value={enlaceNuevo.url} onFocus={e => e.currentTarget.select()} aria-label="Enlace del mecánico"
                        className="w-full px-2 py-1.5 border border-emerald-200 rounded-md text-[11px] font-mono bg-white" />
                      <div className="flex gap-2 flex-wrap">
                        <button onClick={copiarEnlace} className="px-2.5 py-1.5 rounded-md bg-slate-800 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer">
                          {copiado ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />} {copiado ? 'Copiado' : 'Copiar'}
                        </button>
                        <a href={enlaceWhatsApp(t.telefono, mensajeEnlaceMecanico({ nombre: t.nombre, empresa: config.nombre, enlace: enlaceNuevo.url }))} target="_blank" rel="noreferrer"
                          className="px-2.5 py-1.5 rounded-md bg-green-600 hover:bg-green-500 text-white text-[11px] font-bold inline-flex items-center gap-1">
                          <MessageCircle className="w-3 h-3" /> Enviar por WhatsApp
                        </a>
                        <button onClick={() => setEnlaceNuevo(null)} className="px-2.5 py-1.5 rounded-md border border-slate-300 text-slate-600 text-[11px] font-bold cursor-pointer">Ocultar</button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
              {enlaceError && <p role="alert" className="text-xs font-semibold text-rose-600">{enlaceError}</p>}
            </div>
          )}
        </section>
            </div>
          )}

          {seccion === 'servicios' && (
            <div className="bg-white border border-slate-200 rounded-2xl" data-testid="seccion-servicios">
              <ServiciosPanel servicios={servicios} onAdd={onAddServicio} onUpdate={onUpdateServicio} onDelete={onDeleteServicio} />
            </div>
          )}

          {seccion === 'alquiler' && (
            <div className="bg-white border border-slate-200 rounded-2xl" data-testid="seccion-alquiler">
              <ComplementosPanel complementos={complementos} onAdd={onAddComplemento} onUpdate={onUpdateComplemento} onDelete={onDeleteComplemento} />
            </div>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
