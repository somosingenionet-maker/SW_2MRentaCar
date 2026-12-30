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
