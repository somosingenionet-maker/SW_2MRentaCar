-- ============================================================================
-- SW_2M · Esquema de base de datos (Supabase / PostgreSQL)
-- App exclusiva de 2M Rent a Car — un solo cliente (sin multi-tenant).
--
-- Convención: columnas escalares en snake_case; las sub-listas/objetos
-- anidados (líneas, historial, interacciones, tarifas, módulos) van en
-- columnas JSONB conservando sus claves camelCase tal cual las usa la app.
-- La capa de datos hace una conversión superficial snake<->camel.
--
-- Ejecutar en: Supabase → SQL Editor → New query → pegar todo → Run.
-- Es idempotente (se puede volver a ejecutar sin romper nada).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. TABLAS DE NEGOCIO
-- ---------------------------------------------------------------------------

create table if not exists public.empresa_config (
  id                integer primary key default 1 check (id = 1),
  nombre            text not null default '',
  tagline           text not null default '',
  razon_social      text not null default '',
  nif               text not null default '',
  direccion_fiscal  text not null default '',
  correo            text not null default '',
  telefono          text not null default '',
  web               text not null default '',
  ciudad            text not null default '',
  pais              text not null default '',
  brand_color       text not null default '#C38DD6',
  logo_base64       text not null default ''
);

create table if not exists public.vehiculos (
  id                    text primary key,
  marca                 text not null,
  modelo                text not null,
  anio                  integer,
  color                 text,
  combustible           text,
  matricula             text not null,
  bastidor              text,
  kilometraje           integer not null default 0,
  itv_vencimiento       text,
  seguro_vencimiento    text,
  impuesto_vencimiento  text,
  fecha_registro        text,
  es_flota_alquiler     boolean not null default false,
  tarifas_alquiler      jsonb
);

create table if not exists public.clientes (
  id                   text primary key,
  nombre               text not null,
  apellidos            text not null,
  nif_nie_pasaporte    text not null default '',
  correo               text not null default '',
  telefono             text not null default '',
  direccion            text not null default '',
  ciudad               text,
  pais                 text,
  es_cliente_alquiler  boolean not null default false,
  interacciones        jsonb not null default '[]'::jsonb,
  fecha_registro       text,
  vehiculos_asociados  jsonb not null default '[]'::jsonb
);

create table if not exists public.intervenciones (
  id                          text primary key,
  vehiculo_id                 text not null,
  tipo                        text not null,
  descripcion                 text not null default '',
  items                       jsonb,
  taller_realizador           text,
  costo                       numeric,
  kilometraje_en_intervencion integer not null default 0,
  fecha_intervencion          text,
  notas                       text
);

create table if not exists public.ordenes_trabajo (
  id                     text primary key,
  numero                 text not null,
  vehiculo_id            text not null,
  cliente_id             text not null,
  estado                 text not null,
  fecha_recepcion        text,
  fecha_estimada_entrega text,
  fecha_entrega          text,
  kilometraje_entrada    integer not null default 0,
  kilometraje_salida     integer,
  descripcion_problema   text not null default '',
  diagnostico            text,
  tecnico_asignado       text,
  lineas                 jsonb not null default '[]'::jsonb,
  subtotal               numeric not null default 0,
  iva_pct                numeric not null default 21,
  total_iva              numeric not null default 0,
  total                  numeric not null default 0,
  notas                  text,
  presupuesto_estado     text,
  presupuesto_aprobado   boolean,
  notificacion_enviada   boolean,
  fecha_actualizacion    text,
  historial              jsonb not null default '[]'::jsonb,
  albaran_id             text,
  factura_id             text
);

create table if not exists public.reservas (
  id                          text primary key,
  vehiculo_id                 text not null,
  cliente_id                  text not null,
  fecha_inicio                text not null,
  fecha_fin                   text not null,
  temporada                   text not null,
  tarifa_diaria               numeric not null default 0,
  total_cobrado               numeric not null default 0,
  estado                      text not null default 'confirmada',
  incluye_seguro_todo_riesgo  boolean not null default false
);

create table if not exists public.alertas (
  id                 text primary key,
  vehiculo_id        text not null,
  tipo               text not null,
  descripcion        text not null default '',
  estado             text not null,
  fecha_limite       text,
  kilometraje_limite integer
);

create table if not exists public.notificaciones (
  id           text primary key,
  cliente_id   text not null,
  vehiculo_id  text,
  tipo_envio   text not null,
  asunto       text,
  mensaje      text not null default '',
  fecha_envio  text,
  leido        boolean not null default false,
  tipo_evento  text
);

create table if not exists public.tecnicos (
  id            text primary key,
  nombre        text not null,
  especialidad  text,
  activo        boolean not null default true
);

create table if not exists public.facturas (
  id                text primary key,
  numero            text not null,
  albaran_id        text,
  cliente_id        text not null,
  vehiculo_id       text,
  intervencion_ids  jsonb not null default '[]'::jsonb,
  fecha             text,
  fecha_vencimiento text,
  estado            text not null default 'borrador',
  lineas            jsonb not null default '[]'::jsonb,
  notas             text not null default '',
  subtotal          numeric not null default 0,
  iva_pct           numeric not null default 21,
  total_iva         numeric not null default 0,
  total             numeric not null default 0
);

-- ---------------------------------------------------------------------------
-- 2. USUARIOS (perfil ligado a Supabase Auth) + roles
-- ---------------------------------------------------------------------------

create table if not exists public.usuarios (
  id             uuid primary key references auth.users(id) on delete cascade,
  nombre         text not null default '',
  email          text not null default '',
  rol            text not null default 'usuario' check (rol in ('super_admin','admin','usuario')),
  modulos        jsonb not null default '["vehiculos","clientes","taller","alertas","rentabilidad","facturas","alquileres"]'::jsonb,
  activo         boolean not null default true,
  fecha_creacion text not null default to_char(now(),'YYYY-MM-DD')
);

-- Rol del usuario actual (SECURITY DEFINER para evitar recursión en las RLS).
create or replace function public.current_rol()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select rol from public.usuarios where id = auth.uid();
$$;

