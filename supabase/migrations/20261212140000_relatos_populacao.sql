-- Relatos da população: "está alagando aqui", enxurrada, deslizamento, árvore caída, rua bloqueada.
-- Verdade de campo para recalibrar os limites de cada cidade e validar os alertas no mesmo dia.
--
-- Privacidade: o relato é anônimo. Guardamos só o ponto arredondado (3 casas, ~110 m), o horário e
-- um identificador aleatório do aparelho (para limitar abuso). O comentário livre não é público.
-- O app não acessa a tabela direto: grava por registrar_relato() e lê por relatos_recentes().

create table if not exists public.relatos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  cod_ibge integer,
  lat numeric(7, 3) not null check (lat between -34 and 6),
  lon numeric(7, 3) not null check (lon between -74.5 and -28),
  tipo text not null check (tipo in ('alagamento', 'enxurrada', 'deslizamento', 'arvore', 'rua_bloqueada')),
  nivel_agua text check (nivel_agua in ('meio_fio', 'canela', 'joelho', 'cintura', 'dentro_de_casa')),
  comentario text check (char_length(comentario) <= 280),
  dispositivo text not null check (char_length(dispositivo) between 8 and 64)
);

create index if not exists relatos_criado_em_idx on public.relatos (criado_em desc);
create index if not exists relatos_dispositivo_idx on public.relatos (dispositivo, criado_em desc);
create index if not exists relatos_cod_ibge_idx on public.relatos (cod_ibge, criado_em desc);

alter table public.relatos enable row level security;
-- Sem políticas: ninguém lê nem grava a tabela direto pela API pública.
revoke all on public.relatos from anon, authenticated;

-- Grava um relato. Limite: 5 por aparelho por hora.
create or replace function public.registrar_relato(
  p_lat double precision,
  p_lon double precision,
  p_tipo text,
  p_dispositivo text,
  p_nivel_agua text default null,
  p_comentario text default null,
  p_cod_ibge integer default null
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_recentes integer;
begin
  if p_dispositivo is null or char_length(p_dispositivo) < 8 then
    raise exception 'aparelho não identificado';
  end if;

  select count(*) into v_recentes
  from public.relatos
  where dispositivo = p_dispositivo and criado_em > now() - interval '1 hour';
  if v_recentes >= 5 then
    raise exception 'limite de 5 relatos por hora atingido';
  end if;

  insert into public.relatos (lat, lon, tipo, nivel_agua, comentario, dispositivo, cod_ibge)
  values (
    round(p_lat::numeric, 3),
    round(p_lon::numeric, 3),
    p_tipo,
    case when p_tipo in ('alagamento', 'enxurrada') then nullif(p_nivel_agua, '') end,
    nullif(left(btrim(coalesce(p_comentario, '')), 280), ''),
    p_dispositivo,
    p_cod_ibge
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Relatos das últimas horas (padrão 24 h, máximo 72 h), sem o aparelho nem o comentário.
create or replace function public.relatos_recentes(p_horas integer default 24)
returns table (
  id uuid,
  criado_em timestamptz,
  cod_ibge integer,
  lat double precision,
  lon double precision,
  tipo text,
  nivel_agua text
)
language sql
stable
security definer
set search_path = public
as $$
  select r.id, r.criado_em, r.cod_ibge, r.lat::float8, r.lon::float8, r.tipo, r.nivel_agua
  from public.relatos r
  where r.criado_em > now() - make_interval(hours => least(greatest(coalesce(p_horas, 24), 1), 72))
  order by r.criado_em desc
  limit 1000;
$$;

revoke all on function public.registrar_relato(double precision, double precision, text, text, text, text, integer) from public;
revoke all on function public.relatos_recentes(integer) from public;
grant execute on function public.registrar_relato(double precision, double precision, text, text, text, text, integer) to anon, authenticated;
grant execute on function public.relatos_recentes(integer) to anon, authenticated;
