-- Tareas de cada productor (sección "Tareas" del portal).
-- Cada uno ve y maneja las suyas (y las que asignó); la oficina (admin) ve todas y puede asignar a cualquiera.
create table if not exists public.tareas (
  id          uuid primary key default gen_random_uuid(),
  usuario     uuid not null default auth.uid() references public.perfiles(id) on delete cascade, -- a quién le toca
  creado_por  uuid not null default auth.uid(),
  titulo      text not null,
  nota        text not null default '',
  asegurado   text not null default '',
  poliza      text not null default '',
  vence       date,
  importante  boolean not null default false,
  hecha       boolean not null default false,
  hecha_en    timestamptz,
  creado      timestamptz not null default now(),
  actualizado timestamptz not null default now()
);
alter table public.tareas add column if not exists actualizado timestamptz not null default now();
alter table public.tareas add column if not exists adjuntos jsonb not null default '[]'::jsonb;  -- archivos: [{name, path}] en el bucket adjuntos
alter table public.tareas add column if not exists pasos jsonb not null default '[]'::jsonb;     -- punteo: [{t: texto, h: hecho}]
create index if not exists tareas_usuario_idx on public.tareas(usuario);
alter table public.tareas enable row level security;
drop policy if exists tareas_ver on public.tareas;
drop policy if exists tareas_cargar on public.tareas;
drop policy if exists tareas_editar on public.tareas;
drop policy if exists tareas_borrar on public.tareas;
create policy tareas_ver on public.tareas for select
  using (usuario = (select auth.uid()) or creado_por = (select auth.uid()) or (select public.es_admin()));
create policy tareas_cargar on public.tareas for insert
  with check (creado_por = (select auth.uid()) and (usuario = (select auth.uid()) or (select public.es_admin())));
create policy tareas_editar on public.tareas for update
  using (usuario = (select auth.uid()) or creado_por = (select auth.uid()) or (select public.es_admin()))
  with check (usuario = (select auth.uid()) or creado_por = (select auth.uid()) or (select public.es_admin()));
create policy tareas_borrar on public.tareas for delete
  using (usuario = (select auth.uid()) or creado_por = (select auth.uid()) or (select public.es_admin()));
