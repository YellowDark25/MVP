# Requisitos do MVP — Observatório de Desastres

**Objetivo:** prever, com até 48 horas de antecedência, quais cidades correm risco de desastre
causado por chuva e avisar quem mora nelas por um aplicativo de celular.

**Escopo do MVP:** Paraná, Santa Catarina e Rio Grande do Sul (1.191 municípios).
A ampliação para o Brasil é uma troca de configuração (`UFS=todas`) mais a calibração dos novos estados.

## Requisitos funcionais

| ID | Requisito | Parte | Situação |
|---|---|---|---|
| RF01 | Calcular, para cada município, o limite de chuva de atenção e de alerta a partir do histórico | Backend (`calibrar.py`) | Feito |
| RF02 | A cada 6 horas, buscar a chuva dos últimos 3 dias e a prevista para as próximas 48 h em cada município | Backend (`prever.py`) | Feito |
| RF03 | Classificar cada município em **baixo**, **atenção** ou **alerta** | Backend (`risco.py`) | Feito |
| RF04 | Publicar o resultado num único arquivo `risco.json`, com data da atualização | Edge Function `prever` + view `risco_atual` | Feito (rodada de exemplo no Supabase; live depende do Open-Meteo) |
| RF05 | Permitir ao app seguir e deixar de seguir uma cidade | Supabase (`seguidores`) | Feito |
| RF06 | Enviar notificação push quando uma cidade seguida **entrar** em alerta (sem repetir a cada rodada) | Backend (`notificacao.py`) | Feito (falta testar com celular) |
| RF07 | Simular um dia do passado com a chuva que de fato caiu, para demonstração e teste | Backend (`prever.py --simular`) | Feito |
| RF08 | Mostrar no app o mapa ou a lista de cidades coloridas pelo nível de risco | App | Feito (mapa com atenção e alerta) |
| RF09 | Buscar a cidade pelo nome e ver o detalhe: chuva prevista, limite e horário da atualização | App | Feito |
| RF10 | Botão "seguir esta cidade", que registra o token de push na API | App | Feito (push remoto só em development build) |
| RF11 | Toda notificação deve indicar os canais oficiais da Defesa Civil | Backend + App | Feito no push e na tela da cidade |
| RF12 | Cadastro do usuário com nome, celular, pin no mapa (ou localização do aparelho) e aceite do uso dos dados | App + Backend | Feito |
| RF13 | Calcular o risco no ponto exato do pin, com a previsão de 48 h da pluvIAgro (MONAN) e reserva no Open-Meteo | Edge Function `prever` | Feito, falta publicar a function e o secret `PLUVIAGRO_API_KEY` |
| RF14 | Avisar por push quem tem o pin em alerta; ver o risco do pin na aba "Meu local" | App + Backend | Feito |
| RF15 | Editar o cadastro e apagar todos os dados pelo app | App + Backend | Feito |
| RF16 | Avisar pelo celular cadastrado (WhatsApp ou SMS) | Backend | A fazer: no MVP o número só é guardado |

## Requisitos não funcionais

| ID | Requisito |
|---|---|
| RNF01 | **Serverless:** nenhum servidor ligado 24 h; o processamento roda em Edge Function no Supabase, agendado por cron a cada 6 h |
| RNF02 | **Custo:** poucos dólares por mês no plano Supabase adequado ao volume do MVP |
| RNF03 | **Atualização:** o `risco.json` (ou snapshot equivalente) é refeito a cada 6 horas; a rodada inteira termina em menos de 5 minutos |
| RNF04 | **Reprodutibilidade:** calibração e previsão rodam com um comando cada; limiares e versão dos dados ficam registrados no `limiares.json` |
| RNF05 | **Segurança:** Storage/tabelas com acesso controlado (RLS), nenhuma chave secreta no app; a chave da pluvIAgro fica nos secrets da Edge Function e só a function de previsão lê |
| RNF06 | **Privacidade (LGPD):** dados pessoais são nome, celular, local do pin e token de push; só entram com o aceite registrado (`consentimento_em`), servem só para o alerta, ficam no Postgres do Supabase e são apagados por inteiro pelo botão "Apagar meus dados" |
| RNF07 | **Qualidade dos dados:** chuva negativa vira ausente; uma janela com mais de 1 dia faltando não é classificada |
| RNF08 | **Testes:** regras de risco, API e envio de push cobertos por testes automáticos (`pytest`) |

