-- App de asegurados · Organización Bassini
-- Correr una vez en Supabase → SQL Editor. Se puede volver a correr sin problema.
-- El asegurado entra con mail y clave. NO ve tablas directamente: todo lo lee con la función app_datos(),
-- que solo devuelve lo suyo (sus pólizas de cualquier compañía, sus cuotas y el estado de sus siniestros).

-- 1) Los usuarios de la app no son productores: que no se les cree un perfil del portal
create or replace function public.nuevo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_user_meta_data ->> 'tipo', '') = 'asegurado' then return new; end if;
  insert into perfiles(id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;

-- 2) Asegurados con acceso a la app. "nombres" = cómo figura en los reportes de las compañías (puede tener variantes)
create table if not exists public.app_asegurados (
  id          uuid primary key references auth.users(id) on delete cascade,
  nombre      text not null default '',
  nombres     text[] not null default '{}',
  polizas     text[] not null default '{}',   -- pólizas extra que se le asignan a mano (por ejemplo, a nombre de otro)
  email       text not null default '',
  telefono    text not null default '',
  activo      boolean not null default true,
  ultimo      timestamptz,                     -- último ingreso
  creado_por  uuid,
  creado      timestamptz not null default now()
);
alter table public.app_asegurados enable row level security;
drop policy if exists app_aseg_yo on public.app_asegurados;
create policy app_aseg_yo on public.app_asegurados for select using (id = (select auth.uid()) or (select public.es_admin()));
drop policy if exists app_aseg_admin on public.app_asegurados;
create policy app_aseg_admin on public.app_asegurados for all using ((select public.es_admin())) with check ((select public.es_admin()));
grant select, insert, update, delete on public.app_asegurados to authenticated;

-- 3) Todo lo que ve el asegurado, en una sola consulta
create or replace function public.app_datos() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  a app_asegurados; pols text[]; r jsonb;
begin
  select * into a from app_asegurados where id = auth.uid() and activo;
  if a.id is null then return null; end if;

  -- pólizas vigentes: último mes publicado de cada compañía
  with ult as (select compania, max(periodo) per from reportes where tipo = 'cartera' group by compania),
  car as (
    select g.compania, g.codigo_productor, g.datos from registros g join ult u on u.compania = g.compania and u.per = g.periodo
    where g.tipo = 'cartera' and (g.datos ->> 't' = any(a.nombres) or g.datos ->> 'p' = any(a.polizas)))
  select coalesce(array_agg(distinct datos ->> 'p'), '{}'),
         coalesce(jsonb_agg(jsonb_build_object('cia', compania, 'cod', codigo_productor) || datos), '[]')
    into pols, r from car;

  return jsonb_build_object(
    'nombre', a.nombre,
    'polizas', r,
    -- vehículos y coberturas (último mes con detalle de cada compañía)
    'vehiculos', (with ult as (select compania, max(periodo) per from reportes where tipo = 'coberturas' group by compania)
      select coalesce(jsonb_agg(jsonb_build_object('cia', g.compania) || g.datos), '[]') from registros g join ult u on u.compania = g.compania and u.per = g.periodo
      where g.tipo = 'coberturas' and g.datos ->> 'p' = any(pols)),
    -- cuotas vencidas y por vencer (último corte de deuda)
    'deuda', (select coalesce(jsonb_agg(jsonb_build_object('cia', g.compania) || g.datos), '[]') from registros g
      where g.tipo = 'deuda' and (g.datos ->> 'p' = any(pols) or g.datos ->> 't' = any(a.nombres))),
    'deuda_corte', (select max(coalesce(fecha_corte, periodo)) from reportes where tipo = 'deuda'),
    -- siniestros: solo estado y datos básicos (sin las notas internas)
    'siniestros', (select coalesce(jsonb_agg(jsonb_build_object('estado', s.estado, 'tipo', s.tipo, 'cia', s.compania, 'poliza', s.poliza, 'nro', s.nro_siniestro,
        'bien', s.bien, 'fecha', coalesce(s.fecha, s.fecha_denuncia), 'act', s.actualizado) order by s.actualizado desc), '[]')
      from siniestros s where s.poliza = any(pols) or lower(s.asegurado) = any(select lower(x) from unnest(a.nombres) x)),
    -- productor de cada póliza (nombre según el padrón)
    'productores', (select coalesce(jsonb_object_agg(cod, nom), '{}') from (
      select distinct (case when p.compania = 'Segurometal' then 'SM:' else 'EN:' end) || p.codigo as cod, p.productor as nom
      from padron p where (case when p.compania = 'Segurometal' then 'SM:' else 'EN:' end) || p.codigo in (select x ->> 'cod' from jsonb_array_elements(r) x)) q)
  );
end $$;
grant execute on function public.app_datos() to authenticated;

-- 4) Registrar el último ingreso (para que la oficina sepa quién la usa)
create or replace function public.app_ingreso() returns void
language sql security definer set search_path = public as $$
  update app_asegurados set ultimo = now() where id = auth.uid();
$$;
grant execute on function public.app_ingreso() to authenticated;

notify pgrst, 'reload schema';
