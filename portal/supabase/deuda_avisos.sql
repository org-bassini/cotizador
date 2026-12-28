-- Deuda · avisos enviados: qué pólizas se le avisaron a cada asegurado y cuándo.
-- Se guarda solo al tocar "Abrir WhatsApp" o "Copiar mensaje" en Deuda. Correr en Supabase → SQL Editor (se puede volver a correr).
create table if not exists public.deuda_avisos (
  id               uuid primary key default gen_random_uuid(),
  clave            text not null default '',            -- asegurado (o quien paga) al que se le mandó
  compania         text not null,
  poliza           text not null,
  monto            numeric not null default 0,          -- lo que debía esa póliza cuando se avisó
  tipo             text not null default 'venc' check (tipo in ('venc','av')),
  codigo_productor text not null default '',
  autor            text not null default '',
  enviado          timestamptz not null default now()
);
create index if not exists deuda_avisos_pol on public.deuda_avisos (compania, poliza, enviado desc);
alter table public.deuda_avisos enable row level security;
drop policy if exists deuda_avisos_ver on public.deuda_avisos;
drop policy if exists deuda_avisos_cargar on public.deuda_avisos;
drop policy if exists deuda_avisos_borrar on public.deuda_avisos;
create policy deuda_avisos_ver on public.deuda_avisos for select
  using ((select public.es_admin()) or codigo_productor = any((select public.mis_codigos())::text[]));
create policy deuda_avisos_cargar on public.deuda_avisos for insert
  with check ((select public.es_admin()) or codigo_productor = any((select public.mis_codigos())::text[]));
create policy deuda_avisos_borrar on public.deuda_avisos for delete
  using ((select public.es_admin()) or codigo_productor = any((select public.mis_codigos())::text[]));
grant select, insert, delete on public.deuda_avisos to authenticated;
notify pgrst, 'reload schema';
