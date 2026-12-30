-- ============================================================================
-- 049. VEHÍCULO DE LA FLOTA «NO DISPONIBLE»
--
-- Desde la ficha se puede retirar un coche del alquiler (avería, uso propio, venta…) sin sacarlo de la flota.
-- Mientras esté marcado no se le pueden asignar reservas; las que ya tenía no se anulan.
-- ============================================================================
alter table public.vehiculos
  add column if not exists no_disponible boolean not null default false,
  add column if not exists no_disponible_motivo text;
