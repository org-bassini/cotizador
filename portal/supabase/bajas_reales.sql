-- Bajas reales (por persona, todas las compañías). Correr en Supabase → SQL Editor.
-- clave de persona: nombre sin números adelante, sin acentos ni comas y con las palabras ordenadas
-- ("Carrasco, Nelson Abel" = "CARRASCO NELSON ABEL" = "Nelson Abel Carrasco")
create or replace function public.clave_persona(t text) returns text language sql immutable as $$
  select array_to_string(array(select w from unnest(regexp_split_to_array(trim(public.norm_txt(regexp_replace(coalesce(t, ''), '^\s*\d+\s*[-.:]?\s*', ''))), ' +')) w
                               where w <> '' order by w), ' ')
$$;

-- Bajas REALES: el asegurado no figura en la última cartera publicada de NINGUNA compañía.
-- Cada compañía se compara con su propia última cartera (hasta el mes elegido), así si una todavía no se subió no aparecen todos como baja.
-- Las unificaciones ya están aplicadas en registros (El Norte toma el nombre de Segurometal) y además se compara por clave_persona.
create or replace function public.bajas_cartera(p_periodo date)
returns table (asegurado text, ultimo_mes date, compania text, codigo_productor text, polizas text, ramas text, vence text)
language sql stable security invoker set search_path = public as $$
  with ultc as (select compania, max(periodo) m from registros where tipo = 'cartera' and periodo <= p_periodo group by compania),
  act as (select distinct public.clave_persona(g.datos->>'t') k from registros g join ultc u on u.compania = g.compania and u.m = g.periodo where g.tipo = 'cartera'
          union select distinct public.clave_persona(g.datos->>'t0') from registros g join ultc u on u.compania = g.compania and u.m = g.periodo where g.tipo = 'cartera' and g.datos ? 't0'),
  hist as (
    select g.datos->>'t' t, public.clave_persona(g.datos->>'t') k, g.periodo, g.compania, g.codigo_productor, g.datos->>'p' p, g.datos->>'r' r, g.datos->>'h' h
    from registros g join ultc u on u.compania = g.compania
    where g.tipo = 'cartera' and g.periodo < u.m and g.periodo >= (p_periodo - interval '12 months')::date),
  actw as (select k, regexp_split_to_array(k, ' ') w from act where k <> ''),
  /* sigue siendo cliente si en alguna compañía figura con el mismo nombre, o con un nombre más o menos ("Garcia Javier" / "Garcia Javier Alberto") */
  ult as (select h.k, max(h.periodo) m from hist h
          where not exists (select 1 from act a where a.k = h.k)
            and not exists (select 1 from actw a where cardinality(a.w) >= 2 and array_length(regexp_split_to_array(h.k, ' '), 1) >= 2
                              and (a.w @> regexp_split_to_array(h.k, ' ') or a.w <@ regexp_split_to_array(h.k, ' ')))
          group by h.k)
  select h.t, h.periodo, h.compania, h.codigo_productor, string_agg(distinct h.p, ', '), string_agg(distinct h.r, ', '), max(h.h)
  from hist h join ult u on u.k = h.k and u.m = h.periodo
  group by h.t, h.periodo, h.compania, h.codigo_productor
  order by h.periodo desc, h.t, h.compania, h.codigo_productor
$$;
grant execute on function public.bajas_cartera(date) to authenticated;
notify pgrst, 'reload schema';
