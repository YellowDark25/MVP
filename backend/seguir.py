"""
API para o app seguir ou deixar de seguir uma cidade (API Gateway HTTP + Lambda + DynamoDB).

POST   /seguir  {"token": "ExponentPushToken[...]", "cod_ibge": 4314902}
DELETE /seguir  {"token": "...", "cod_ibge": 4314902}
"""
import json
import os
import re

TOKEN_RE = re.compile(r"^Expo(nent)?PushToken\[[A-Za-z0-9_\-]+\]$")
COD_RE = re.compile(r"^\d{7}$")


def _resposta(status, corpo):
    return {"statusCode": status, "headers": {"Content-Type": "application/json"},
            "body": json.dumps(corpo, ensure_ascii=False)}


def validar(corpo):
    token = str(corpo.get("token", ""))
    cod = str(corpo.get("cod_ibge", ""))
    if not TOKEN_RE.match(token):
        return None, "token de push inválido"
    if not COD_RE.match(cod):
        return None, "cod_ibge deve ter 7 dígitos"
    return {"cod_ibge": cod, "token": token}, None


def handler(event, context, tabela=None):
    metodo = event.get("requestContext", {}).get("http", {}).get("method", "POST")
    try:
        corpo = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return _resposta(400, {"erro": "JSON inválido"})
    item, erro = validar(corpo)
    if erro:
        return _resposta(400, {"erro": erro})
    if tabela is None:
        import boto3
        tabela = boto3.resource("dynamodb").Table(os.environ["TABELA_SEGUIDORES"])
    if metodo == "DELETE":
        tabela.delete_item(Key=item)
        return _resposta(200, {"ok": True, "seguindo": False})
    tabela.put_item(Item=item)
    return _resposta(200, {"ok": True, "seguindo": True})