-- Al crear un usuario en Auth, se crea su perfil con rol 'usuario' por defecto.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.usuarios (id, nombre, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 3. SEGURIDAD (Row Level Security)
-- ---------------------------------------------------------------------------

-- Tablas de negocio (trabajo diario del personal de oficina): cualquier
-- usuario autenticado puede leer y escribir por igual (crear/editar
-- vehículos, clientes, órdenes de trabajo, reservas, alertas,
-- notificaciones, técnicos). El rol 'usuario' es el que hace este trabajo
-- día a día; 'admin'/'super_admin' es el dueño/gerencia.
-- (El control por módulos sigue aplicándose en la interfaz para decidir qué
--  pestañas ve cada usuario.)
do $$
declare t text;
begin
  foreach t in array array[
    'vehiculos','clientes','intervenciones','ordenes_trabajo','reservas',
    'alertas','notificaciones','tecnicos'
  ]
  loop
    execute format('alter table public.%I enable row level security;', t);
    execute format('drop policy if exists auth_all on public.%I;', t);
    execute format('drop policy if exists %I_read on public.%I;', t, t);
    execute format('drop policy if exists %I_write on public.%I;', t, t);
    execute format(
      'create policy auth_all on public.%I for all to authenticated using (true) with check (true);', t
    );
  end loop;
end $$;

-- facturas: cualquier autenticado puede leer y crear facturas nuevas, pero
-- una factura ya creada solo puede editarse o eliminarse por admin/super_admin
-- (protege el registro contable una vez emitido).
alter table public.facturas enable row level security;
drop policy if exists auth_all on public.facturas;
drop policy if exists facturas_read on public.facturas;
drop policy if exists facturas_write on public.facturas;
drop policy if exists facturas_insert on public.facturas;
drop policy if exists facturas_update on public.facturas;
drop policy if exists facturas_delete on public.facturas;
create policy facturas_read on public.facturas
  for select to authenticated using (true);
create policy facturas_insert on public.facturas
  for insert to authenticated with check (true);
create policy facturas_update on public.facturas
  for update to authenticated
  using (public.current_rol() in ('admin','super_admin'))
  with check (public.current_rol() in ('admin','super_admin'));
create policy facturas_delete on public.facturas
  for delete to authenticated
  using (public.current_rol() in ('admin','super_admin'));

-- empresa_config: todos los autenticados leen; solo admin/super_admin escriben.
alter table public.empresa_config enable row level security;
drop policy if exists empresa_read on public.empresa_config;
create policy empresa_read on public.empresa_config
  for select to authenticated using (true);
drop policy if exists empresa_write on public.empresa_config;
create policy empresa_write on public.empresa_config
  for all to authenticated
  using (public.current_rol() in ('admin','super_admin'))
  with check (public.current_rol() in ('admin','super_admin'));

-- usuarios: todos los autenticados pueden leer perfiles (para mostrar nombres).
--           solo admin/super_admin crean/editan/borran, y un admin normal
--           NO puede tocar a un super_admin (solo otro super_admin puede).
alter table public.usuarios enable row level security;

drop policy if exists usuarios_read on public.usuarios;
create policy usuarios_read on public.usuarios
  for select to authenticated using (true);

drop policy if exists usuarios_insert on public.usuarios;
create policy usuarios_insert on public.usuarios
  for insert to authenticated
  with check (public.current_rol() in ('admin','super_admin'));

drop policy if exists usuarios_update on public.usuarios;
create policy usuarios_update on public.usuarios
  for update to authenticated
  using (public.current_rol() = 'super_admin' or (public.current_rol() = 'admin' and rol <> 'super_admin'))
  with check (public.current_rol() = 'super_admin' or (public.current_rol() = 'admin' and rol <> 'super_admin'));

drop policy if exists usuarios_delete on public.usuarios;
create policy usuarios_delete on public.usuarios
  for delete to authenticated
  using (public.current_rol() = 'super_admin' or (public.current_rol() = 'admin' and rol <> 'super_admin'));

-- ---------------------------------------------------------------------------
-- 4. DATOS INICIALES (solo la ficha de empresa de 2M; el resto arranca vacío)
-- ---------------------------------------------------------------------------

insert into public.empresa_config (id, nombre, tagline, razon_social, nif, direccion_fiscal, correo, telefono, web, ciudad, pais, brand_color)
values (
  1,
  '2M Rent a Car',
  'Alquiler de vehículos y taller mecánico',
  'Two M Rent a Car SL',
  'B13712658',
  'Camí de Son Gotleu, 8 bajos',
  'info@2mrentacar.es',
  '(+34) 623 59 64 15',
  'www.2mrentacar.es',
  'Palma (Illes Balears)',
  'España',
  '#C38DD6'
)
on conflict (id) do nothing;

-- ============================================================================
-- 5. ALERTAS AUTOMÁTICAS (ITV, seguro, impuesto, mantenimiento)
--
-- Antes de esto, solo se creaba la alerta de ITV, y solo desde el código del
-- navegador al dar de alta un vehículo — el resto (seguro, impuesto,
-- mantenimiento) nunca se creaba, y al "atender" una alerta se marcaba
-- atendida para siempre sin volver a abrirse en el siguiente vencimiento.
-- Se resuelve con triggers de base de datos: fuente única de verdad,
-- funciona sin depender del código del cliente.
-- ============================================================================

-- Permite insertar filas de alerta sin id explícito (los triggers no conocen
-- el generador de ids del cliente). El código del cliente sigue mandando su
-- propio id cuando crea una alerta a mano; aquí solo se usa como red de
-- seguridad para los inserts hechos por los triggers.
alter table public.alertas alter column id set default gen_random_uuid()::text;

-- Alta de vehículo: crea itv/seguro/impuesto (si el vehículo trae esa fecha)
-- y una alerta inicial de mantenimiento a kilometraje + 15000 (mismo
-- incremento que ya usa la app al renovar mantenimiento manualmente).
create or replace function public.crear_alertas_vehiculo()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.itv_vencimiento is not null and new.itv_vencimiento <> '' then
    insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
    values (new.id, 'itv',
      'Inspección Técnica obligatoria (ITV) programada para el vencimiento: ' || new.itv_vencimiento || '.',
      'activa', new.itv_vencimiento);
  end if;
  if new.seguro_vencimiento is not null and new.seguro_vencimiento <> '' then
    insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
    values (new.id, 'seguro',
      'Póliza de seguro con vencimiento el ' || new.seguro_vencimiento || '.',
      'activa', new.seguro_vencimiento);
  end if;
  if new.impuesto_vencimiento is not null and new.impuesto_vencimiento <> '' then
    insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
    values (new.id, 'impuesto',
      'Impuesto de circulación con vencimiento el ' || new.impuesto_vencimiento || '.',
      'activa', new.impuesto_vencimiento);
  end if;
  insert into public.alertas (vehiculo_id, tipo, descripcion, estado, kilometraje_limite)
  values (new.id, 'mantenimiento',
    'Revisión de mantenimiento preventivo recomendada a los ' || (new.kilometraje + 15000) || ' km.',
    'activa', new.kilometraje + 15000);
  return new;
end;
$$;
drop trigger if exists trg_vehiculos_crear_alertas on public.vehiculos;
create trigger trg_vehiculos_crear_alertas after insert on public.vehiculos
  for each row execute function public.crear_alertas_vehiculo();

-- Renovación: cuando cambia una fecha de vencimiento del vehículo (lo que ya
-- hace la app al "Atender Alerta" de itv/seguro/impuesto), reabre/actualiza
-- la misma fila de alerta en vez de dejarla huérfana en 'atendida'.
-- (El mantenimiento por kilometraje NO se gestiona aquí: se renueva de forma
-- explícita desde el código de la app, porque el kilometraje cambia por
-- muchos motivos que no deben disparar la alerta sin más.)
create or replace function public.sincronizar_alertas_vencimiento()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_alerta_id text;
begin
  if new.itv_vencimiento is distinct from old.itv_vencimiento and new.itv_vencimiento is not null and new.itv_vencimiento <> '' then
    select id into v_alerta_id from public.alertas
      where vehiculo_id = new.id and tipo = 'itv' order by id desc limit 1;
    if v_alerta_id is null then
      insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
      values (new.id, 'itv',
        'Inspección Técnica obligatoria (ITV) programada para el vencimiento: ' || new.itv_vencimiento || '.',
        'activa', new.itv_vencimiento);
    else
      update public.alertas set estado = 'activa', fecha_limite = new.itv_vencimiento,
        descripcion = 'Inspección Técnica obligatoria (ITV) programada para el vencimiento: ' || new.itv_vencimiento || '.'
        where id = v_alerta_id;
    end if;
  end if;

  if new.seguro_vencimiento is distinct from old.seguro_vencimiento and new.seguro_vencimiento is not null and new.seguro_vencimiento <> '' then
    select id into v_alerta_id from public.alertas
      where vehiculo_id = new.id and tipo = 'seguro' order by id desc limit 1;
    if v_alerta_id is null then
      insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
      values (new.id, 'seguro',
        'Póliza de seguro con vencimiento el ' || new.seguro_vencimiento || '.', 'activa', new.seguro_vencimiento);
    else
      update public.alertas set estado = 'activa', fecha_limite = new.seguro_vencimiento,
        descripcion = 'Póliza de seguro con vencimiento el ' || new.seguro_vencimiento || '.'
        where id = v_alerta_id;
    end if;
  end if;

  if new.impuesto_vencimiento is distinct from old.impuesto_vencimiento and new.impuesto_vencimiento is not null and new.impuesto_vencimiento <> '' then
    select id into v_alerta_id from public.alertas
      where vehiculo_id = new.id and tipo = 'impuesto' order by id desc limit 1;
    if v_alerta_id is null then
      insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
      values (new.id, 'impuesto',
        'Impuesto de circulación con vencimiento el ' || new.impuesto_vencimiento || '.', 'activa', new.impuesto_vencimiento);
    else
      update public.alertas set estado = 'activa', fecha_limite = new.impuesto_vencimiento,
        descripcion = 'Impuesto de circulación con vencimiento el ' || new.impuesto_vencimiento || '.'
        where id = v_alerta_id;
    end if;
  end if;

  return new;
end;
$$;
drop trigger if exists trg_vehiculos_sync_alertas on public.vehiculos;
create trigger trg_vehiculos_sync_alertas
  after update of itv_vencimiento, seguro_vencimiento, impuesto_vencimiento on public.vehiculos
  for each row execute function public.sincronizar_alertas_vencimiento();

-- ============================================================================
-- 6. INTEGRIDAD REFERENCIAL AL BORRAR VEHÍCULOS/CLIENTES
--
-- vehiculo_id/cliente_id eran simples columnas de texto sin restricción — al
-- borrar un vehículo o cliente, todo lo que lo referenciaba se quedaba
-- huérfano. Regla aplicada:
--   - alertas: se BORRAN en cascada (datos derivados, sin sentido sin el
--     vehículo).
--   - intervenciones/ordenes_trabajo/reservas/facturas/notificaciones: NUNCA
--     se borran (historial real, y en facturas, contable). Al borrar el
--     vehículo/cliente solo se desvincula la referencia (queda en null); la
--     interfaz ya muestra "—"/"Eliminado" cuando falta.
-- ============================================================================

alter table public.intervenciones alter column vehiculo_id drop not null;
alter table public.ordenes_trabajo alter column vehiculo_id drop not null;
alter table public.ordenes_trabajo alter column cliente_id drop not null;
alter table public.reservas alter column vehiculo_id drop not null;
alter table public.reservas alter column cliente_id drop not null;
alter table public.facturas alter column cliente_id drop not null;
alter table public.notificaciones alter column cliente_id drop not null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'alertas_vehiculo_id_fkey') then
    alter table public.alertas
      add constraint alertas_vehiculo_id_fkey foreign key (vehiculo_id) references public.vehiculos(id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'intervenciones_vehiculo_id_fkey') then
    alter table public.intervenciones
      add constraint intervenciones_vehiculo_id_fkey foreign key (vehiculo_id) references public.vehiculos(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ordenes_trabajo_vehiculo_id_fkey') then
    alter table public.ordenes_trabajo
      add constraint ordenes_trabajo_vehiculo_id_fkey foreign key (vehiculo_id) references public.vehiculos(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ordenes_trabajo_cliente_id_fkey') then
    alter table public.ordenes_trabajo
      add constraint ordenes_trabajo_cliente_id_fkey foreign key (cliente_id) references public.clientes(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reservas_vehiculo_id_fkey') then
    alter table public.reservas
      add constraint reservas_vehiculo_id_fkey foreign key (vehiculo_id) references public.vehiculos(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'reservas_cliente_id_fkey') then
    alter table public.reservas
      add constraint reservas_cliente_id_fkey foreign key (cliente_id) references public.clientes(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'facturas_vehiculo_id_fkey') then
    alter table public.facturas
      add constraint facturas_vehiculo_id_fkey foreign key (vehiculo_id) references public.vehiculos(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'facturas_cliente_id_fkey') then
    alter table public.facturas
      add constraint facturas_cliente_id_fkey foreign key (cliente_id) references public.clientes(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'notificaciones_vehiculo_id_fkey') then
    alter table public.notificaciones
      add constraint notificaciones_vehiculo_id_fkey foreign key (vehiculo_id) references public.vehiculos(id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'notificaciones_cliente_id_fkey') then
    alter table public.notificaciones
      add constraint notificaciones_cliente_id_fkey foreign key (cliente_id) references public.clientes(id) on delete set null;
  end if;
end $$;

-- ============================================================================
-- 7. AGENDA DE CITAS
-- (nota: la migración 004_unificar_pieza_material.sql fue solo de datos —
-- convierte líneas 'pieza'/'material' ya guardadas a 'producto' — no toca
-- la estructura, así que no aporta nada a este archivo de instalación
-- limpia; por eso no hay una sección numerada para ella aquí.)
--
-- Admite datos libres (contacto_nombre/contacto_telefono/vehiculo_descripcion)
-- para clientes o vehículos que aún no están registrados — se completan al
-- convertir la cita en Orden de Trabajo. Cliente/vehículo/técnico/OT se
-- desvinculan (no se borra la cita) si el registro enlazado se elimina.
-- ============================================================================
create table if not exists public.citas (
  id                    text primary key,
  fecha_hora            timestamptz not null,
  duracion_minutos      integer not null default 60,
  cliente_id            text references public.clientes(id) on delete set null,
  vehiculo_id           text references public.vehiculos(id) on delete set null,
  contacto_nombre       text,
  contacto_telefono     text,
  vehiculo_descripcion  text,
  motivo                text not null default '',
  tecnico_id            text references public.tecnicos(id) on delete set null,
  estado                text not null default 'pendiente' check (estado in ('pendiente','confirmada','cancelada','convertida')),
  notas                 text,
  ot_id                 text references public.ordenes_trabajo(id) on delete set null,
  constraint citas_cliente_o_contacto check (cliente_id is not null or contacto_nombre is not null)
);
create index if not exists citas_fecha_hora_idx on public.citas (fecha_hora);

alter table public.citas enable row level security;
drop policy if exists auth_all on public.citas;
drop policy if exists citas_read on public.citas;
drop policy if exists citas_write on public.citas;
create policy auth_all on public.citas for all to authenticated using (true) with check (true);

-- ============================================================================
-- 9. SOLICITUDES DE RESERVA (bandeja de entrada de reservas externas)
--
-- Cada pedido de alquiler que llega de la web (WooCommerce) se guarda aquí tal
-- cual, SIN crear todavía una Reserva: la web vende un modelo ("Fiat Doblo o
-- similar"), no un coche concreto, así que alguien del equipo asigna el
-- vehículo físico y entonces la solicitud pasa a ser una Reserva real.
--
-- · Idempotente: la clave (origen, referencia_externa) evita duplicados si el
--   aviso llega dos veces o el pedido cambia de estado en la web.
-- · Solo la Edge Function (service_role) inserta; el personal solo lee y
--   actualiza la parte de gestión (estado_gestion, reserva_id, cliente_id).
-- · Nunca se borra desde la app: es un registro histórico.
-- · `origen` / `referencia_externa` permiten sumar otros canales más adelante.
-- ============================================================================
create table if not exists public.solicitudes_reserva (
  id                  text primary key,
  origen              text not null default 'web',
  referencia_externa  text not null,
  estado_externo      text not null default '',
  estado_gestion      text not null default 'pendiente'
                      check (estado_gestion in ('pendiente','convertida','descartada')),

  cliente_nombre      text not null default '',
  cliente_apellidos   text not null default '',
  cliente_email       text not null default '',
  cliente_telefono    text not null default '',
  cliente_direccion   text,
  cliente_ciudad      text,
  cliente_pais        text,
  carnet_categoria    text,

  fecha_recogida      text,
  fecha_devolucion    text,
  lugar_recogida      text,
  lugar_devolucion    text,

  vehiculo_nombre     text not null default '',
  vehiculo_web_id     text,
  vehiculo_total      numeric not null default 0,
  extras              jsonb not null default '[]'::jsonb,
  descuento           numeric not null default 0,
  total               numeric not null default 0,
  metodo_pago         text,
  pagado              boolean not null default false,
  fecha_pedido        timestamptz,

  cliente_id          text references public.clientes(id) on delete set null,
  reserva_id          text references public.reservas(id) on delete set null,

  payload             jsonb,
  creado_en           timestamptz not null default now(),
  actualizado_en      timestamptz not null default now(),

  unique (origen, referencia_externa)
);
create index if not exists solicitudes_reserva_gestion_idx on public.solicitudes_reserva (estado_gestion);

-- Trazabilidad en la reserva: de dónde viene.
alter table public.reservas add column if not exists origen text not null default 'manual';

-- RLS: el personal lee todo y actualiza (asignar/descartar); no inserta ni borra.
alter table public.solicitudes_reserva enable row level security;
drop policy if exists solicitudes_read on public.solicitudes_reserva;
drop policy if exists solicitudes_update on public.solicitudes_reserva;
create policy solicitudes_read on public.solicitudes_reserva
  for select to authenticated using (true);
create policy solicitudes_update on public.solicitudes_reserva
  for update to authenticated using (true) with check (true);

-- Tiempo real: la app se entera al instante cuando entra una solicitud nueva.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'solicitudes_reserva'
  ) then
    alter publication supabase_realtime add table public.solicitudes_reserva;
  end if;
end $$;

-- ============================================================================
-- 10. CATÁLOGO DE PRODUCTOS DE LA WEB (vehículo vs extra)
--
-- Un pedido de la web mezcla el vehículo y sus extras (sillita, cobertura...) y
-- el aviso del webhook no dice cuál es cuál: el vehículo NO siempre va primero.
-- Esta tabla guía a la función `woo-webhook`. Solo la lee la función
-- (service_role); sin políticas, el personal no tiene acceso directo.
--
-- Si la web añade un vehículo nuevo y no está aquí, la función lo trata como
-- vehículo solo si su nombre contiene "o similar"; si no, como extra (se ve
-- en la bandeja y basta añadir una fila aquí).
-- ============================================================================
create table if not exists public.web_productos (
  id      text primary key,            -- id del producto en WooCommerce
  tipo    text not null check (tipo in ('vehiculo','extra')),
  nombre  text not null default ''
);
alter table public.web_productos enable row level security;

insert into public.web_productos (id, tipo, nombre) values
  ('1774','vehiculo','Citroen Jumpy o similar'),
  ('1290','vehiculo','Opel Mokka o similar'),
  ('1288','vehiculo','Ford S-MAX o similar (Automático)'),
  ('1286','vehiculo','Fiat Doblo o similar'),
  ('1283','vehiculo','Renault Trafic o similar'),
  ('1118','vehiculo','Toyota Yaris o similar'),
  ('1122','vehiculo','Seat Ibiza o similar'),
  ('1124','vehiculo','Renault Megane o similar'),
  ('1126','vehiculo','Opel Zafira o similar'),
  ('1128','vehiculo','Renault Clio o similar'),
  ('1130','vehiculo','Fiat Panda o similar'),
  ('1132','vehiculo','Fiat 500 - Híbrido Manual'),
  ('1133','vehiculo','Dacia Lodgy o similar'),
  ('1135','extra','Cobertura Plus Relax - 15€/día'),
  ('1142','extra','Cobertura Básica - 500€'),
  ('1444','extra','Cobertura para Furgoneta - 600€'),
  ('1136','extra','Asiento elevador - 5€/día'),
  ('1138','extra','Asiento elevador de respaldo alto - 8€/día'),
  ('1139','extra','Sillita infantil - 8€/día'),
  ('1140','extra','Maxi-Cosi - 8€/día'),
  ('1969','extra','Baca Coche'),
  ('1967','extra','Portabicicletas')
on conflict (id) do update set tipo = excluded.tipo, nombre = excluded.nombre;

-- ============================================================================
-- 11. AUTORREGISTRO DE CLIENTES + DOCUMENTO DE IDENTIDAD EN SOLICITUDES WEB
--
-- (a) invitaciones_cliente: enlace de un solo uso que el personal manda al
--     cliente para que rellene sus datos (NIF/NIE/pasaporte, contacto...). Lo
--     recibido NO toca la ficha del cliente: queda en `datos` hasta que el
--     personal lo revisa y lo aplica. Solo se guarda el HASH del token (el
--     token en claro solo existe en el enlace que ve el personal al crearlo).
--     La página pública no accede a la tabla: pasa por la Edge Function
--     `registro-cliente` (service_role). Sin políticas para `anon`.
-- (b) solicitudes_reserva.cliente_documento: el NIF/NIE/pasaporte que la web
--     empiece a pedir en el pago.
-- ============================================================================
create table if not exists public.invitaciones_cliente (
  id            text primary key,
  token_hash    text not null unique,
  cliente_id    text references public.clientes(id) on delete cascade,
  estado        text not null default 'pendiente'
                check (estado in ('pendiente','completada','aplicada','cancelada')),
  expira_en     timestamptz not null,
  datos         jsonb,
  idioma        text,
  completada_en timestamptz,
  creada_en     timestamptz not null default now()
);
create index if not exists invitaciones_cliente_estado_idx on public.invitaciones_cliente (estado);

alter table public.invitaciones_cliente enable row level security;
drop policy if exists auth_all on public.invitaciones_cliente;
create policy auth_all on public.invitaciones_cliente
  for all to authenticated using (true) with check (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'invitaciones_cliente'
  ) then
    alter publication supabase_realtime add table public.invitaciones_cliente;
  end if;
end $$;

alter table public.solicitudes_reserva add column if not exists cliente_documento text;

-- ============================================================================
-- 12. SOLICITUDES HISTÓRICAS
--
-- Pedidos de la web anteriores a la app (o ya cumplidos): no son trabajo
-- pendiente, pero sí historial del cliente. Un nuevo estado de gestión,
-- 'historica', los distingue de 'pendiente' (bandeja) y 'descartada'
-- (rechazada a mano por el equipo), para que no aparezcan en la bandeja pero
-- sí en la ficha del cliente.
-- ============================================================================
alter table public.solicitudes_reserva drop constraint if exists solicitudes_reserva_estado_gestion_check;
alter table public.solicitudes_reserva add constraint solicitudes_reserva_estado_gestion_check
  check (estado_gestion in ('pendiente','convertida','descartada','historica'));

-- ============================================================================
-- 13. SEGURIDAD: SOLO CUENTAS CON PERFIL ACTIVO TOCAN LOS DATOS
--
-- Hallazgos de la auditoría:
--  · Las políticas de las tablas de negocio decían solo "estar autenticado".
--    Cualquier sesión válida las pasaba: una cuenta creada por el registro
--    público de Supabase (si está abierto) o un usuario DESACTIVADO cuya sesión
--    seguía viva. Desactivar a alguien solo se comprobaba en la pantalla de
--    login, no en la base de datos.
--  · El trigger de alta creaba el perfil ACTIVO y con módulos por defecto.
--  · Las funciones SECURITY DEFINER eran invocables por anon/authenticated
--    desde /rest/v1/rpc.
--  · 17 claves foráneas sin índice y una política duplicada en empresa_config.
--
-- Qué hace esta migración:
--  · es_usuario_activo(): true solo si existe perfil con activo = true.
--  · current_rol(): devuelve NULL si el perfil está inactivo (un admin
--    desactivado pierde también sus permisos de administración).
--  · Alta por registro público => perfil INACTIVO y sin módulos. Las cuentas
--    legítimas las crea la Edge Function admin-users, que las activa.
--  · Todas las políticas exigen perfil activo. Cada usuario puede leer SU
--    propio perfil aunque esté inactivo, para que la app pueda decirle
--    "cuenta desactivada" en vez de un error genérico.
--  · REVOKE de EXECUTE a las funciones internas; los triggers siguen
--    funcionando (PostgreSQL no comprueba EXECUTE al disparar un trigger).
--  · Índices en las claves foráneas (borrados en cascada y joins rápidos).
-- ============================================================================

create or replace function public.current_rol()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select rol from public.usuarios where id = auth.uid() and activo;
$$;

create or replace function public.es_usuario_activo()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.usuarios where id = auth.uid() and activo);
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.usuarios (id, nombre, email, activo, modulos)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)),
    new.email,
    false,
    '[]'::jsonb
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- Tablas de trabajo diario: lectura y escritura solo con perfil activo.
-- (select ...) hace que Postgres evalúe la función una vez por consulta.
do $$
declare t text;
begin
  foreach t in array array[
    'vehiculos','clientes','intervenciones','ordenes_trabajo','reservas',
    'alertas','notificaciones','tecnicos','citas','invitaciones_cliente'
  ]
  loop
    execute format('drop policy if exists auth_all on public.%I;', t);
    execute format('drop policy if exists activos_all on public.%I;', t);
    execute format(
      'create policy activos_all on public.%I for all to authenticated using ((select public.es_usuario_activo())) with check ((select public.es_usuario_activo()));', t
    );
  end loop;
