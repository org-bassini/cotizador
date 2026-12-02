-- Fecha en que se subió el padrón (para el control "Reportes del mes" en Subir reportes)
alter table public.padron add column if not exists actualizado timestamptz not null default now();
