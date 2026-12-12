# Arquitetura

**Decisão de produção:** o Supabase é a **fonte da verdade**. Cadastro, seguir cidade,
risco no pin, publicação do risco e o cron da rodada a cada 6 h rodam no projeto Supabase.
Nada disso depende de AWS em produção (o template SAM em `infra/` fica legado / referência).

## Fluxo

```
                    uma vez (no computador)
  INMET (CSV) ─┐
  Atlas (CSV) ─┼─► calibrar.py ──► data/limiares.json ─┐
  IBGE (API)  ─┘                                        │ sobe com a function / storage
                                                        ▼
  Cron (a cada 6 h) ──► Edge Function prever ──► Open-Meteo (chuva 3 dias + 48 h)
                                     │
                                     ├──► Storage (ou tabela) risco.json / snapshot ──► App lê
                                     │
                                     ├──► Postgres `usuarios`: risco no pin
                                     │         └──► pluvIAgro (MONAN 48 h) / Open-Meteo (reserva)
                                     │
                                     └──► cidades / pins que entraram em alerta
                                             │
                                Postgres (seguidores + tokens) ──► Expo Push ──► celular

  App "seguir cidade" ──► Supabase (tabela / RPC) ──► Postgres
  App "cadastro"      ──► Supabase (tabela `usuarios`) ──► Postgres (usuários e risco do pin)
```

Calibração e Atlas ficam **offline** (`calibrar.py`). Em runtime ninguém consulta o Atlas:
a function só usa limiares + APIs de chuva.

## Componentes (produção = Supabase)

| Componente | Serviço Supabase | Por quê |
|---|---|---|
| Agendamento | Cron / schedule da Edge Function (rate 6 h) | Dispara sozinho, sem VM |
| Previsão e risco | Edge Function (`prever`) | Mesma lógica da rodada; secrets no projeto |
| Snapshot de risco | Storage (`risco.json`) e/ou tabela `risco_municipios` | App lê o estado atual |
| Cadastro e risco do pin | Postgres `usuarios` (RLS) | Fonte da verdade do pin e do último risco |
| Seguir cidade | Postgres `seguidores` (ou equivalente) | Token de push × `cod_ibge` |
| Previsão no ponto | pluvIAgro (MONAN 48 h) | Grade fina no pin |
| Chave da pluvIAgro | Secrets da Edge Function | Fora do app; só a function de previsão lê |
| Push | Expo Push Service (chamado pela function) | Android e iOS no mesmo caminho |
| Cliente do app | `@supabase/supabase-js` | Cadastro, seguir e leitura do risco |

**Alternativa descartada:** servidor ligado 24 h. **AWS (Lambda/SAM):** fora do caminho de produção deste MVP.

## Modelo de dados (Postgres)

Orientação mínima (nomes podem variar nas migrations):

- **`usuarios`** — `id`, nome, telefone, lat/lon, município, token de push, `consentimento_em`, último `risco` do pin, endereço/e-mail se o app enviar.
- **`seguidores`** — quem segue qual `cod_ibge` + token (para push por cidade).
- **Risco municipal** — arquivo versionado no Storage **ou** linhas com `cod_ibge`, níveis, chuvas e `atualizado_em`.

LGPD: apagar conta remove o registro em `usuarios` (e vínculos em `seguidores`).

## Formato do `risco.json`

Exemplo da simulação de 29/04/2024 (`python prever.py --simular 2024-04-29` — útil em local;
em produção a Edge Function gera o equivalente):

```json
{
  "atualizado_em": "2026-12-11T19:13:19+00:00",
  "referencia": "2024-04-29",
  "fonte_previsao": "open-meteo (histórico, simulação)",
  "janela": {"dias_observados": 3, "horas_previstas": 48},
  "resumo": {"baixo": 935, "atencao": 191, "alerta": 65},
  "municipios": [
    {
      "cod_ibge": 4314902, "nome": "Porto Alegre", "uf": "RS", "lat": -30.08947, "lon": -51.16401,
      "chuva_obs_mm": 43.6, "chuva_prev_48h_mm": 128.4, "chuva_total_mm": 172.0,
      "limiar_atencao_mm": 76.0, "limiar_alerta_mm": 145.2, "nivel": "alerta"
    }
  ]
}
```

`nivel` é `baixo`, `atencao`, `alerta` ou `null` (sem dados suficientes).

## API / acesso do app

Em produção o app fala com o **Supabase**, não com API Gateway AWS:

| Operação | Como |
|---|---|
| Cadastro (criar / editar / apagar) | Tabela `usuarios` (client ou RPC) |
| Risco do pin | Campo/JSON em `usuarios`, atualizado pela function `prever` |
| Seguir / deixar de seguir | Tabela `seguidores` |
| Mapa / lista de risco | Storage `risco.json` ou view/tabela de municípios |

A lógica de negócio (limiares, classificação, pin, push) continua a mesma dos módulos em
`backend/observatorio/`; o que muda é **onde** a rodada e os dados vivem: Supabase.