end $$;

-- facturas: leer y crear con perfil activo; editar o borrar solo admin/super_admin.
drop policy if exists facturas_read on public.facturas;
drop policy if exists facturas_insert on public.facturas;
drop policy if exists facturas_update on public.facturas;
drop policy if exists facturas_delete on public.facturas;
create policy facturas_read on public.facturas
  for select to authenticated using ((select public.es_usuario_activo()));
create policy facturas_insert on public.facturas
  for insert to authenticated with check ((select public.es_usuario_activo()));
create policy facturas_update on public.facturas
  for update to authenticated
  using ((select public.current_rol()) in ('admin','super_admin'))
  with check ((select public.current_rol()) in ('admin','super_admin'));
create policy facturas_delete on public.facturas
  for delete to authenticated
  using ((select public.current_rol()) in ('admin','super_admin'));

-- solicitudes_reserva: el personal activo lee y gestiona; solo la Edge Function inserta.
drop policy if exists solicitudes_read on public.solicitudes_reserva;
drop policy if exists solicitudes_update on public.solicitudes_reserva;
create policy solicitudes_read on public.solicitudes_reserva
  for select to authenticated using ((select public.es_usuario_activo()));
create policy solicitudes_update on public.solicitudes_reserva
  for update to authenticated
  using ((select public.es_usuario_activo())) with check ((select public.es_usuario_activo()));

-- empresa_config: leer con perfil activo; escribir solo admin/super_admin.
-- Se separa la escritura por operación para no solapar con la política de lectura.
drop policy if exists empresa_read on public.empresa_config;
drop policy if exists empresa_write on public.empresa_config;
drop policy if exists empresa_insert on public.empresa_config;
drop policy if exists empresa_update on public.empresa_config;
drop policy if exists empresa_delete on public.empresa_config;
create policy empresa_read on public.empresa_config
  for select to authenticated using ((select public.es_usuario_activo()));
create policy empresa_insert on public.empresa_config
  for insert to authenticated with check ((select public.current_rol()) in ('admin','super_admin'));
create policy empresa_update on public.empresa_config
  for update to authenticated
  using ((select public.current_rol()) in ('admin','super_admin'))
  with check ((select public.current_rol()) in ('admin','super_admin'));
create policy empresa_delete on public.empresa_config
  for delete to authenticated using ((select public.current_rol()) in ('admin','super_admin'));

-- usuarios: lectura de perfiles con perfil activo, más SU propia fila siempre.
drop policy if exists usuarios_read on public.usuarios;
create policy usuarios_read on public.usuarios
  for select to authenticated
  using (id = (select auth.uid()) or (select public.es_usuario_activo()));

-- Funciones internas: nadie las llama desde la API.
revoke execute on function public.crear_alertas_vehiculo() from public, anon, authenticated;
revoke execute on function public.sincronizar_alertas_vencimiento() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
-- Las políticas sí necesitan estas dos, pero solo para usuarios con sesión.
revoke execute on function public.current_rol() from public, anon;
revoke execute on function public.es_usuario_activo() from public, anon;
grant execute on function public.current_rol() to authenticated;
grant execute on function public.es_usuario_activo() to authenticated;

-- Índices en claves foráneas.
create index if not exists alertas_vehiculo_id_idx on public.alertas (vehiculo_id);
create index if not exists citas_cliente_id_idx on public.citas (cliente_id);
create index if not exists citas_vehiculo_id_idx on public.citas (vehiculo_id);
create index if not exists citas_tecnico_id_idx on public.citas (tecnico_id);
create index if not exists citas_ot_id_idx on public.citas (ot_id);
create index if not exists facturas_cliente_id_idx on public.facturas (cliente_id);
create index if not exists facturas_vehiculo_id_idx on public.facturas (vehiculo_id);
create index if not exists invitaciones_cliente_cliente_id_idx on public.invitaciones_cliente (cliente_id);
create index if not exists notificaciones_cliente_id_idx on public.notificaciones (cliente_id);
create index if not exists notificaciones_vehiculo_id_idx on public.notificaciones (vehiculo_id);
create index if not exists ordenes_trabajo_cliente_id_idx on public.ordenes_trabajo (cliente_id);
create index if not exists ordenes_trabajo_vehiculo_id_idx on public.ordenes_trabajo (vehiculo_id);
create index if not exists reservas_cliente_id_idx on public.reservas (cliente_id);
create index if not exists reservas_vehiculo_id_idx on public.reservas (vehiculo_id);
create index if not exists solicitudes_reserva_cliente_id_idx on public.solicitudes_reserva (cliente_id);
create index if not exists solicitudes_reserva_reserva_id_idx on public.solicitudes_reserva (reserva_id);

-- ============================================================================
-- 14. LIMPIEZA DE RESTOS SIN USO
--
-- · `intervenciones`: tabla heredada del primer modelo del taller. La app solo
--   la escribía (nunca la mostraba) y el único registro que creaba era una
--   intervención inventada de 190 € al renovar un mantenimiento. El taller
--   trabaja con ordenes_trabajo.
-- · `albaran_id` en facturas y ordenes_trabajo: el concepto de albarán no
--   existe en la app.
-- Se comprobó que estaban vacías antes de eliminarlas.
-- ============================================================================
drop table if exists public.intervenciones;
alter table public.facturas drop column if exists albaran_id;
alter table public.ordenes_trabajo drop column if exists albaran_id;

-- ============================================================================
-- 15. EL SUPER ADMIN ES INVISIBLE PARA EL RESTO
--
-- El super_admin es la cuenta del proveedor (soporte): el cliente no debe verla
-- ni saber que existe. Hasta ahora cualquier usuario activo podía leer todos
-- los perfiles, así que el administrador de la empresa la veía en su panel.
--
-- Ahora un perfil con rol super_admin solo lo lee otro super_admin (y cada
-- usuario siempre puede leer el suyo propio). La regla vive en la base de datos,
-- no en la pantalla: no se puede saltar desde la API.
-- Un admin sigue viendo y gestionando a los usuarios de su empresa.
-- ============================================================================
drop policy if exists usuarios_read on public.usuarios;
create policy usuarios_read on public.usuarios
  for select to authenticated
  using (
    id = (select auth.uid())
    or (
      (select public.es_usuario_activo())
      and (rol <> 'super_admin' or (select public.current_rol()) = 'super_admin')
    )
  );

-- ============================================================================
-- 16. CLIENTE INTERNO "FLOTA PROPIA"
--
-- Las órdenes de trabajo de los coches de la propia flota de alquiler no tienen
-- un cliente al que cobrar: la app les asigna el cliente virtual 'flota-propia'.
-- Ese cliente no existía en la tabla, así que la restricción
-- ordenes_trabajo_cliente_id_fkey rechazaba cada una de esas órdenes y NO se
-- guardaban (la pantalla las mostraba, pero desaparecían al recargar).
--
-- Se crea la fila. La app la oculta del CRM, de los contadores y de los
-- selectores (ver sinClienteFlota en src/utils/flota.ts).
-- ============================================================================
insert into public.clientes (id, nombre, apellidos, pais, es_cliente_alquiler, fecha_registro)
values ('flota-propia', 'Flota propia', '(interno)', 'España', false, current_date)
on conflict (id) do nothing;

-- ============================================================================
-- 17. MATRÍCULA Y BASTIDOR ÚNICOS
--
-- La base de datos aceptaba dos vehículos con la misma matrícula y el mismo
-- bastidor. Se compara ignorando mayúsculas, espacios y guiones, igual que lo
-- hace la app (src/utils/vehiculoDuplicado.ts), que además avisa antes de
-- guardar con un mensaje claro. El bastidor vacío no cuenta.
-- ============================================================================
create unique index if not exists vehiculos_matricula_unica
  on public.vehiculos ((regexp_replace(upper(matricula), '[^A-Z0-9]', '', 'g')));

create unique index if not exists vehiculos_bastidor_unico
  on public.vehiculos ((regexp_replace(upper(bastidor), '[^A-Z0-9]', '', 'g')))
  where regexp_replace(upper(bastidor), '[^A-Z0-9]', '', 'g') <> '';

-- ============================================================================
-- 18. CAPACIDAD DEL TALLER
--
-- Número máximo de vehículos que caben a la vez en el taller. La Agenda lo usa
-- para mostrar cuántos hay dentro y avisar al acercarse al límite o al pasarlo.
-- 0 = sin límite definido (la Agenda solo muestra el recuento).
-- ============================================================================
alter table public.empresa_config
  add column if not exists capacidad_taller integer not null default 0 check (capacidad_taller >= 0);

-- ============================================================================
-- 19. NÚMEROS DE FACTURA Y DE OT ÚNICOS
--
-- La app numeraba con "cantidad + 1", lo que repetía un número ya usado al
-- borrar un registro (una factura duplicada es un problema legal). Ahora la app
-- usa "mayor + 1" y la base de datos rechaza cualquier número repetido.
-- ============================================================================
create unique index if not exists facturas_numero_unico on public.facturas (numero);
create unique index if not exists ordenes_trabajo_numero_unico on public.ordenes_trabajo (numero);