## Regras de negócio

- **Indicador:** chuva dos 3 dias anteriores (já medida) + chuva prevista para as próximas 48 h.
- **Limiar de atenção:** percentil 95 desse indicador na série histórica do município, com piso de 30 mm.
- **Limiar de alerta:** percentil 99, com piso de 50 mm e pelo menos 10 mm acima do de atenção.
- **Notificação:** só quando a cidade passa para alerta; se continuar em alerta na rodada seguinte, não notifica de novo.
- **Pin:** o município do pin é o que o contém (limites do IBGE); fora de qualquer limite, vale a sede mais próxima até 60 km. Mais longe que isso, o cadastro é recusado (fora da área coberta).
- **Risco do pin:** chuva observada nos 3 dias anteriores no ponto (Open-Meteo) + chuva prevista de 48 h no ponto (pluvIAgro), comparada com os limites do município do pin. Pins a menos de ~1 km dividem a mesma consulta.
- **Celular:** só celular brasileiro com DDD (11 dígitos começando com 9 depois do DDD), gravado como +55…
- O app é **complementar** aos alertas oficiais e deve dizer isso.

## Resultado da calibração atual (Sul, estações do INMET)

Teste com a chuva que de fato caiu (equivale a uma previsão perfeita, ou seja, é o teto do sistema)
nos desastres de chuva registrados no Atlas de 2020 a 2025:

| Quando o aviso sairia | Desastres | Em atenção | Em alerta |
|---|---|---|---|
| Na véspera do desastre | 3.148 | 46,9% | 22,7% |
| No próprio dia | 3.131 | 61,9% | 36,0% |

- Em 35% dos dias de alerta houve um desastre de chuva registrado nos 2 dias seguintes.
- Cada estação dá cerca de 3 alertas por ano.

## Fora do escopo do MVP

- Estiagem, vendaval e granizo (entram depois, com seus próprios indicadores).
- Modelos de aprendizado de máquina (a regra simples de limiar é a linha de base).
- Previsão com a chuva prevista de verdade no backtest (o arquivo de previsões passadas do Open-Meteo, desde 2021, é o próximo passo).

## Limitações conhecidas

- **Cota do Open-Meteo:** o plano gratuito permite 10.000 chamadas por dia; pedidos de mais de 2 semanas por local contam como várias chamadas.
  Por isso a calibração usa as estações do INMET, e não o histórico do Open-Meteo.
- **Limite de estação, previsão em grade:** o limiar vem de uma estação, e a previsão é de um ponto de grade no centro do município.
  A previsão em grade tende a suavizar os picos, o que pode atrasar alertas. Calibrar com o histórico do próprio Open-Meteo resolve isso.
- **Cobertura:** só 85 das 135 estações têm 3 anos ou mais de dados; municípios longe de uma estação herdam o limite de uma estação distante.
- **Registro ≠ evento:** o Atlas depende de o município declarar o desastre.
- **pluvIAgro:** a cobertura do Sul e o limite de chamadas ainda não foram confirmados; há um teto de consultas por rodada (`PLUVIAGRO_MAX_CHAMADAS`, padrão 500) e, acima dele ou com erro, o pin usa o Open-Meteo. Os limites foram calibrados com estações do INMET, não com o MONAN.
- **Cadastro sem login:** o `usuario_id` (UUID aleatório guardado no aparelho) funciona como senha. Quem trocar de celular perde o acesso ao cadastro antigo; o número não é verificado por código no MVP.
