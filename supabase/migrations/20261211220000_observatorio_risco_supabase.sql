-- Schema do Observatório no Supabase (fonte da verdade em produção).
-- Espelho da migration aplicada no projeto `desastres`.

create extension if not exists pg_net;
create extension if not exists pg_cron;

alter table public.usuarios
  add column if not exists token text,
  add column if not exists consentimento_em timestamptz,
  add column if not exists municipio jsonb,
  add column if not exists risco jsonb,
  add column if not exists atualizado_em timestamptz default now();

create table if not exists public.municipios (
  cod_ibge integer primary key,
  nome text not null,
  uf char(2) not null,
  lat double precision not null,
  lon double precision not null
);

create index if not exists municipios_nome_idx on public.municipios (nome);
create index if not exists municipios_uf_idx on public.municipios (uf);

create table if not exists public.limiares (
  cod_ibge integer primary key references public.municipios (cod_ibge) on delete cascade,
  atencao_mm double precision not null,
  alerta_mm double precision not null,
  estacao text,
  dist_km double precision
);

create table if not exists public.seguidores (
  cod_ibge integer not null references public.municipios (cod_ibge) on delete cascade,
  token text not null,
  criado_em timestamptz not null default now(),
  primary key (cod_ibge, token)
);

create index if not exists seguidores_token_idx on public.seguidores (token);

create table if not exists public.risco_rodadas (
  id bigint generated always as identity primary key,
  atualizado_em timestamptz not null default now(),
  referencia text,
  fonte_previsao text not null,
  janela jsonb not null default '{"dias_observados": 3, "horas_previstas": 48}'::jsonb,
  resumo jsonb not null default '{"baixo": 0, "atencao": 0, "alerta": 0}'::jsonb,
  documento jsonb not null,
  ativa boolean not null default true
);

create unique index if not exists risco_rodadas_uma_ativa
  on public.risco_rodadas (ativa) where ativa;

create table if not exists public.risco_municipios (
  rodada_id bigint not null references public.risco_rodadas (id) on delete cascade,
  cod_ibge integer not null references public.municipios (cod_ibge),
  nome text not null,
  uf char(2) not null,
  lat double precision not null,
  lon double precision not null,
  chuva_obs_mm double precision,
  chuva_prev_48h_mm double precision,
  chuva_total_mm double precision,
  limiar_atencao_mm double precision,
  limiar_alerta_mm double precision,
  nivel text check (nivel is null or nivel in ('baixo', 'atencao', 'alerta')),
  primary key (rodada_id, cod_ibge)
);

create index if not exists risco_municipios_nivel_idx on public.risco_municipios (nivel);

alter table public.municipios enable row level security;
alter table public.limiares enable row level security;
alter table public.seguidores enable row level security;
alter table public.risco_rodadas enable row level security;
alter table public.risco_municipios enable row level security;

drop policy if exists municipios_select_anon on public.municipios;
create policy municipios_select_anon on public.municipios for select to anon, authenticated using (true);

drop policy if exists limiares_select_anon on public.limiares;
create policy limiares_select_anon on public.limiares for select to anon, authenticated using (true);

drop policy if exists risco_rodadas_select_anon on public.risco_rodadas;
create policy risco_rodadas_select_anon on public.risco_rodadas for select to anon, authenticated using (true);

drop policy if exists risco_municipios_select_anon on public.risco_municipios;
create policy risco_municipios_select_anon on public.risco_municipios for select to anon, authenticated using (true);

drop policy if exists seguidores_select_anon on public.seguidores;
create policy seguidores_select_anon on public.seguidores for select to anon, authenticated using (true);
drop policy if exists seguidores_insert_anon on public.seguidores;
create policy seguidores_insert_anon on public.seguidores for insert to anon, authenticated with check (true);
drop policy if exists seguidores_delete_anon on public.seguidores;
create policy seguidores_delete_anon on public.seguidores for delete to anon, authenticated using (true);

grant select on public.municipios, public.limiares, public.risco_rodadas, public.risco_municipios to anon, authenticated;
grant select, insert, delete on public.seguidores to anon, authenticated;
grant select, insert, update, delete on public.usuarios to anon, authenticated;

create or replace view public.risco_atual
with (security_invoker = true) as
select documento, atualizado_em, referencia, fonte_previsao, janela, resumo
from public.risco_rodadas
where ativa
limit 1;

grant select on public.risco_atual to anon, authenticated;
