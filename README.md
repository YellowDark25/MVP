# Observatório de Desastres — MVP

App de celular que avisa, com até 48 horas de antecedência, quando a chuva prevista
passa do limite de risco da sua cidade. Hackathon de Computação em Nuvem.

- Requisitos: [docs/requisitos.md](docs/requisitos.md)
- Arquitetura: [docs/arquitetura.md](docs/arquitetura.md)

## Estrutura

```
MVP/
├── backend/                  # Python: calibração, previsão, API e push
│   ├── observatorio/         # módulos (só biblioteca padrão, rodam na Lambda)
│   │   ├── config.py         #   parâmetros e variáveis de ambiente
│   │   ├── municipios.py     #   lista de municípios e centroides (IBGE)
│   │   ├── openmeteo.py      #   previsão e histórico de chuva, em lotes
│   │   ├── pluviagro.py      #   previsão MONAN de 48 h no ponto (chave no Secrets Manager)
│   │   ├── pins.py           #   município do pin, telefone, risco no ponto
│   │   ├── risco.py          #   regras: baixo, atenção, alerta
│   │   ├── notificacao.py    #   push pelo Expo e leitura do DynamoDB
│   │   └── armazenamento.py  #   risco.json em disco ou no S3
│   ├── data/
│   │   ├── municipios.csv    #   1.191 municípios do Sul
│   │   ├── contornos.json    #   limites dos municípios (IBGE), para achar o município do pin
│   │   └── limiares.json     #   limites calibrados + resultado do backtest
│   ├── calibrar.py           # roda uma vez: histórico -> limiares.json
│   ├── prever.py             # Lambda a cada 6 h: previsão -> risco.json -> risco dos pins -> push
│   ├── seguir.py             # Lambda da API: seguir / deixar de seguir cidade
│   ├── usuarios.py           # Lambda da API: cadastro (criar, ler, editar, apagar)
│   ├── tests/                # pytest
│   ├── requirements.txt
│   └── requirements-dev.txt
├── infra/
│   └── template.yaml         # AWS SAM: Lambdas, EventBridge, S3, CloudFront, API, DynamoDB
├── app/                      # React Native (Expo): ver app/README.md
└── docs/
    ├── requisitos.md
    └── arquitetura.md
```

## Rodar o backend no computador

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # Windows  (Linux/Mac: source .venv/bin/activate)
pip install -r requirements-dev.txt

pytest                                       # testes
python prever.py --simular 2024-04-29        # refaz 29/04/2024 com a chuva que caiu
python prever.py                             # previsão de agora -> saida/risco.json
```

Recalibrar os limites (só quando mudar os dados ou o método):

```bash
python -m observatorio.municipios                                   # atualiza data/municipios.csv e data/contornos.json
python calibrar.py --inmet PASTA_DOS_CSV_INMET --atlas BD_Atlas_1991_2025_v1.1_2026.08.06_Consolidado.csv
```

Os CSV do INMET vêm do BDMEP (dados diários das estações automáticas). A base do Atlas está na página
de Downloads do Atlas Digital de Desastres (MIDR).

## Subir na AWS

Pré-requisitos: conta AWS, AWS CLI configurada e AWS SAM CLI.

```bash
cd infra
sam build
sam deploy --guided        # região sugerida: sa-east-1 (São Paulo)
```

A saída mostra `RiscoUrl` (o endereço do `risco.json` que o app lê) e `ApiUrl` (endereço base das rotas `/seguir` e `/usuarios`).

Para usar a previsão da pluvIAgro no pin dos usuários:

- **No computador:** copie `.env.example` para `.env` (na raiz) e cole a chave em `PLUVIAGRO_API_KEY=`. O backend lê o arquivo sozinho; `python testar_pluviagro.py` (na pasta `backend`) confere se a chave funciona.
- **No Supabase (produção):** `supabase secrets set PLUVIAGRO_API_KEY=...` (ver [supabase/README.md](supabase/README.md)). Nunca coloque a chave no app.
- **Na AWS (legado):** guarde a chave no Secrets Manager (sem ela, tudo funciona com o Open-Meteo):

```bash
aws secretsmanager create-secret --name observatorio/pluviagro --secret-string '{"api_key":"pluvi_live_..."}'
```
Para gerar o primeiro `risco.json` sem esperar 6 horas, invoque a função `PreverFuncao` pelo console.

## Situação

**Produção = Supabase** (projeto `desastres`). Detalhes em [supabase/README.md](supabase/README.md).

| Parte | Situação |
|---|---|
| Calibração dos limites (Sul) | Feita (`limiares.json` + tabela `limiares`) |
| Previsão / risco | Edge Function `prever` + view `risco_atual` |
| Seguir cidade | Tabela `seguidores` no Supabase |
| Cadastro e risco no pin | Tabela `usuarios`; `prever` calcula no ponto com a pluvIAgro (reserva Open-Meteo). Falta republicar a function e cadastrar o secret |
| Push | Expo via function; falta testar no celular |
| Cron 6 h | SQL pronto no README do Supabase; falta secret + `cron.schedule` |
| App | Lê/grava no Supabase; fallback de exemplo se ainda não houver rodada |
| Infra AWS (SAM) | Legado / fora do caminho de produção |

## Atenção: cota do Open-Meteo

O plano gratuito do Open-Meteo permite 10.000 chamadas por dia, e pedidos de mais de 2 semanas
por local contam como várias chamadas. Rodar `prever.py` muitas vezes seguidas, ou de uma rede
compartilhada, pode dar o erro `CotaExcedida`. Na AWS, uma rodada a cada 6 h fica bem abaixo do limite.
