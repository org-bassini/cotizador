-- Arreglo de "canceling statement due to statement timeout" al publicar reportes.
-- 1) Índice para que borrar el reporte anterior (y sus filas) sea instantáneo.
--    Sin él, cada borrado recorre la tabla registros entera.
create index if not exists registros_reporte on public.registros(reporte_id);
analyze public.registros;

-- 2) Permisos evaluados una sola vez por consulta (no fila por fila)
drop policy if exists registros_admin on public.registros;
create policy registros_admin on public.registros for all
  using ((select public.es_admin())) with check ((select public.es_admin()));
drop policy if exists reportes_admin on public.reportes;
create policy reportes_admin on public.reportes for all
  using ((select public.es_admin())) with check ((select public.es_admin()));

-- 3) Más tiempo para los usuarios logueados (Supabase trae 8 segundos).
--    Recalcular el resumen de un mes grande puede pasar ese límite.
alter role authenticated set statement_timeout = '60s';
notify pgrst, 'reload config';
