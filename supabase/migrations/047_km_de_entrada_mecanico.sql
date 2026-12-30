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
