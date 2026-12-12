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
| `GEMINI_API_KEY` | `boletim` | Boletim do dia escrito pelo Gemini. Sem ela, o boletim é montado por regras |
| `GEMINI_MODEL` (opcional) | `boletim` | Modelo do Gemini (padrão `gemini-3.5-flash-lite`) |

A chave da pluvIAgro **nunca** vai no app nem no corpo da requisição.

```bash
supabase link --project-ref umihazszvcdfzyibpkyt
supabase secrets set PLUVIAGRO_API_KEY=pluvi_live_...
supabase functions deploy prever
supabase functions deploy clima
supabase secrets set GEMINI_API_KEY=...
supabase functions deploy boletim
```

## Boletim do dia (IA)

A function `boletim` pega a rodada ativa, junta as cidades em atenção/alerta de cada estado com o histórico
de desastres do Atlas (`boletim/historico.json`) e pede ao Gemini um resumo em JSON, usando só esses números.
Sem a chave, ou se o Gemini falhar, monta o mesmo boletim por regras. O resultado fica em cache até a próxima rodada.

`historico.json` (e `app/assets/data/historico-atlas.json`) saem de
`python backend/scripts/gerar_historico_atlas.py BD_Atlas_1991_2025_..._Consolidado.csv`.

## Risco no pin

A cada rodada, `prever` calcula o risco no ponto exato de cada usuário:
chuva dos 3 dias anteriores no ponto (Open-Meteo) + chuva prevista de 48 h no ponto (pluvIAgro, reserva no Open-Meteo),
comparada com os limites do município do pin. Pins a menos de ~1 km dividem a mesma consulta.
A resposta da function mostra quantos pins usaram cada fonte (`pins.fonte`) e as falhas da pluvIAgro.

## Brasil inteiro (rodada por lotes)

5.570 municípios em 6 lotes (`functions/prever/lotes.ts`): `S` (padrão), `MG`, `SE`, `NE1`, `NE2`, `NO_CO`.
Cada lote cabe no tempo da Edge Function e no limite por minuto do Open-Meteo; o lote junta o resultado
com os demais da rodada anterior.

1. SQL Editor: `seed/seed_brasil.sql` (municípios + limites; pode rodar de novo).
2. SQL Editor: `migrations/20261212050000_rodada_nacional.sql` (função `rodar_prever(lote)` + agendamento:
   Sul a cada 6 h, demais lotes 1x/dia às 09:05–09:25 UTC; ~9.100 chamadas/dia ao Open-Meteo).
3. `supabase functions deploy prever` e `supabase functions deploy boletim`.
4. Rodar na hora, um lote por vez (uns 3 min entre eles): `select public.rodar_prever('MG');`

Limites fora do Sul: `backend/calibrar_brasil.py` com o INMET horário de 2020–2025
(`backend/scripts/inmet_horario_para_diario.py`). O Sul mantém a calibração original.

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
