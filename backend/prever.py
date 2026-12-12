"""
Gera o risco.json: para cada município, chuva dos últimos 3 dias + prevista para 48 h,
comparada com o limite calibrado da cidade. Roda como Lambda (a cada 6 h) ou no terminal.

Terminal:
    python prever.py                          # previsão de agora
    python prever.py --simular 2024-04-29     # refaz um dia do passado com a chuva que caiu
"""
import argparse
import json
import logging
from datetime import date, timedelta

from observatorio import armazenamento, config, municipios, notificacao, openmeteo, pins, pluviagro, risco

log = logging.getLogger()
log.setLevel(logging.INFO)


def _chuvas(muns, simular=None):
    if simular:
        d = date.fromisoformat(simular)
        ini = d - timedelta(days=config.DIAS_OBSERVADOS)
        fim = d + timedelta(days=config.DIAS_PREVISTOS - 1)
        dados = openmeteo.historico(muns, ini.isoformat(), fim.isoformat())
        fonte = "open-meteo (histórico, simulação)"
    else:
        dados = openmeteo.previsao(muns)
        fonte = "open-meteo (previsão)"
    return {cod: v["mm"] for cod, v in dados.items()}, fonte


def notificar(anterior, atual):
    if not config.TABELA_SEGUIDORES:
        return {"enviados": 0, "motivo": "sem tabela de seguidores configurada"}
    import boto3
    novos = risco.novos_alertas(anterior, atual)
    if not novos:
        return {"enviados": 0, "novos_alertas": 0}
    tabela = boto3.resource("dynamodb").Table(config.TABELA_SEGUIDORES)
    tokens = notificacao.tokens_das_cidades(tabela, [m["cod_ibge"] for m in novos])
    envios = notificacao.montar_envios(novos, tokens)
    notificacao.enviar_expo(envios)
    return {"enviados": len(envios), "novos_alertas": len(novos)}


def _ler_usuarios(tabela):
    itens, inicio = [], None
    while True:
        kw = {"ExclusiveStartKey": inicio} if inicio else {}
        r = tabela.scan(**kw)
        itens += r.get("Items", [])
        inicio = r.get("LastEvaluatedKey")
        if not inicio:
            return itens


def avaliar_pins(usuarios, muns, limiares, chuva_pontos=None, prev_pluviagro=None, indice=None):
    """
    Avalia o risco no pin de cada usuário. Pins a ~1 km entre si dividem as consultas.
    chuva_pontos / prev_pluviagro: funções injetáveis (testes); por padrão Open-Meteo e pluvIAgro.
    Devolve [(usuario, avaliacao)].
    """
    if not usuarios:
        return []
    pontos = {}
    for u in usuarios:
        lat, lon = float(u["lat"]), float(u["lon"])
        pontos.setdefault(pins.chave_ponto(lat, lon), {"cod_ibge": pins.chave_ponto(lat, lon), "lat": lat, "lon": lon})
    chuva_pontos = chuva_pontos or (lambda pts: {k: v["mm"] for k, v in openmeteo.previsao(pts).items()})
    series = chuva_pontos(list(pontos.values()))  # 3 dias observados + 2 previstos, Open-Meteo

    usar_pluvi = prev_pluviagro is not None or pluviagro.disponivel()
    prev_pluviagro = prev_pluviagro or pluviagro.previsao_48h
    prev_ponto, chamadas = {}, 0
    for chave, pt in pontos.items():
        if not usar_pluvi or chamadas >= config.PLUVIAGRO_MAX_CHAMADAS:
            break
        chamadas += 1
        try:
            prev_ponto[chave] = prev_pluviagro(pt["lat"], pt["lon"])
        except pluviagro.PluviagroIndisponivel as e:
            log.warning("pluvIAgro indisponível (%s); restante dos pins com Open-Meteo", e)
            break

    saida = []
    for u in usuarios:
        lat, lon = float(u["lat"]), float(u["lon"])
        chave = pins.chave_ponto(lat, lon)
        serie = series.get(chave) or [None] * (config.DIAS_OBSERVADOS + config.DIAS_PREVISTOS)
        obs = serie[:config.DIAS_OBSERVADOS]
        if chave in prev_ponto:
            prev, fonte = prev_ponto[chave], "pluvIAgro MONAN 48h"
        else:
            resto = serie[config.DIAS_OBSERVADOS:]
            prev = None if any(v is None for v in resto) else sum(resto)
            fonte = "open-meteo (previsão)"
        mun, _ = pins.municipio_do_ponto(lat, lon, muns, indice)
        av = pins.avaliar_pin(mun, limiares.get(str(mun["cod_ibge"])), obs, prev, fonte)
        saida.append((u, av))
    return saida


