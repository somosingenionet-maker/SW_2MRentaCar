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
