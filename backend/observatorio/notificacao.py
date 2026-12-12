"""Envio de push pelo serviço do Expo e leitura de quem segue cada cidade (DynamoDB)."""
import json
import urllib.request

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
LOTE_EXPO = 100  # o Expo aceita até 100 mensagens por requisição

NIVEL_TEXTO = {"alerta": "Alerta", "atencao": "Atenção"}


def mensagem(municipio):
    return {
        "title": f"{NIVEL_TEXTO.get(municipio['nivel'], 'Aviso')}: risco de desastre em {municipio['nome']}",
        "body": (f"Chuva prevista para as próximas 48 h acima do limite da cidade "
                 f"({municipio['chuva_total_mm']:.0f} mm). Acompanhe os canais da Defesa Civil."),
        "data": {"cod_ibge": municipio["cod_ibge"], "nivel": municipio["nivel"]},
    }


def montar_envios(alertas, tokens_por_cidade):
    envios = []
    for m in alertas:
        msg = mensagem(m)
        for token in tokens_por_cidade.get(str(m["cod_ibge"]), []):
            envios.append({"to": token, "sound": "default", **msg})
    return envios


def enviar_expo(envios, urlopen=urllib.request.urlopen):
    """Manda as mensagens em lotes; devolve as respostas do Expo para registro."""
    respostas = []
    for i in range(0, len(envios), LOTE_EXPO):
        corpo = json.dumps(envios[i:i + LOTE_EXPO]).encode()
        req = urllib.request.Request(EXPO_PUSH_URL, data=corpo, method="POST",
                                     headers={"Content-Type": "application/json", "Accept": "application/json"})
        with urlopen(req, timeout=30) as r:
            respostas.append(json.loads(r.read()))
    return respostas


def tokens_das_cidades(tabela, codigos):
    """Lê do DynamoDB os tokens de quem segue cada cidade (chave: cod_ibge, ordenação: token)."""
    from boto3.dynamodb.conditions import Key  # boto3 já vem na Lambda
    saida = {}
    for cod in codigos:
        itens, inicio = [], None
        while True:
            kw = {"KeyConditionExpression": Key("cod_ibge").eq(str(cod))}
            if inicio:
                kw["ExclusiveStartKey"] = inicio
            r = tabela.query(**kw)
            itens += [i["token"] for i in r.get("Items", [])]
            inicio = r.get("LastEvaluatedKey")
            if not inicio:
                break
        saida[str(cod)] = itens
    return saida
