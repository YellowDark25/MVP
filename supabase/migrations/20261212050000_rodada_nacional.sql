-- Rodada nacional por lotes (ver functions/prever/lotes.ts).
-- Pré-requisitos: pg_cron, pg_net e os segredos do Vault 'project_url' e 'cron_secret_prever'
-- (os mesmos do agendamento do Sul, no supabase/README.md).

-- 1. Dispara um lote da rodada: select public.rodar_prever('NE1');
create or replace function public.rodar_prever(lote text default 'S')
returns bigint
language sql
security definer
set search_path = public, extensions
as $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/prever',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret_prever')
    ),
    body := jsonb_build_object('lote', lote),
    timeout_milliseconds := 150000
  );
$$;
-- Lê o segredo do cron: o app (anon/authenticated) não pode chamar.
revoke all on function public.rodar_prever(text) from public, anon, authenticated;

-- 2. Agendamento (horários em UTC). Cota do Open-Meteo: ~10.000 chamadas/dia.
--    Sul (1.191 cidades) a cada 6 h = ~4.800/dia; demais lotes (4.379 cidades) 1x/dia. Total ~9.100/dia.
--    Lotes espaçados de 5 min: cada um leva 1–2 min e o seguinte junta o resultado do anterior.
do $$
begin
  perform cron.unschedule(jobname) from cron.job where jobname like 'prever-%';
end $$;

select cron.schedule('prever-S',     '0 */6 * * *', $$select public.rodar_prever('S')$$);
select cron.schedule('prever-MG',    '5 9 * * *',   $$select public.rodar_prever('MG')$$);
select cron.schedule('prever-SE',    '10 9 * * *',  $$select public.rodar_prever('SE')$$);
select cron.schedule('prever-NE1',   '15 9 * * *',  $$select public.rodar_prever('NE1')$$);
select cron.schedule('prever-NE2',   '20 9 * * *',  $$select public.rodar_prever('NE2')$$);
select cron.schedule('prever-NO_CO', '25 9 * * *',  $$select public.rodar_prever('NO_CO')$$);