-- ============================================================================
-- 20. FIANZA, SEGURO AMPLIADO Y TRANSMISIÓN DEL VEHÍCULO
--
-- Datos que 2M gestiona por vehículo y que la app tenía fijos o no guardaba:
--  · transmision: 'manual' | 'automatico' (null = sin indicar).
--  · fianza: depósito que se deja al recoger el coche (€). 500 en turismos y
--    600 en comerciales. El contrato decía 150 € para todos.
--  · seguro_ampliado_dia: precio por día del seguro a todo riesgo. NULL = ese
--    vehículo no lo ofrece (las furgonetas no lo tienen).
-- La reserva guarda una copia de la fianza y del precio del seguro del día en
-- que se creó, para que el contrato firmado no cambie si luego se editan.
-- ============================================================================
alter table public.vehiculos
  add column if not exists transmision text check (transmision in ('manual','automatico')),
  add column if not exists fianza numeric(10,2) not null default 0 check (fianza >= 0),
  add column if not exists seguro_ampliado_dia numeric(10,2) check (seguro_ampliado_dia >= 0);

alter table public.reservas
  add column if not exists fianza numeric(10,2) check (fianza >= 0),
  add column if not exists seguro_dia numeric(10,2) check (seguro_dia >= 0);

-- ============================================================================
-- 21. ENTREGA Y DEVOLUCIÓN DEL VEHÍCULO ALQUILADO
--
-- Registro de cada movimiento del coche: fecha y hora, kilometraje, nivel de
-- combustible, daños anotados y quién lo hizo. Es la prueba en caso de
-- disputa. Forma de cada columna (JSON):
--   { fechaHora, km, combustible, danos, responsable }
-- La reserva pasa a "en curso" al entregar y a "finalizada" al devolver.
-- ============================================================================
alter table public.reservas
  add column if not exists entrega jsonb,
  add column if not exists devolucion jsonb;

-- ============================================================================
-- 22. ASEGURADORA DEL VEHÍCULO
--
-- 2M indica la compañía de cada póliza (Mutua, FIATC…). Es texto libre: sirve
-- para saber a quién llamar en un siniestro y se imprime en el contrato.
-- No lleva restricción: algunos coches figuran como "Mutua (actualmente de
-- baja)" y esa nota se conserva tal cual la dio el cliente.
-- ============================================================================
alter table public.vehiculos
  add column if not exists aseguradora text;

-- ============================================================================
-- 23. CARNET DE CONDUCIR DEL CLIENTE
--
-- En un alquiler hay que identificar al conductor y comprobar que su permiso
-- está en vigor: número, fecha de expedición y fecha de vencimiento. Las fechas
-- se guardan como texto AAAA-MM-DD, igual que el resto de fechas de la app.
-- Todo es opcional: los clientes que ya existen no lo tienen todavía.
-- ============================================================================
alter table public.clientes
  add column if not exists carnet_numero text,
  add column if not exists carnet_expedicion text,
  add column if not exists carnet_vencimiento text;

-- ============================================================================
-- 24. HORA DE ENTREGA Y DE DEVOLUCIÓN DE LA RESERVA
--
-- La reserva solo guardaba fechas. El equipo necesita saber a qué hora entrega
-- el coche al cliente y a qué hora lo recibe de vuelta (y el contrato habla de
-- «más de 59 minutos de retraso»). Hora local de la oficina, formato HH:mm.
-- Opcionales en la base de datos: las reservas anteriores no la tienen; la
-- aplicación la exige en las reservas nuevas.
-- ============================================================================
alter table public.reservas
  add column if not exists hora_inicio text,
  add column if not exists hora_fin text;

-- ============================================================================
-- 25. LUGAR DE ENTREGA Y DE DEVOLUCIÓN DE LA RESERVA
--
-- El contrato debe decir dónde se entrega y dónde se devuelve el coche. Las
-- reservas de la web ya lo traen en su pedido; las manuales no tenían dónde
-- guardarlo. Texto libre y opcional. Las reservas que vienen de la web se
-- rellenan con el lugar de su pedido.
-- ============================================================================
alter table public.reservas
  add column if not exists lugar_recogida text,
  add column if not exists lugar_devolucion text;

update public.reservas r
   set lugar_recogida = coalesce(r.lugar_recogida, s.lugar_recogida),
       lugar_devolucion = coalesce(r.lugar_devolucion, s.lugar_devolucion)
  from public.solicitudes_reserva s
 where s.reserva_id = r.id;

-- ============================================================================
-- 26. CONTRATOS FIRMADOS EN PANTALLA
--
-- El cliente firma con el dedo en el móvil o la tablet de la empresa. Se guarda
-- una COPIA CONGELADA de lo que firmó (datos del contrato + idioma), la imagen de
-- la firma y una huella SHA-256 de todo ello, para que el contrato firmado no
-- cambie aunque después se edite el cliente, el coche o la reserva.
--
--  · Una sola firma vigente por reserva. Para corregir un error se ANULA la firma
--    (solo admin) y se firma de nuevo; la anulada se conserva como prueba.
--  · Lo firmado no se puede modificar ni borrar: solo se puede anular. Lo impone
--    un disparador, no solo la aplicación.
--  · Quién registró la firma y la fecha de anulación las pone la base de datos.
--  · La fecha de firma la manda el navegador (entra en la huella) pero no puede
--    desviarse más de 10 minutos de la hora del servidor.
--  · Sin borrado en cascada: una reserva con contrato firmado no se puede borrar.
-- ============================================================================
create table if not exists public.contratos_firmados (
  id             text primary key,
  reserva_id     text not null references public.reservas(id) on delete restrict,
  idioma         text not null check (idioma in ('es', 'en')),
  contrato       jsonb not null,
  firma_png      text not null,
  huella         text not null check (huella ~ '^[0-9A-F]{64}$'),
  firmado_en     timestamptz not null,
  firmado_por    text,
  dispositivo    text,
  anulado_en     timestamptz,
  anulado_por    text,
  anulado_motivo text
);

create unique index if not exists contratos_firmados_vigente_idx
  on public.contratos_firmados (reserva_id) where anulado_en is null;
create index if not exists contratos_firmados_reserva_idx
  on public.contratos_firmados (reserva_id);

create or replace function public.contratos_firmados_guardia()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare quien text;
begin
  select nombre into quien from public.usuarios where id = auth.uid();
  if tg_op = 'INSERT' then
    if new.anulado_en is not null then
      raise exception 'Un contrato firmado no puede crearse ya anulado';
    end if;
    if abs(extract(epoch from (now() - new.firmado_en))) > 600 then
      raise exception 'La fecha de firma no coincide con la hora del servidor';
    end if;
    new.firmado_por := coalesce(quien, 'desconocido');
    return new;
  end if;

  -- UPDATE: lo firmado es inmutable; solo se puede anular, una vez.
  if old.anulado_en is not null then
    raise exception 'Este contrato ya está anulado';
  end if;
  if new.id is distinct from old.id or new.reserva_id is distinct from old.reserva_id
     or new.idioma is distinct from old.idioma or new.contrato is distinct from old.contrato
     or new.firma_png is distinct from old.firma_png or new.huella is distinct from old.huella
     or new.firmado_en is distinct from old.firmado_en or new.firmado_por is distinct from old.firmado_por
     or new.dispositivo is distinct from old.dispositivo then
    raise exception 'Un contrato firmado no se puede modificar, solo anular';
  end if;
  if new.anulado_en is null then
    return new;
  end if;
  new.anulado_en := now();
  new.anulado_por := coalesce(quien, 'desconocido');
  return new;
end;
$$;

drop trigger if exists contratos_firmados_guardia on public.contratos_firmados;
create trigger contratos_firmados_guardia
  before insert or update on public.contratos_firmados
  for each row execute function public.contratos_firmados_guardia();
revoke execute on function public.contratos_firmados_guardia() from public, anon, authenticated;

alter table public.contratos_firmados enable row level security;
drop policy if exists contratos_firmados_read on public.contratos_firmados;
drop policy if exists contratos_firmados_insert on public.contratos_firmados;
drop policy if exists contratos_firmados_anular on public.contratos_firmados;
create policy contratos_firmados_read on public.contratos_firmados
  for select to authenticated using ((select public.es_usuario_activo()));
create policy contratos_firmados_insert on public.contratos_firmados
  for insert to authenticated with check ((select public.es_usuario_activo()));
create policy contratos_firmados_anular on public.contratos_firmados
  for update to authenticated
  using ((select public.current_rol()) in ('admin', 'super_admin'))
  with check ((select public.current_rol()) in ('admin', 'super_admin'));
-- Sin política de borrado: nadie puede borrar un contrato firmado.

-- ============================================================================
-- 27. ENLACE PARA MECÁNICOS Y TABLERO DEL TALLER
--
-- Cada mecánico recibe un enlace personal (/?taller=<token>) para ver SUS órdenes
-- en recibido / en reparación / listo, marcar tareas, empezar y terminar el
-- trabajo. La página pública habla solo con la función `taller-mecanico`, que
-- usa estas funciones; el mecánico nunca toca las tablas.
--
--  · El enlace es permanente y revocable. En la base solo queda el hash SHA-256
--    del token (`enlace_hash`), que el navegador del personal no descarga.
--  · Las tareas hechas van en su propia tabla (`ot_tareas`) y no dentro de las
--    líneas de la orden: el formulario del taller guarda las líneas enteras y
--    habría pisado las marcas del mecánico.
--  · Lo que ve el mecánico lo fija `taller_ordenes`: sin precios, sin datos
--    personales del cliente.
--  · Las órdenes se enlazan al técnico por NOMBRE (así lo guarda la orden), por
--    eso el nombre del técnico debe ser único.
--  · Tiempo real: ordenes_trabajo y ot_tareas se publican para que el tablero
--    del taller se actualice solo.
-- ============================================================================
alter table public.tecnicos
  add column if not exists enlace_hash text,
  add column if not exists enlace_creado_en timestamptz;

create unique index if not exists tecnicos_nombre_unico_idx on public.tecnicos (lower(btrim(nombre)));
create unique index if not exists tecnicos_enlace_hash_idx on public.tecnicos (enlace_hash) where enlace_hash is not null;

create table if not exists public.ot_tareas (
  ot_id     text not null references public.ordenes_trabajo(id) on delete cascade,
  linea_id  text not null,
  hecha_en  timestamptz not null default now(),
  hecha_por text not null,
  primary key (ot_id, linea_id)
);

alter table public.ot_tareas enable row level security;
drop policy if exists ot_tareas_read on public.ot_tareas;
create policy ot_tareas_read on public.ot_tareas
  for select to authenticated using ((select public.es_usuario_activo()));
-- Sin políticas de escritura: solo las funciones de abajo (service_role) las modifican.

-- Órdenes del mecánico, con solo lo que debe ver.
create or replace function public.taller_ordenes(p_tecnico text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(o order by o.recepcion desc, o.numero desc), '[]'::jsonb)
  from (
    select
      ot.id, ot.numero, ot.estado,
      ot.fecha_recepcion as recepcion,
      ot.fecha_estimada_entrega as "fechaEstimadaEntrega",
      ot.kilometraje_entrada as kilometraje,
      ot.descripcion_problema as problema,
      ot.diagnostico, ot.notas,
      ot.fecha_actualizacion as actualizada,
      jsonb_build_object('matricula', v.matricula, 'marca', v.marca, 'modelo', v.modelo, 'anio', v.anio, 'color', v.color) as vehiculo,
      (select coalesce(jsonb_agg(jsonb_build_object(
          'id', l->>'id', 'descripcion', l->>'descripcion', 'hecha', t.linea_id is not null,
          'hechaPor', t.hecha_por, 'hechaEn', t.hecha_en) order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
         left join public.ot_tareas t on t.ot_id = ot.id and t.linea_id = l->>'id'
        where l->>'tipo' = 'mano_de_obra') as tareas,
      (select coalesce(jsonb_agg(jsonb_build_object('descripcion', l->>'descripcion', 'cantidad', l->'cantidad') order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
        where l->>'tipo' = 'producto') as piezas
    from public.ordenes_trabajo ot
    left join public.vehiculos v on v.id = ot.vehiculo_id
    where ot.estado in ('recibido', 'en_reparacion', 'listo')
      and lower(btrim(ot.tecnico_asignado)) = lower(btrim(p_tecnico))
  ) o;
$$;

-- Marca o desmarca una tarea (línea de mano de obra) de una orden del mecánico y lo anota en el historial.
create or replace function public.taller_ot_tarea(p_ot text, p_tecnico text, p_linea text, p_hecha boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_desc text;
  v_ot public.ordenes_trabajo%rowtype;
begin
  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion', 'listo')
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found then return false; end if;

  select l->>'descripcion' into v_desc
    from jsonb_array_elements(v_ot.lineas) l
   where l->>'id' = p_linea and l->>'tipo' = 'mano_de_obra' limit 1;
  if v_desc is null then return false; end if;

  if p_hecha then
    insert into public.ot_tareas (ot_id, linea_id, hecha_por) values (p_ot, p_linea, p_tecnico)
      on conflict (ot_id, linea_id) do nothing;
  else
    delete from public.ot_tareas where ot_id = p_ot and linea_id = p_linea;
  end if;

  update public.ordenes_trabajo set
    historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'fecha', ahora,
      'descripcion', p_tecnico || case when p_hecha then ' marcó como hecha: ' else ' desmarcó: ' end || left(v_desc, 120))),
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$$;

-- Anota un evento en el historial de una orden del mecánico y, si se pide, cambia su estado.
-- Solo actúa si la orden es suya y está en uno de los estados indicados.
create or replace function public.taller_ot_evento(p_ot text, p_tecnico text, p_descripcion text, p_estado_nuevo text, p_estados_validos text[])
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  update public.ordenes_trabajo set
    historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('fecha', ahora, 'descripcion', left(p_descripcion, 600))),
    fecha_actualizacion = ahora,
    estado = coalesce(p_estado_nuevo, estado)
   where id = p_ot and estado = any(p_estados_validos)
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico));
  return found;
