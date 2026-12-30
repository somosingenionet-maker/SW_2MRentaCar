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
