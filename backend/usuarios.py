"""
Cadastro de usuários (API Gateway HTTP + Lambda + DynamoDB).

POST   /usuarios       {"nome", "telefone", "lat", "lon", "consentimento": true, "token"?}  -> {"usuario_id", "municipio"}
GET    /usuarios/{id}  -> cadastro + último risco calculado no pin (ou null até a próxima rodada)
PUT    /usuarios/{id}  mesmos campos do POST, todos opcionais
DELETE /usuarios/{id}  apaga tudo (LGPD)

O usuario_id é um UUID aleatório que só o aparelho conhece; ele funciona como a senha do cadastro.
O telefone é só guardado: o envio por WhatsApp ou SMS ainda não existe no MVP.
"""
import json
import os
import re
import uuid
from datetime import datetime, timezone
from decimal import Decimal

from observatorio import config, municipios, pins

TOKEN_RE = re.compile(r"^Expo(nent)?PushToken\[[A-Za-z0-9_\-]+\]$")
ID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
_muns = None
_indice = None


def _municipios():
    global _muns, _indice
    if _muns is None:
        _muns = municipios.carregar(ufs=config.UFS)
        _indice = pins.indexar_contornos(municipios.carregar_contornos())
    return _muns


def _resposta(status, corpo):
    return {"statusCode": status, "headers": {"Content-Type": "application/json"},
            "body": json.dumps(corpo, ensure_ascii=False, default=_json_padrao)}


def _json_padrao(v):
    if isinstance(v, Decimal):
        return float(v)
    raise TypeError(type(v))


def _agora():
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def validar(corpo, parcial=False):
    """Devolve (campos limpos, erro). Com parcial=True, só valida o que veio."""
    campos = {}
    if "nome" in corpo or not parcial:
        nome = " ".join(str(corpo.get("nome", "")).split())
        if not 2 <= len(nome) <= 80:
            return None, "nome deve ter de 2 a 80 caracteres"
        campos["nome"] = nome
    if "telefone" in corpo or not parcial:
        tel = pins.normalizar_telefone(corpo.get("telefone"))
        if not tel:
            return None, "telefone deve ser um celular brasileiro com DDD, ex.: (51) 99999-8888"
        campos["telefone"] = tel
    if "lat" in corpo or "lon" in corpo or not parcial:
        try:
            lat, lon = float(corpo["lat"]), float(corpo["lon"])
        except (KeyError, TypeError, ValueError):
            return None, "lat e lon são obrigatórios e numéricos"
        mun, dist = pins.municipio_do_ponto(lat, lon, _municipios(), _indice)
        if mun is None or dist > pins.DISTANCIA_MAX_KM:
            return None, f"local fora da área coberta ({', '.join(config.UFS)})"
        campos.update(lat=round(lat, 5), lon=round(lon, 5), cod_ibge=str(mun["cod_ibge"]),
                      municipio={"cod_ibge": str(mun["cod_ibge"]), "nome": mun["nome"], "uf": mun["uf"]})
    if not parcial and corpo.get("consentimento") is not True:
        return None, "é preciso aceitar o uso dos dados para receber alertas"
    if corpo.get("token"):
        if not TOKEN_RE.match(str(corpo["token"])):
            return None, "token de push inválido"
        campos["token"] = str(corpo["token"])
    return campos, None


def _decimal(d):
    return json.loads(json.dumps(d), parse_float=Decimal)


def _publico(item):
    return {k: item.get(k) for k in ("usuario_id", "nome", "telefone", "lat", "lon", "municipio",
                                     "criado_em", "atualizado_em", "risco")}


def handler(event, context, tabela=None):
    http = event.get("requestContext", {}).get("http", {})
    metodo = http.get("method", "GET")
    uid = (event.get("pathParameters") or {}).get("id")
    if tabela is None:
        import boto3
        tabela = boto3.resource("dynamodb").Table(os.environ["TABELA_USUARIOS"])

    corpo = {}
    if metodo in ("POST", "PUT"):
        try:
            corpo = json.loads(event.get("body") or "{}")
        except json.JSONDecodeError:
            return _resposta(400, {"erro": "JSON inválido"})
        if not isinstance(corpo, dict):
            return _resposta(400, {"erro": "JSON inválido"})

    if metodo == "POST" and not uid:
        campos, erro = validar(corpo)
        if erro:
            return _resposta(400, {"erro": erro})
        agora = _agora()
        item = {"usuario_id": str(uuid.uuid4()), **campos, "consentimento_em": agora,
                "criado_em": agora, "atualizado_em": agora}
        tabela.put_item(Item=_decimal(item))
        return _resposta(201, {"usuario_id": item["usuario_id"], "municipio": item["municipio"]})

    if not uid or not ID_RE.match(uid):
        return _resposta(404, {"erro": "cadastro não encontrado"})
    atual = tabela.get_item(Key={"usuario_id": uid}).get("Item")
    if not atual:
        return _resposta(404, {"erro": "cadastro não encontrado"})

    if metodo == "GET":
        return _resposta(200, _publico(atual))
    if metodo == "DELETE":
        tabela.delete_item(Key={"usuario_id": uid})
        return _resposta(200, {"ok": True, "apagado": True})
    if metodo == "PUT":
        campos, erro = validar(corpo, parcial=True)
        if erro:
            return _resposta(400, {"erro": erro})
        novo = {**atual, **_decimal(campos), "atualizado_em": _agora()}
        if "lat" in campos:
            novo.pop("risco", None)  # o local mudou: o risco antigo não vale mais
        tabela.put_item(Item=novo)
        return _resposta(200, _publico(novo))
    return _resposta(405, {"erro": "método não permitido"})
