# Supabase — Observatório de Desastres

Fonte da verdade do MVP: projeto **`desastres`** (`umihazszvcdfzyibpkyt`).

## O que já está no projeto remoto

| Peça | Status |
|---|---|
| Tabelas `municipios`, `limiares`, `seguidores`, `risco_rodadas`, `risco_municipios` | Criadas |
| Colunas extras em `usuarios` (`token`, `risco`, `municipio`, …) | Criadas |
| View `risco_atual` | Criada |
| Seed 1.191 municípios + limiares | Carregado |
| Edge Functions `prever` e `clima` | Deployadas (republicar depois das mudanças de 11/12, ver abaixo) |

## Secrets das Edge Functions

| Secret | Quem usa | Para quê |
|---|---|---|
| `PLUVIAGRO_API_KEY` | `clima` e `prever` | Mapa ao vivo no app e previsão de 48 h no pin. Sem ela, `clima` responde erro e `prever` usa o Open-Meteo no pin |
| `CRON_SECRET` | `prever` | Só o cron (header `x-cron-secret`) consegue disparar a rodada |
| `PLUVIAGRO_MAX_CHAMADAS` (opcional) | `prever` | Teto de consultas à pluvIAgro por rodada (padrão 500) |

A chave da pluvIAgro **nunca** vai no app nem no corpo da requisição.

```bash
supabase link --project-ref umihazszvcdfzyibpkyt
supabase secrets set PLUVIAGRO_API_KEY=pluvi_live_...
supabase functions deploy prever
supabase functions deploy clima
```

## Risco no pin

A cada rodada, `prever` calcula o risco no ponto exato de cada usuário:
chuva dos 3 dias anteriores no ponto (Open-Meteo) + chuva prevista de 48 h no ponto (pluvIAgro, reserva no Open-Meteo),
comparada com os limites do município do pin. Pins a menos de ~1 km dividem a mesma consulta.
A resposta da function mostra quantos pins usaram cada fonte (`pins.fonte`) e as falhas da pluvIAgro.

## Rodar a previsão (manual)

```bash
curl -X POST "https://umihazszvcdfzyibpkyt.supabase.co/functions/v1/prever" \
  -H "Authorization: Bearer SEU_ANON_OU_SERVICE_ROLE" \
  -H "apikey: SEU_ANON_OU_SERVICE_ROLE"
```

Ou defina o secret `CRON_SECRET` na function e chame com header `x-cron-secret`.

## Cron a cada 6 horas

1. Dashboard → Edge Functions → `prever` → Secrets: `CRON_SECRET=...`
2. No SQL Editor (com `pg_cron` + `pg_net` já habilitados):

```sql
select vault.create_secret('https://umihazszvcdfzyibpkyt.supabase.co', 'project_url');
select vault.create_secret('SEU_CRON_SECRET', 'cron_secret_prever');

select cron.schedule(
  'prever-risco-6h',
  '0 */6 * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/prever',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret_prever')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  $$
);
```

## Seed local de novo

```bash
python backend/scripts/gerar_seed_supabase.py
# depois aplique os .sql em supabase/seed/ no SQL Editor ou via MCP
```

## App

O cliente lê `risco_atual`, grava `usuarios` / `seguidores` direto no Supabase (`app/src/services/*`).