def atualizar_usuarios(muns, limiares):
    """Grava o risco de cada pin no cadastro e manda push a quem acabou de entrar em alerta."""
    if not config.TABELA_USUARIOS:
        return {"usuarios": 0, "motivo": "sem tabela de usuários configurada"}
    import boto3
    from decimal import Decimal
    tabela = boto3.resource("dynamodb").Table(config.TABELA_USUARIOS)
    indice = pins.indexar_contornos(municipios.carregar_contornos())
    avaliados = avaliar_pins(_ler_usuarios(tabela), muns, limiares, indice=indice)
    agora = date.today().isoformat()
    envios = []
    for u, av in avaliados:
        antes = (u.get("risco") or {}).get("nivel")
        av["avaliado_em"] = agora
        tabela.update_item(Key={"usuario_id": u["usuario_id"]}, UpdateExpression="SET risco = :r",
                           ExpressionAttributeValues={":r": json.loads(json.dumps(av), parse_float=Decimal)})
        if av["nivel"] == risco.ALERTA and antes != risco.ALERTA and u.get("token"):
            envios.append({"to": u["token"], "sound": "default", **pins.mensagem_pin(u["nome"], av)})
    if envios:
        notificacao.enviar_expo(envios)
    fontes = {}
    for _, av in avaliados:
        fontes[av["fonte_previsao"]] = fontes.get(av["fonte_previsao"], 0) + 1
    return {"usuarios": len(avaliados), "push": len(envios), "fontes": fontes}


def executar(simular=None, notificar_usuarios=True):
    muns = municipios.carregar()
    limiares = armazenamento.carregar_limiares()
    chuvas, fonte = _chuvas(muns, simular)
    chave = f"simulacao/{simular}.json" if simular else config.RISCO_KEY
    anterior = None if simular else armazenamento.ler(chave)
    doc = risco.montar_risco(muns, limiares, chuvas, config.DIAS_OBSERVADOS, referencia=simular or date.today().isoformat(), fonte=fonte)
    destino = armazenamento.salvar(doc, chave)
    envio = notificar(anterior, doc) if (notificar_usuarios and not simular) else {"enviados": 0}
    pins_resumo = {"usuarios": 0}
    if notificar_usuarios and not simular:
        try:
            pins_resumo = atualizar_usuarios(muns, limiares)
        except Exception as e:  # o risco.json já foi salvo; uma falha nos pins não derruba a rodada
            log.exception("falha ao avaliar os pins")
            pins_resumo = {"erro": str(e)}
    resumo = {"destino": destino, "municipios": len(doc["municipios"]), "resumo": doc["resumo"], "push": envio,
              "pins": pins_resumo}
    log.info(json.dumps(resumo, ensure_ascii=False))
    return resumo


def handler(event, context):
    """Entrada da Lambda. O EventBridge chama sem parâmetros; para simular: {"simular": "2024-04-29"}."""
    return executar(simular=(event or {}).get("simular"))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("--simular", help="data AAAA-MM-DD para refazer com a chuva que de fato caiu")
    a = ap.parse_args()
    print(json.dumps(executar(simular=a.simular, notificar_usuarios=False), ensure_ascii=False, indent=1))
