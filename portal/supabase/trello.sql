-- Trello en vivo para Siniestros (función trello-sync).
-- 1) Link a la tarjeta
alter table public.siniestros add column if not exists trello_url text default '';

-- 2) Organizadores del usuario, según sus códigos y el padrón (en minúsculas para comparar con el campo "Organizador" de Trello)
create or replace function public.mis_organizadores() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct lower(trim(organizador))), '{}')
  from padron
  where (case when compania = 'Segurometal' then 'SM:' else 'EN:' end) || codigo = any(public.mis_codigos());
$$;

-- 3) Cada productor ve (solo lectura) las tarjetas del Trello de su organizador. La oficina sigue viendo y editando todo.
drop policy if exists siniestros_trello_ver on public.siniestros;
create policy siniestros_trello_ver on public.siniestros for select
  using (trello_id is not null and lower(trim(organizador)) = any((select public.mis_organizadores())::text[]));