end;
$$;

revoke execute on function public.taller_ordenes(text) from public, anon, authenticated;
revoke execute on function public.taller_ot_tarea(text, text, text, boolean) from public, anon, authenticated;
revoke execute on function public.taller_ot_evento(text, text, text, text, text[]) from public, anon, authenticated;
grant execute on function public.taller_ordenes(text) to service_role;
grant execute on function public.taller_ot_tarea(text, text, text, boolean) to service_role;
grant execute on function public.taller_ot_evento(text, text, text, text, text[]) to service_role;

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ordenes_trabajo') then
    alter publication supabase_realtime add table public.ordenes_trabajo;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ot_tareas') then
    alter publication supabase_realtime add table public.ot_tareas;
  end if;
end $$;

-- ============================================================================
-- 28. TELÉFONO DEL TÉCNICO
--
-- Opcional. Sirve para abrir WhatsApp directamente con el mecánico al avisarle de
-- un coche asignado y al mandarle su enlace del taller.
-- ============================================================================
alter table public.tecnicos add column if not exists telefono text;

-- ============================================================================
-- 29. LIMPIEZA DE TAREAS DE MECÁNICO SIN LÍNEA
--
-- Las tareas hechas por el mecánico (`ot_tareas`) apuntan a una línea de mano de obra de la
-- orden. Si el taller quita esa línea, la marca se quedaba huérfana para siempre. Ahora se
-- borra sola al cambiar las líneas de la orden (solo si las líneas cambian de verdad), y esta
-- migración limpia las que ya habían quedado sueltas.
-- ============================================================================
create or replace function public.ot_tareas_limpiar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.ot_tareas t
   where t.ot_id = new.id
     and not exists (
       select 1 from jsonb_array_elements(coalesce(new.lineas, '[]'::jsonb)) l
        where l->>'id' = t.linea_id and l->>'tipo' = 'mano_de_obra');
  return null;
end;
$$;

drop trigger if exists ot_tareas_limpiar on public.ordenes_trabajo;
create trigger ot_tareas_limpiar
  after update of lineas on public.ordenes_trabajo
  for each row when (old.lineas is distinct from new.lineas)
  execute function public.ot_tareas_limpiar();
revoke execute on function public.ot_tareas_limpiar() from public, anon, authenticated;

delete from public.ot_tareas t
 where not exists (
   select 1 from public.ordenes_trabajo o, jsonb_array_elements(o.lineas) l
    where o.id = t.ot_id and l->>'id' = t.linea_id and l->>'tipo' = 'mano_de_obra');

-- ============================================================================
-- 30. COMPLEMENTOS DE LA RESERVA (sillitas, baca, portabicicletas...)
--
--  · `reservas.extras`: copia de los complementos que lleva cada reserva (nombre,
--    cantidad, total y, en las manuales, precio y si es por día). Las reservas de la
--    web guardan lo que cobró la web (ya con sus descuentos); las coberturas/seguros
--    no van aquí: ya los modelan los campos de seguro de la reserva.
--  · `complementos`: catálogo editable (Empresa) para las reservas manuales. Cada uno
--    tiene precio y se cobra por día o a precio fijo.
-- ============================================================================
alter table public.reservas add column if not exists extras jsonb not null default '[]'::jsonb;

create table if not exists public.complementos (
  id      text primary key,
  nombre  text not null,
  precio  numeric(10,2) not null check (precio >= 0),
  por_dia boolean not null default true,
  activo  boolean not null default true,
  orden   integer not null default 0
);
create unique index if not exists complementos_nombre_unico_idx on public.complementos (lower(btrim(nombre)));

alter table public.complementos enable row level security;
drop policy if exists activos_all on public.complementos;
create policy activos_all on public.complementos for all to authenticated
  using ((select public.es_usuario_activo())) with check ((select public.es_usuario_activo()));

insert into public.complementos (id, nombre, precio, por_dia, orden) values
  ('comp-asiento-elevador',        'Asiento elevador',                    5,  true,  1),
  ('comp-asiento-elevador-alto',   'Asiento elevador de respaldo alto',   8,  true,  2),
  ('comp-sillita-infantil',        'Sillita infantil',                    8,  true,  3),
  ('comp-maxi-cosi',               'Maxi-Cosi',                           8,  true,  4),
  ('comp-baca-coche',              'Baca coche',                          50, false, 5),
  ('comp-portabicicletas',         'Portabicicletas',                     40, false, 6)
on conflict do nothing;

-- Las reservas de la web que ya existen reciben los complementos de su pedido (sin coberturas).
update public.reservas r
   set extras = coalesce((
     select jsonb_agg(jsonb_build_object('nombre', e->>'nombre', 'cantidad', coalesce((e->>'cantidad')::int, 1), 'total', coalesce((e->>'total')::numeric, 0)) order by ord)
       from jsonb_array_elements(s.extras) with ordinality as x(e, ord)
      where e->>'nombre' !~* '^cobertura'), '[]'::jsonb)
  from public.solicitudes_reserva s
 where s.reserva_id = r.id and jsonb_array_length(s.extras) > 0;

-- ============================================================================
-- 31. PRECIOS DE LISTA Y CUPONES DE LOS PEDIDOS DE LA WEB
--
-- WooCommerce reparte el descuento de un cupón entre las líneas del pedido (un cupón de 10 €
-- resta 2,50 € a cada una de 4 líneas), así que «portabicicletas 37,50 €» era en realidad un
-- portabicicletas de 40 € con su parte del cupón. Para mostrarlo claro (cada línea a su precio
-- y el cupón aparte) se guarda el precio de LISTA de cada línea y los cupones del pedido.
-- El total cobrado no cambia: suma de precios de lista − cupones = total del pedido.
--
--  · solicitudes_reserva.vehiculo_subtotal: precio de lista del alquiler del vehículo.
--  · solicitudes_reserva.extras[].subtotal: precio de lista de cada complemento.
--  · solicitudes_reserva.cupones: [{codigo, importe}] con lo que descontó cada cupón.
--  · reservas.descuento y reservas.cupon: lo mismo, copiado a la reserva al asignarla.
-- Los pedidos ya recibidos se completan desde su pedido original (`payload`).
-- ============================================================================
alter table public.solicitudes_reserva
  add column if not exists vehiculo_subtotal numeric(10,2),
  add column if not exists cupones jsonb not null default '[]'::jsonb;

alter table public.reservas
  add column if not exists descuento numeric(10,2) not null default 0,
  add column if not exists cupon text;

update public.solicitudes_reserva s set
  vehiculo_subtotal = coalesce(
    (select (li->>'subtotal')::numeric from jsonb_array_elements(s.payload->'line_items') li where li->>'product_id' = s.vehiculo_web_id limit 1),
    (select (li->>'subtotal')::numeric from jsonb_array_elements(s.payload->'line_items') li where li->>'name' = s.vehiculo_nombre limit 1),
    s.vehiculo_total),
  extras = coalesce((
    select jsonb_agg(
      e || jsonb_build_object('subtotal', coalesce(
        (select (li->>'subtotal')::numeric from jsonb_array_elements(s.payload->'line_items') li where li->>'name' = e->>'nombre' limit 1),
        (e->>'total')::numeric)) order by ord)
    from jsonb_array_elements(s.extras) with ordinality as x(e, ord)), '[]'::jsonb),
  cupones = coalesce((
    select jsonb_agg(jsonb_build_object('codigo', c->>'code', 'importe', (c->>'discount')::numeric))
    from jsonb_array_elements(coalesce(s.payload->'coupon_lines', '[]'::jsonb)) c), '[]'::jsonb)
 where s.payload is not null;

-- Las reservas que ya vienen de un pedido de la web reciben su descuento y sus complementos a precio de lista.
update public.reservas r set
  descuento = coalesce(s.descuento, 0),
  cupon = nullif((select string_agg(c->>'codigo', ', ') from jsonb_array_elements(s.cupones) c), ''),
  extras = coalesce((
    select jsonb_agg(jsonb_build_object('nombre', e->>'nombre', 'cantidad', coalesce((e->>'cantidad')::int, 1), 'total', coalesce((e->>'subtotal')::numeric, (e->>'total')::numeric)) order by ord)
    from jsonb_array_elements(s.extras) with ordinality as x(e, ord)
    where e->>'nombre' !~* '^cobertura'), '[]'::jsonb)
  from public.solicitudes_reserva s
 where s.reserva_id = r.id;

-- ============================================================================
-- 030. TARJETA DEL CLIENTE (solo referencia)
--
-- Para saber con qué tarjeta se dejó la fianza: titular, marca, ÚLTIMOS 4 dígitos
-- y caducidad (MM/AA). Nunca se guarda el número completo ni el CVV: guardarlos
-- en esta base de datos expondría al cliente y a la empresa. Todo es opcional.
-- ============================================================================
alter table public.clientes
  add column if not exists tarjeta_titular text,
  add column if not exists tarjeta_marca text,
  add column if not exists tarjeta_ultimos4 text,
  add column if not exists tarjeta_caducidad text;

-- ============================================================================
-- 031. NÚMERO DE TARJETA DEL CLIENTE
--
-- 2M pidió guardar el número completo de la tarjeta (más la caducidad, que ya existe
-- en tarjeta_caducidad). El CVV NO se guarda nunca. El número se guarda solo con
-- dígitos. Las columnas tarjeta_titular, tarjeta_marca y tarjeta_ultimos4 de la
-- migración 030 se quedan sin uso (vacías): no se borran para no romper pantallas
-- que aún las envíen al guardar un cliente.
-- ============================================================================
alter table public.clientes
  add column if not exists tarjeta_numero text;

-- ============================================================================
-- 032. PRECIO CERRADO DE UNA RESERVA
--
-- Algunos alquileres se pactan a un precio total fijo (no días × tarifa). Es el precio
-- del ALQUILER; el seguro y los complementos se suman aparte como siempre. Vacío = la
-- reserva se calcula por días × tarifa, como hasta ahora.
-- ============================================================================
alter table public.reservas
  add column if not exists precio_fijo numeric;

-- ============================================================================
-- 033. SEGUNDO CONDUCTOR DEL CLIENTE
--
-- Un cliente de alquiler puede añadir un segundo conductor: nombre, documento
-- (DNI/NIE/pasaporte) y número del permiso de conducir. Se guarda como un objeto
-- {nombre, dni, permiso}; vacío (null) = sin segundo conductor.
-- ============================================================================
alter table public.clientes
  add column if not exists segundo_conductor jsonb;

-- ============================================================================
-- 034. MÉTODO DE PAGO DE LA RESERVA
--
-- Cómo paga el cliente el alquiler: efectivo, tarjeta o transferencia. Es opcional
-- (vacío = sin indicar): las reservas que ya existen no lo tienen.
-- ============================================================================
alter table public.reservas
  add column if not exists metodo_pago text;

alter table public.reservas
  drop constraint if exists reservas_metodo_pago_check;
alter table public.reservas
  add constraint reservas_metodo_pago_check check (metodo_pago is null or metodo_pago in ('efectivo', 'tarjeta', 'transferencia'));

