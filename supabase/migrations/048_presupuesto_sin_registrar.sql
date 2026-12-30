-- ============================================================================
-- 048. PRESUPUESTO SIN REGISTRAR CLIENTE NI VEHÍCULO
--
-- Muchas personas piden presupuesto y luego no hacen el trabajo. La orden puede guardarse solo con los datos de
-- contacto (`contacto`: nombre, teléfono, correo, vehículo y matrícula en texto libre), sin cliente ni vehículo.
-- Al aprobarse, la app pide registrarlos y la orden queda enlazada a ellos.
-- ============================================================================
alter table public.ordenes_trabajo
  add column if not exists contacto jsonb;