-- ============================================================================
-- 035. FECHA Y HORA DE INGRESO EN LA LISTA DEL MECÁNICO
--
-- La lista que ve cada mecánico (función taller_ordenes) ordenaba y enseñaba la «fecha de
-- recepción» de la orden, que es solo un día y a veces una fecha prevista (hay órdenes con
-- fecha futura). El momento real en que el coche entró al taller queda en el historial de la
-- orden («Vehículo recibido en taller», «Presupuesto aprobado — vehículo recibido en taller»,
-- «… desde cita»). Se añade el campo `ingreso` con ese instante; si la orden no lo tiene (antiguas),
-- se usa la fecha de recepción. El resto de campos no cambia. La lista sale del más antiguo al más nuevo.
-- ============================================================================
create or replace function public.taller_ordenes(p_tecnico text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(o order by o.ingreso asc, o.numero asc), '[]'::jsonb)
  from (
    select
      ot.id, ot.numero, ot.estado,
      ot.fecha_recepcion as recepcion,
      coalesce(
        (select min(e->>'fecha') from jsonb_array_elements(coalesce(ot.historial, '[]'::jsonb)) e
          where e->>'descripcion' ilike '%recibido en taller%'),
        ot.fecha_recepcion
      ) as ingreso,
      ot.fecha_estimada_entrega as "fechaEstimadaEntrega",
      ot.kilometraje_entrada as kilometraje,
      ot.descripcion_problema as problema,
      ot.diagnostico, ot.notas,
      ot.fecha_actualizacion as actualizada,
      jsonb_build_object('matricula', v.matricula, 'marca', v.marca, 'modelo', v.modelo, 'anio', v.anio, 'color', v.color) as vehiculo,
      (select coalesce(jsonb_agg(jsonb_build_object(
          'id', l->>'id', 'descripcion', l->>'descripcion', 'hecha', t.linea_id is not null,
          'hechaPor', t.hecha_por, 'hechaEn', t.hecha_en) order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
         left join public.ot_tareas t on t.ot_id = ot.id and t.linea_id = l->>'id'
        where l->>'tipo' = 'mano_de_obra') as tareas,
      (select coalesce(jsonb_agg(jsonb_build_object('descripcion', l->>'descripcion', 'cantidad', l->'cantidad') order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
        where l->>'tipo' = 'producto') as piezas
    from public.ordenes_trabajo ot
    left join public.vehiculos v on v.id = ot.vehiculo_id
    where ot.estado in ('recibido', 'en_reparacion', 'listo')
      and lower(btrim(ot.tecnico_asignado)) = lower(btrim(p_tecnico))
  ) o;
$function$;

-- ============================================================================
-- 036. MARCAR LA PRIMERA TAREA INICIA LA REPARACIÓN
--
-- Si el mecánico marcaba tareas con la orden en «Recibido» sin pulsar «Empezar», la orden se quedaba
-- en «Recibido» con trabajo ya hecho (el tablero decía «sin empezar» y «2 de 4 tareas» a la vez).
-- Ahora, al MARCAR una tarea de una orden en «Recibido», la orden pasa a «En reparación» y el historial
-- lo anota. Desmarcar no cambia el estado, y en «Listo» tampoco (para eso está «Reabrir»).
-- ============================================================================
create or replace function public.taller_ot_tarea(p_ot text, p_tecnico text, p_linea text, p_hecha boolean)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_desc text;
  v_ot public.ordenes_trabajo%rowtype;
  v_eventos jsonb;
begin
  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion', 'listo')
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found then return false; end if;

  select l->>'descripcion' into v_desc
    from jsonb_array_elements(v_ot.lineas) l
   where l->>'id' = p_linea and l->>'tipo' = 'mano_de_obra' limit 1;
  if v_desc is null then return false; end if;

  if p_hecha then
    insert into public.ot_tareas (ot_id, linea_id, hecha_por) values (p_ot, p_linea, p_tecnico)
      on conflict (ot_id, linea_id) do nothing;
  else
    delete from public.ot_tareas where ot_id = p_ot and linea_id = p_linea;
  end if;

  v_eventos := jsonb_build_array(jsonb_build_object(
    'fecha', ahora,
    'descripcion', p_tecnico || case when p_hecha then ' marcó como hecha: ' else ' desmarcó: ' end || left(v_desc, 120)));
  -- Primera tarea marcada con la orden aún en «Recibido»: empieza la reparación.
  if p_hecha and v_ot.estado = 'recibido' then
    v_eventos := v_eventos || jsonb_build_array(jsonb_build_object(
      'fecha', ahora, 'descripcion', 'Reparación iniciada por ' || p_tecnico || ' al marcar la primera tarea'));
  end if;

  update public.ordenes_trabajo set
    historial = coalesce(historial, '[]'::jsonb) || v_eventos,
    estado = case when p_hecha and v_ot.estado = 'recibido' then 'en_reparacion' else estado end,
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$function$;

-- ============================================================================
-- 037. DURACIÓN DE CADA TAREA (lo que el mecánico tardó de verdad)
--
-- Al marcar una tarea como hecha, el mecánico indica cuánto tiempo le llevó (15 min, 30 min, 1 h…)
-- para que el taller vea el tiempo real y lo compare con las horas que cobra. Se guarda en minutos en
-- `ot_tareas.duracion_min` (vacío en las tareas anteriores a este cambio o si el mecánico no lo indicó).
--  · taller_ordenes devuelve `duracionMin` en cada tarea.
--  · taller_ot_tarea recibe `p_duracion` (opcional, para que una página abierta con la versión anterior siga
--    funcionando). Si la tarea ya estaba hecha y llega una duración, la corrige y lo anota en el historial.
-- ============================================================================
alter table public.ot_tareas
  add column if not exists duracion_min integer
  check (duracion_min is null or (duracion_min between 5 and 1440));

create or replace function public.taller_ordenes(p_tecnico text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(o order by o.ingreso asc, o.numero asc), '[]'::jsonb)
  from (
    select
      ot.id, ot.numero, ot.estado,
      ot.fecha_recepcion as recepcion,
      coalesce(
        (select min(e->>'fecha') from jsonb_array_elements(coalesce(ot.historial, '[]'::jsonb)) e
          where e->>'descripcion' ilike '%recibido en taller%'),
        ot.fecha_recepcion
      ) as ingreso,
      ot.fecha_estimada_entrega as "fechaEstimadaEntrega",
      ot.kilometraje_entrada as kilometraje,
      ot.descripcion_problema as problema,
      ot.diagnostico, ot.notas,
      ot.fecha_actualizacion as actualizada,
      jsonb_build_object('matricula', v.matricula, 'marca', v.marca, 'modelo', v.modelo, 'anio', v.anio, 'color', v.color) as vehiculo,
      (select coalesce(jsonb_agg(jsonb_build_object(
          'id', l->>'id', 'descripcion', l->>'descripcion', 'hecha', t.linea_id is not null,
          'hechaPor', t.hecha_por, 'hechaEn', t.hecha_en, 'duracionMin', t.duracion_min) order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
         left join public.ot_tareas t on t.ot_id = ot.id and t.linea_id = l->>'id'
        where l->>'tipo' = 'mano_de_obra') as tareas,
      (select coalesce(jsonb_agg(jsonb_build_object('descripcion', l->>'descripcion', 'cantidad', l->'cantidad') order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
        where l->>'tipo' = 'producto') as piezas
    from public.ordenes_trabajo ot
    left join public.vehiculos v on v.id = ot.vehiculo_id
    where ot.estado in ('recibido', 'en_reparacion', 'listo')
      and lower(btrim(ot.tecnico_asignado)) = lower(btrim(p_tecnico))
  ) o;
$function$;

-- Se sustituye la firma de 4 parámetros por la de 5 (con el último opcional) para que no haya dos versiones ambiguas.
drop function if exists public.taller_ot_tarea(text, text, text, boolean);

create or replace function public.taller_ot_tarea(p_ot text, p_tecnico text, p_linea text, p_hecha boolean, p_duracion integer default null)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_desc text;
  v_ot public.ordenes_trabajo%rowtype;
  v_eventos jsonb;
  v_ya boolean;
  v_dur_anterior integer;
  v_texto_dur text;
begin
  if p_duracion is not null and (p_duracion < 5 or p_duracion > 1440) then return false; end if;

  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion', 'listo')
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found then return false; end if;

  select l->>'descripcion' into v_desc
    from jsonb_array_elements(v_ot.lineas) l
   where l->>'id' = p_linea and l->>'tipo' = 'mano_de_obra' limit 1;
  if v_desc is null then return false; end if;

  select true, duracion_min into v_ya, v_dur_anterior
    from public.ot_tareas where ot_id = p_ot and linea_id = p_linea;
  v_ya := coalesce(v_ya, false);

  -- «1 h 15 min», «45 min», «2 h»
  v_texto_dur := case when p_duracion is null then null
    else case when p_duracion >= 60 then (p_duracion / 60) || ' h' || case when p_duracion % 60 > 0 then ' ' || (p_duracion % 60) || ' min' else '' end
              else p_duracion || ' min' end end;

  if p_hecha then
    if v_ya then
      -- Ya estaba hecha: solo se admite corregir la duración; si no cambia, no hay nada que anotar.
      if p_duracion is null or p_duracion is not distinct from v_dur_anterior then return true; end if;
      update public.ot_tareas set duracion_min = p_duracion where ot_id = p_ot and linea_id = p_linea;
      update public.ordenes_trabajo set
        historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
          'fecha', ahora, 'descripcion', p_tecnico || ' indicó que "' || left(v_desc, 120) || '" le llevó ' || v_texto_dur)),
        fecha_actualizacion = ahora
       where id = p_ot;
      return true;
    end if;
    insert into public.ot_tareas (ot_id, linea_id, hecha_por, duracion_min) values (p_ot, p_linea, p_tecnico, p_duracion)
      on conflict (ot_id, linea_id) do nothing;
  else
    delete from public.ot_tareas where ot_id = p_ot and linea_id = p_linea;
  end if;

  v_eventos := jsonb_build_array(jsonb_build_object(
    'fecha', ahora,
    'descripcion', p_tecnico || case when p_hecha then ' marcó como hecha: ' else ' desmarcó: ' end || left(v_desc, 120)
                   || case when p_hecha and v_texto_dur is not null then ' (' || v_texto_dur || ')' else '' end));
  -- Primera tarea marcada con la orden aún en «Recibido»: empieza la reparación.
  if p_hecha and v_ot.estado = 'recibido' then
    v_eventos := v_eventos || jsonb_build_array(jsonb_build_object(
      'fecha', ahora, 'descripcion', 'Reparación iniciada por ' || p_tecnico || ' al marcar la primera tarea'));
  end if;

  update public.ordenes_trabajo set
    historial = coalesce(historial, '[]'::jsonb) || v_eventos,
    estado = case when p_hecha and v_ot.estado = 'recibido' then 'en_reparacion' else estado end,
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$function$;

revoke execute on function public.taller_ot_tarea(text, text, text, boolean, integer) from public, anon, authenticated;
grant execute on function public.taller_ot_tarea(text, text, text, boolean, integer) to service_role;

-- ============================================================================
-- 038. CAMBIO DE ACEITE EN LA FICHA DEL VEHÍCULO
--
-- Tres datos opcionales en «Fechas de control»: cuándo se hizo el último cambio de aceite, con cuántos
-- kilómetros y cuándo toca el próximo. Fechas como texto AAAA-MM-DD (igual que ITV, seguro e impuesto).
-- ============================================================================
alter table public.vehiculos
  add column if not exists aceite_fecha text,
  add column if not exists aceite_km integer check (aceite_km is null or aceite_km >= 0),
  add column if not exists aceite_proxima_fecha text;


-- ============================================================================
-- 039. CHECK LIST DEL CAMBIO DE ACEITE (filtros de aire, aceite, diésel y habitáculo)
--
--  · `ordenes_trabajo.es_cambio_aceite`: interruptor que pone el taller en la orden. Solo si está activo
--    aparece el check list (al mecánico y en la ficha de la orden).
--  · `ot_filtros`: un registro por filtro marcado (aire / aceite / diesel / habitaculo) con `cambiado`
--    true («Cambiado») o false («No se cambió»). Sin registro = sin revisar. Va en su propia tabla, como
--    `ot_tareas`: el formulario del taller guarda la orden entera y habría pisado lo que marca el mecánico.
--  · `taller_ordenes` devuelve `cambioAceite` y `filtros` de cada orden.
--  · `taller_ot_filtro` (mecánico) marca o quita un filtro y lo anota en el historial de la orden.
--    El personal escribe en `ot_filtros` directamente (mismo permiso que el resto del trabajo diario).
-- ============================================================================
alter table public.ordenes_trabajo
  add column if not exists es_cambio_aceite boolean not null default false;

create table if not exists public.ot_filtros (
  ot_id       text not null references public.ordenes_trabajo(id) on delete cascade,
  filtro      text not null check (filtro in ('aire', 'aceite', 'diesel', 'habitaculo')),
  cambiado    boolean not null,
  marcado_por text not null,
  marcado_en  timestamptz not null default now(),
  primary key (ot_id, filtro)
);

alter table public.ot_filtros enable row level security;
drop policy if exists activos_all on public.ot_filtros;
create policy activos_all on public.ot_filtros
  for all to authenticated
  using ((select public.es_usuario_activo()))
  with check ((select public.es_usuario_activo()));

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ot_filtros') then
    alter publication supabase_realtime add table public.ot_filtros;
  end if;
end $$;

create or replace function public.taller_ordenes(p_tecnico text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(o order by o.ingreso asc, o.numero asc), '[]'::jsonb)
  from (
    select
      ot.id, ot.numero, ot.estado,
      ot.fecha_recepcion as recepcion,
      coalesce(
        (select min(e->>'fecha') from jsonb_array_elements(coalesce(ot.historial, '[]'::jsonb)) e
          where e->>'descripcion' ilike '%recibido en taller%'),
        ot.fecha_recepcion
      ) as ingreso,
      ot.fecha_estimada_entrega as "fechaEstimadaEntrega",
      ot.kilometraje_entrada as kilometraje,
      ot.descripcion_problema as problema,
      ot.diagnostico, ot.notas,
      ot.fecha_actualizacion as actualizada,
      jsonb_build_object('matricula', v.matricula, 'marca', v.marca, 'modelo', v.modelo, 'anio', v.anio, 'color', v.color) as vehiculo,
      (select coalesce(jsonb_agg(jsonb_build_object(
          'id', l->>'id', 'descripcion', l->>'descripcion', 'hecha', t.linea_id is not null,
          'hechaPor', t.hecha_por, 'hechaEn', t.hecha_en, 'duracionMin', t.duracion_min) order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
         left join public.ot_tareas t on t.ot_id = ot.id and t.linea_id = l->>'id'
        where l->>'tipo' = 'mano_de_obra') as tareas,
      (select coalesce(jsonb_agg(jsonb_build_object('descripcion', l->>'descripcion', 'cantidad', l->'cantidad') order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
        where l->>'tipo' = 'producto') as piezas,
      ot.es_cambio_aceite as "cambioAceite",
      coalesce((select jsonb_object_agg(f.filtro, f.cambiado) from public.ot_filtros f where f.ot_id = ot.id), '{}'::jsonb) as filtros
    from public.ordenes_trabajo ot
    left join public.vehiculos v on v.id = ot.vehiculo_id
    where ot.estado in ('recibido', 'en_reparacion', 'listo')
      and lower(btrim(ot.tecnico_asignado)) = lower(btrim(p_tecnico))
  ) o;
$function$;

-- p_cambiado = true («Cambiado») / false («No se cambió») / null (quitar la marca).
create or replace function public.taller_ot_filtro(p_ot text, p_tecnico text, p_filtro text, p_cambiado boolean)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_ot public.ordenes_trabajo%rowtype;
  v_nombre text;
  v_antes boolean;
  v_hay boolean;
  v_texto text;
begin
  v_nombre := case p_filtro when 'aire' then 'filtro de aire' when 'aceite' then 'filtro de aceite'
                            when 'diesel' then 'filtro de diésel' when 'habitaculo' then 'filtro de habitáculo' end;
  if v_nombre is null then return false; end if;

  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion', 'listo') and es_cambio_aceite
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found then return false; end if;

  select true, cambiado into v_hay, v_antes from public.ot_filtros where ot_id = p_ot and filtro = p_filtro;
  v_hay := coalesce(v_hay, false);

  -- Sin cambios reales no se anota nada.
  if (p_cambiado is null and not v_hay) or (p_cambiado is not null and v_hay and v_antes = p_cambiado) then return true; end if;

  if p_cambiado is null then
    delete from public.ot_filtros where ot_id = p_ot and filtro = p_filtro;
    v_texto := p_tecnico || ' quitó la marca del ' || v_nombre;
  else
    insert into public.ot_filtros (ot_id, filtro, cambiado, marcado_por) values (p_ot, p_filtro, p_cambiado, p_tecnico)
      on conflict (ot_id, filtro) do update set cambiado = excluded.cambiado, marcado_por = excluded.marcado_por, marcado_en = now();
    v_texto := p_tecnico || ' marcó el ' || v_nombre || ': ' || case when p_cambiado then 'cambiado' else 'no se cambió' end;
  end if;

  update public.ordenes_trabajo set
    historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('fecha', ahora, 'descripcion', v_texto)),
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$function$;

revoke execute on function public.taller_ot_filtro(text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.taller_ot_filtro(text, text, text, boolean) to service_role;


-- ============================================================================
-- 040. EL MECÁNICO ACTIVA EL CAMBIO DE ACEITE Y ANOTA EL PRÓXIMO CAMBIO
--
--  · `taller_ot_cambio_aceite`: el mecánico marca (o quita) «Es un cambio de aceite» en su orden.
--  · `taller_ot_aceite_proximo`: al terminar el cambio, el mecánico indica la fecha del próximo. Esa misma acción
--    rellena la ficha del vehículo: último cambio = hoy (hora de Madrid), km = los de salida de la orden (o los de
--    entrada) y próximo cambio = la fecha indicada. Queda anotado en el historial de la orden.
--  · `taller_ordenes` devuelve `proximoCambio` (el anotado en esta visita) para que el mecánico lo vea.
-- ============================================================================
create or replace function public.taller_ordenes(p_tecnico text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(o order by o.ingreso asc, o.numero asc), '[]'::jsonb)
  from (
    select
      ot.id, ot.numero, ot.estado,
      ot.fecha_recepcion as recepcion,
      coalesce(
        (select min(e->>'fecha') from jsonb_array_elements(coalesce(ot.historial, '[]'::jsonb)) e
          where e->>'descripcion' ilike '%recibido en taller%'),
        ot.fecha_recepcion
      ) as ingreso,
      ot.fecha_estimada_entrega as "fechaEstimadaEntrega",
      ot.kilometraje_entrada as kilometraje,
      ot.descripcion_problema as problema,
      ot.diagnostico, ot.notas,
      ot.fecha_actualizacion as actualizada,
      jsonb_build_object('matricula', v.matricula, 'marca', v.marca, 'modelo', v.modelo, 'anio', v.anio, 'color', v.color) as vehiculo,
      (select coalesce(jsonb_agg(jsonb_build_object(
          'id', l->>'id', 'descripcion', l->>'descripcion', 'hecha', t.linea_id is not null,
          'hechaPor', t.hecha_por, 'hechaEn', t.hecha_en, 'duracionMin', t.duracion_min) order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
         left join public.ot_tareas t on t.ot_id = ot.id and t.linea_id = l->>'id'
        where l->>'tipo' = 'mano_de_obra') as tareas,
      (select coalesce(jsonb_agg(jsonb_build_object('descripcion', l->>'descripcion', 'cantidad', l->'cantidad') order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
        where l->>'tipo' = 'producto') as piezas,
      ot.es_cambio_aceite as "cambioAceite",
      -- Próximo cambio ya anotado en esta visita (si la ficha tiene un cambio de esta orden o posterior); el de un ciclo anterior no se enseña.
      case when v.aceite_fecha is not null and v.aceite_fecha >= ot.fecha_recepcion then v.aceite_proxima_fecha end as "proximoCambio",
      coalesce((select jsonb_object_agg(f.filtro, f.cambiado) from public.ot_filtros f where f.ot_id = ot.id), '{}'::jsonb) as filtros
    from public.ordenes_trabajo ot
    left join public.vehiculos v on v.id = ot.vehiculo_id
    where ot.estado in ('recibido', 'en_reparacion', 'listo')
      and lower(btrim(ot.tecnico_asignado)) = lower(btrim(p_tecnico))
  ) o;
$function$;


create or replace function public.taller_ot_cambio_aceite(p_ot text, p_tecnico text, p_activo boolean)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_ot public.ordenes_trabajo%rowtype;
begin
  if p_activo is null then return false; end if;
  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion', 'listo')
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found then return false; end if;
  if v_ot.es_cambio_aceite = p_activo then return true; end if;
  update public.ordenes_trabajo set
    es_cambio_aceite = p_activo,
    historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'fecha', ahora, 'descripcion', p_tecnico || case when p_activo then ' marcó la orden como cambio de aceite' else ' quitó la marca de cambio de aceite' end)),
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$function$;

create or replace function public.taller_ot_aceite_proximo(p_ot text, p_tecnico text, p_fecha text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_ot public.ordenes_trabajo%rowtype;
  v_fecha date;
  v_km integer;
begin
  if p_fecha is null or p_fecha !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  begin v_fecha := p_fecha::date; exception when others then return false; end;
  if to_char(v_fecha, 'YYYY-MM-DD') <> p_fecha or v_fecha < hoy or v_fecha > hoy + 3650 then return false; end if;

  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion', 'listo') and es_cambio_aceite
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found or v_ot.vehiculo_id is null then return false; end if;

  v_km := coalesce(nullif(v_ot.kilometraje_salida, 0), nullif(v_ot.kilometraje_entrada, 0));
  update public.vehiculos set
    aceite_fecha = to_char(hoy, 'YYYY-MM-DD'),
    aceite_km = coalesce(v_km, aceite_km),
    aceite_proxima_fecha = p_fecha
   where id = v_ot.vehiculo_id;
  if not found then return false; end if;

  update public.ordenes_trabajo set
    historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'fecha', ahora, 'descripcion', p_tecnico || ' anotó el próximo cambio de aceite: ' || to_char(v_fecha, 'DD/MM/YYYY') || ' (ficha del vehículo actualizada)')),
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$function$;

revoke execute on function public.taller_ot_cambio_aceite(text, text, boolean) from public, anon, authenticated;
revoke execute on function public.taller_ot_aceite_proximo(text, text, text) from public, anon, authenticated;
grant execute on function public.taller_ot_cambio_aceite(text, text, boolean) to service_role;
grant execute on function public.taller_ot_aceite_proximo(text, text, text) to service_role;

-- Tiempo real también en vehículos: lo que anota el mecánico en la ficha le llega al personal sin recargar
-- (si no, una ficha antigua abierta podía guardar encima y borrarlo).
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'vehiculos') then
    alter publication supabase_realtime add table public.vehiculos;
  end if;
end $$;


-- ============================================================================
-- 041. ALERTAS: CAMBIO DE ACEITE EN VEZ DE MANTENIMIENTO POR KM, Y CONTROL DE AVISOS
--
--  · Se deja de crear la alerta de «mantenimiento» (km del coche + 15.000): era un número sin base real.
--    Las filas que ya existen NO se borran; la app simplemente no las enseña.
--  · Nueva alerta `aceite`: nace de `vehiculos.aceite_proxima_fecha` (la fecha que pone el mecánico o el taller).
--    Si cambia la fecha, la alerta se reabre con la nueva (igual que ITV/seguro/impuesto). Si se borra la fecha, se borra la alerta.
--  · `notificaciones.referencia`: qué dato motivó el aviso (la fecha del próximo cambio, o la orden), para no repetir
--    nunca el mismo aviso aunque pase el tiempo.
--  · `clientes.no_avisar`: el cliente pidió no recibir avisos.
-- ============================================================================
alter table public.notificaciones add column if not exists referencia text;
alter table public.clientes add column if not exists no_avisar boolean not null default false;

create or replace function public.crear_alertas_vehiculo()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.itv_vencimiento is not null and new.itv_vencimiento <> '' then
    insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
    values (new.id, 'itv',
      'Inspección Técnica obligatoria (ITV) programada para el vencimiento: ' || new.itv_vencimiento || '.',
      'activa', new.itv_vencimiento);
  end if;
  if new.seguro_vencimiento is not null and new.seguro_vencimiento <> '' then
    insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
    values (new.id, 'seguro',
      'Póliza de seguro con vencimiento el ' || new.seguro_vencimiento || '.',
      'activa', new.seguro_vencimiento);
  end if;
  if new.impuesto_vencimiento is not null and new.impuesto_vencimiento <> '' then
    insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
    values (new.id, 'impuesto',
      'Impuesto de circulación con vencimiento el ' || new.impuesto_vencimiento || '.',
      'activa', new.impuesto_vencimiento);
  end if;
  if new.aceite_proxima_fecha is not null and new.aceite_proxima_fecha <> '' then
    insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
    values (new.id, 'aceite',
      'Cambio de aceite previsto para el ' || new.aceite_proxima_fecha || '.',
      'activa', new.aceite_proxima_fecha);
  end if;
  return new;
end;
$$;

create or replace function public.sincronizar_alerta_aceite()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_alerta_id text;
begin
  if new.aceite_proxima_fecha is null or new.aceite_proxima_fecha = '' then
    delete from public.alertas where vehiculo_id = new.id and tipo = 'aceite' and estado <> 'atendida';
    return new;
  end if;
  select id into v_alerta_id from public.alertas
    where vehiculo_id = new.id and tipo = 'aceite' order by id desc limit 1;
  if v_alerta_id is null then
    insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
    values (new.id, 'aceite', 'Cambio de aceite previsto para el ' || new.aceite_proxima_fecha || '.', 'activa', new.aceite_proxima_fecha);
  else
    update public.alertas set estado = 'activa', fecha_limite = new.aceite_proxima_fecha,
      descripcion = 'Cambio de aceite previsto para el ' || new.aceite_proxima_fecha || '.'
      where id = v_alerta_id;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_vehiculos_sync_alerta_aceite on public.vehiculos;
create trigger trg_vehiculos_sync_alerta_aceite
  after update of aceite_proxima_fecha on public.vehiculos
  for each row when (new.aceite_proxima_fecha is distinct from old.aceite_proxima_fecha)
  execute function public.sincronizar_alerta_aceite();
revoke execute on function public.sincronizar_alerta_aceite() from public, anon, authenticated;

-- Vehículos que ya tienen fecha de próximo cambio y aún no tienen su alerta.
insert into public.alertas (vehiculo_id, tipo, descripcion, estado, fecha_limite)
select v.id, 'aceite', 'Cambio de aceite previsto para el ' || v.aceite_proxima_fecha || '.', 'activa', v.aceite_proxima_fecha
  from public.vehiculos v
 where v.aceite_proxima_fecha is not null and v.aceite_proxima_fecha <> ''
   and not exists (select 1 from public.alertas a where a.vehiculo_id = v.id and a.tipo = 'aceite');


-- ============================================================================
-- 042. KM DEL PRÓXIMO CAMBIO DE ACEITE
--
--  · `vehiculos.aceite_proximo_km`: el cambio también se recomienda a un kilometraje («o a los 100.000 km»).
--    Lo anota el mecánico al terminar, junto con la fecha del próximo cambio (opcional).
--  · `taller_ot_aceite_proximo` recibe `p_km` (opcional); debe ser posterior a los km del cambio actual.
--  · `taller_ordenes` devuelve `proximoKm`.
-- ============================================================================
alter table public.vehiculos
  add column if not exists aceite_proximo_km integer check (aceite_proximo_km is null or aceite_proximo_km >= 0);

create or replace function public.taller_ordenes(p_tecnico text)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select coalesce(jsonb_agg(o order by o.ingreso asc, o.numero asc), '[]'::jsonb)
  from (
    select
      ot.id, ot.numero, ot.estado,
      ot.fecha_recepcion as recepcion,
      coalesce(
        (select min(e->>'fecha') from jsonb_array_elements(coalesce(ot.historial, '[]'::jsonb)) e
          where e->>'descripcion' ilike '%recibido en taller%'),
        ot.fecha_recepcion
      ) as ingreso,
      ot.fecha_estimada_entrega as "fechaEstimadaEntrega",
      ot.kilometraje_entrada as kilometraje,
      ot.descripcion_problema as problema,
      ot.diagnostico, ot.notas,
      ot.fecha_actualizacion as actualizada,
      jsonb_build_object('matricula', v.matricula, 'marca', v.marca, 'modelo', v.modelo, 'anio', v.anio, 'color', v.color) as vehiculo,
      (select coalesce(jsonb_agg(jsonb_build_object(
          'id', l->>'id', 'descripcion', l->>'descripcion', 'hecha', t.linea_id is not null,
          'hechaPor', t.hecha_por, 'hechaEn', t.hecha_en, 'duracionMin', t.duracion_min) order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
         left join public.ot_tareas t on t.ot_id = ot.id and t.linea_id = l->>'id'
        where l->>'tipo' = 'mano_de_obra') as tareas,
      (select coalesce(jsonb_agg(jsonb_build_object('descripcion', l->>'descripcion', 'cantidad', l->'cantidad') order by ord), '[]'::jsonb)
         from jsonb_array_elements(ot.lineas) with ordinality as x(l, ord)
        where l->>'tipo' = 'producto') as piezas,
      ot.es_cambio_aceite as "cambioAceite",
      -- Próximo cambio ya anotado en esta visita (si la ficha tiene un cambio de esta orden o posterior); el de un ciclo anterior no se enseña.
      case when v.aceite_fecha is not null and v.aceite_fecha >= ot.fecha_recepcion then v.aceite_proxima_fecha end as "proximoCambio",
      case when v.aceite_fecha is not null and v.aceite_fecha >= ot.fecha_recepcion then v.aceite_proximo_km end as "proximoKm",
      coalesce((select jsonb_object_agg(f.filtro, f.cambiado) from public.ot_filtros f where f.ot_id = ot.id), '{}'::jsonb) as filtros
    from public.ordenes_trabajo ot
    left join public.vehiculos v on v.id = ot.vehiculo_id
    where ot.estado in ('recibido', 'en_reparacion', 'listo')
      and lower(btrim(ot.tecnico_asignado)) = lower(btrim(p_tecnico))
  ) o;
$function$;



-- Se sustituye la firma de 3 parámetros por la de 4 (con el último opcional) para que no haya dos versiones ambiguas.
drop function if exists public.taller_ot_aceite_proximo(text, text, text);

create or replace function public.taller_ot_aceite_proximo(p_ot text, p_tecnico text, p_fecha text, p_km integer default null)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  hoy date := (now() at time zone 'Europe/Madrid')::date;
  v_ot public.ordenes_trabajo%rowtype;
  v_fecha date;
  v_km integer;
begin
  if p_km is not null and (p_km < 0 or p_km > 2000000) then return false; end if;
  if p_fecha is null or p_fecha !~ '^\d{4}-\d{2}-\d{2}$' then return false; end if;
  begin v_fecha := p_fecha::date; exception when others then return false; end;
  if to_char(v_fecha, 'YYYY-MM-DD') <> p_fecha or v_fecha < hoy or v_fecha > hoy + 3650 then return false; end if;

  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion', 'listo') and es_cambio_aceite
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found or v_ot.vehiculo_id is null then return false; end if;

  v_km := coalesce(nullif(v_ot.kilometraje_salida, 0), nullif(v_ot.kilometraje_entrada, 0));
  -- El próximo cambio por km tiene que ser posterior a los km a los que se hace este (si se conocen).
  if p_km is not null and coalesce(v_km, 0) > 0 and p_km <= v_km then return false; end if;
  update public.vehiculos set
    aceite_fecha = to_char(hoy, 'YYYY-MM-DD'),
    aceite_km = coalesce(v_km, aceite_km),
    aceite_proxima_fecha = p_fecha,
    aceite_proximo_km = p_km
   where id = v_ot.vehiculo_id;
  if not found then return false; end if;

  update public.ordenes_trabajo set
    historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'fecha', ahora, 'descripcion', p_tecnico || ' anotó el próximo cambio de aceite: ' || to_char(v_fecha, 'DD/MM/YYYY')
        || case when p_km is not null then ' o a los ' || replace(to_char(p_km, 'FM999G999G999'), ',', '.') || ' km' else '' end
        || ' (ficha del vehículo actualizada)')),
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$function$;


revoke execute on function public.taller_ot_aceite_proximo(text, text, text, integer) from public, anon, authenticated;
grant execute on function public.taller_ot_aceite_proximo(text, text, text, integer) to service_role;


-- ============================================================================
-- 043. AMPLIACIÓN DE UN ALQUILER: LO INICIAL Y LOS EXTRAS, POR SEPARADO
--
-- `reservas.ampliacion` guarda, cuando un alquiler se amplía, lo que valía al principio (días y total) y cada ampliación
-- (días adicionales, su importe y la nueva fecha de devolución). La ficha y el contrato lo enseñan como «Reserva inicial» y
-- «Extras: N días adicionales», y el total es la suma. Vacío = el alquiler nunca se amplió.
-- ============================================================================
alter table public.reservas add column if not exists ampliacion jsonb;


-- ============================================================================
-- 044. SERVICIOS DEL TALLER (catálogo con precio para las líneas de mano de obra)
--
-- Se editan en Empresa → Servicios del taller. Al añadir una línea de mano de obra a una orden, se elige
-- uno (rellena la descripción y el precio, que se pueden cambiar) o se escribe uno nuevo. Cambiar o borrar un
-- servicio no toca las órdenes que ya lo llevan: la línea guarda su propia copia del texto y del precio.
-- ============================================================================
create table if not exists public.servicios_taller (
  id      text primary key,
  nombre  text not null,
  precio  numeric(10,2) not null check (precio >= 0),
  activo  boolean not null default true,
  orden   integer not null default 0
);
create unique index if not exists servicios_taller_nombre_unico_idx on public.servicios_taller (lower(btrim(nombre)));

alter table public.servicios_taller enable row level security;
drop policy if exists activos_all on public.servicios_taller;
create policy activos_all on public.servicios_taller for all to authenticated
  using ((select public.es_usuario_activo())) with check ((select public.es_usuario_activo()));

insert into public.servicios_taller (id, nombre, precio, orden) values
  ('serv-mano-de-obra',      'Mano de obra',       45,  1),
  ('serv-cambio-de-aceite',  'Cambio de aceite',   120, 2),
  ('serv-revision-pre-itv',  'Revisión pre-ITV',   80,  3)
on conflict (id) do nothing;

-- ============================================================================
-- 045. COPIAS FIJAS DE LOS PRESUPUESTOS DE LAS ÓRDENES
--
-- Cada vez que un presupuesto se envía o se aprueba (o se guarda a mano) se congela una copia de lo que
-- decía en ese momento, para poder seguir el primero y los posteriores aunque la orden cambie después.
-- La app solo puede AÑADIR copias: no hay políticas de modificación ni de borrado. Si se elimina la orden
-- entera, sus copias se van con ella. La fecha y quién la guardó los pone la base de datos.
-- ============================================================================
create table if not exists public.ot_presupuestos (
  id         text primary key,
  ot_id      text not null references public.ordenes_trabajo(id) on delete cascade,
  motivo     text not null check (motivo in ('enviado', 'aprobado', 'copia')),
  contenido  jsonb not null,
  total      numeric(12,2) not null,
  creado_en  timestamptz not null default now(),
  creado_por text
);
create index if not exists ot_presupuestos_ot_idx on public.ot_presupuestos (ot_id);

create or replace function public.ot_presupuestos_sello()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.creado_en := now();
  new.creado_por := coalesce((select nombre from public.usuarios where id = auth.uid()), 'desconocido');
  return new;
end;
$$;
drop trigger if exists ot_presupuestos_sello on public.ot_presupuestos;
create trigger ot_presupuestos_sello before insert on public.ot_presupuestos
  for each row execute function public.ot_presupuestos_sello();
revoke execute on function public.ot_presupuestos_sello() from public, anon, authenticated;

alter table public.ot_presupuestos enable row level security;
drop policy if exists ot_presupuestos_read on public.ot_presupuestos;
drop policy if exists ot_presupuestos_insert on public.ot_presupuestos;
create policy ot_presupuestos_read on public.ot_presupuestos
  for select to authenticated using ((select public.es_usuario_activo()));
create policy ot_presupuestos_insert on public.ot_presupuestos
  for insert to authenticated with check ((select public.es_usuario_activo()));

-- ============================================================================
-- 046. KILOMETRAJE AL TERMINAR LA REPARACIÓN
--
-- Al marcar el coche como listo desde su enlace, el mecánico anota los km que tiene ahora. Se guardan en la
-- orden (`kilometraje_salida`), en el historial y en la ficha del vehículo.
--  · No pueden ser menos que los de entrada.
--  · La ficha solo sube, salvo que su valor fuera el anotado antes al terminar esta misma orden: así un dato
--    mal tecleado se corrige reabriendo la orden y marcándola de nuevo.
-- ============================================================================
create or replace function public.taller_ot_listo(p_ot text, p_tecnico text, p_km integer)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_ot public.ordenes_trabajo%rowtype;
begin
  if p_km is null or p_km <= 0 or p_km > 2000000 then return false; end if;

  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion')
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found then return false; end if;
  if p_km < coalesce(v_ot.kilometraje_entrada, 0) then return false; end if;

  update public.vehiculos set
    kilometraje = case when kilometraje = v_ot.kilometraje_salida then p_km else greatest(coalesce(kilometraje, 0), p_km) end
   where id = v_ot.vehiculo_id;

  update public.ordenes_trabajo set
    estado = 'listo',
    kilometraje_salida = p_km,
    historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'fecha', ahora, 'descripcion', 'Trabajo completado — marcado como listo por ' || p_tecnico
        || ' con ' || replace(to_char(p_km, 'FM999G999G999'), ',', '.') || ' km')),
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$function$;

revoke execute on function public.taller_ot_listo(text, text, integer) from public, anon, authenticated;
grant execute on function public.taller_ot_listo(text, text, integer) to service_role;

-- ============================================================================
-- 047. KILOMETRAJE DE ENTRADA PEDIDO AL MECÁNICO
--
-- Si al recibir el coche no se anotaron los km (0 o vacío), el enlace del mecánico se los pide. Solo puede
-- ponerlos cuando faltan: no cambia lo que haya anotado la oficina.
--  · Se guardan en la orden, en el historial y en la ficha del vehículo (que solo sube).
--  · Si en esta visita ya se había anotado el cambio de aceite sin km, se completan en la ficha (también al
--    marcar listo una orden sin km de entrada).
-- ============================================================================
create or replace function public.taller_ot_km_entrada(p_ot text, p_tecnico text, p_km integer)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_ot public.ordenes_trabajo%rowtype;
begin
  if p_km is null or p_km <= 0 or p_km > 2000000 then return false; end if;

  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion')
     and coalesce(kilometraje_entrada, 0) = 0
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found then return false; end if;

  update public.vehiculos set
    kilometraje = greatest(coalesce(kilometraje, 0), p_km),
    aceite_km = case when v_ot.es_cambio_aceite and aceite_fecha >= v_ot.fecha_recepcion then p_km else aceite_km end
   where id = v_ot.vehiculo_id;

  update public.ordenes_trabajo set
    kilometraje_entrada = p_km,
    historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'fecha', ahora, 'descripcion', p_tecnico || ' anotó los km de entrada: '
        || replace(to_char(p_km, 'FM999G999G999'), ',', '.') || ' km')),
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$function$;

revoke execute on function public.taller_ot_km_entrada(text, text, integer) from public, anon, authenticated;
grant execute on function public.taller_ot_km_entrada(text, text, integer) to service_role;

create or replace function public.taller_ot_listo(p_ot text, p_tecnico text, p_km integer)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  ahora text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_ot public.ordenes_trabajo%rowtype;
begin
  if p_km is null or p_km <= 0 or p_km > 2000000 then return false; end if;

  select * into v_ot from public.ordenes_trabajo
   where id = p_ot and estado in ('recibido', 'en_reparacion')
     and lower(btrim(tecnico_asignado)) = lower(btrim(p_tecnico))
   for update;
  if not found then return false; end if;
  if p_km < coalesce(v_ot.kilometraje_entrada, 0) then return false; end if;

  update public.vehiculos set
    kilometraje = case when kilometraje = v_ot.kilometraje_salida then p_km else greatest(coalesce(kilometraje, 0), p_km) end,
    aceite_km = case when v_ot.es_cambio_aceite and coalesce(v_ot.kilometraje_entrada, 0) = 0 and aceite_fecha >= v_ot.fecha_recepcion then p_km else aceite_km end
   where id = v_ot.vehiculo_id;

  update public.ordenes_trabajo set
    estado = 'listo',
    kilometraje_salida = p_km,
    historial = coalesce(historial, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'fecha', ahora, 'descripcion', 'Trabajo completado — marcado como listo por ' || p_tecnico
        || ' con ' || replace(to_char(p_km, 'FM999G999G999'), ',', '.') || ' km')),
    fecha_actualizacion = ahora
   where id = p_ot;
  return true;
end;
$function$;

-- ============================================================================
-- 048. PRESUPUESTO SIN REGISTRAR CLIENTE NI VEHÍCULO
--
-- Muchas personas piden presupuesto y luego no hacen el trabajo. La orden puede guardarse solo con los datos de
-- contacto (`contacto`: nombre, teléfono, correo, vehículo y matrícula en texto libre), sin cliente ni vehículo.
-- Al aprobarse, la app pide registrarlos y la orden queda enlazada a ellos.
-- ============================================================================
alter table public.ordenes_trabajo
  add column if not exists contacto jsonb;

-- ============================================================================
-- 049. VEHÍCULO DE LA FLOTA «NO DISPONIBLE»
--
-- Desde la ficha se puede retirar un coche del alquiler (avería, uso propio, venta…) sin sacarlo de la flota.
-- Mientras esté marcado no se le pueden asignar reservas; las que ya tenía no se anulan.
-- ============================================================================
alter table public.vehiculos
  add column if not exists no_disponible boolean not null default false,
  add column if not exists no_disponible_motivo text;
