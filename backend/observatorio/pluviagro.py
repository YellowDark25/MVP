"""
Cliente da API pluvIAgro (previsão MONAN de 48 h num ponto, grade de 100 m).

A chave nunca fica no código:
  - na AWS: segredo no Secrets Manager, nome em PLUVIAGRO_SECRET_ID (texto puro ou JSON {"api_key": "..."})
  - no terminal: variável PLUVIAGRO_API_KEY
Sem chave, `disponivel()` devolve False e o backend usa a previsão do Open-Meteo.
"""
import json
import os
import urllib.parse
import urllib.request
from urllib.error import HTTPError, URLError

BASE_URL = os.environ.get("PLUVIAGRO_URL", "https://app.pluvi.online/api/v1")
_chave_cache = None


class PluviagroIndisponivel(RuntimeError):
    """Sem chave, limite de chamadas atingido, erro do servidor ou resposta sem o total de 48 h."""


def _chave():
    global _chave_cache
    if _chave_cache:
        return _chave_cache
    chave = os.environ.get("PLUVIAGRO_API_KEY")
    segredo = os.environ.get("PLUVIAGRO_SECRET_ID")
    if not chave and segredo:
        import boto3  # já vem na Lambda
        valor = boto3.client("secretsmanager").get_secret_value(SecretId=segredo)["SecretString"]
        try:
            chave = json.loads(valor).get("api_key")
        except (json.JSONDecodeError, AttributeError):
            chave = valor
    _chave_cache = (chave or "").strip() or None
    return _chave_cache


def disponivel():
    try:
        return _chave() is not None
    except Exception:  # segredo inexistente ou sem permissão: segue com o Open-Meteo
        return False


def _extrair_total(resposta):
    monan = (resposta.get("data") or {}).get("monan_48h") or {}
    total = monan.get("total_precipitation_48h")
    if isinstance(total, (int, float)):
        return round(float(total), 1)
    # reserva: soma dos blocos de 6 h
    blocos = monan.get("blocos_6h") or []
    chuvas = [b.get("rain_mm") for b in blocos if isinstance(b.get("rain_mm"), (int, float))]
    if blocos and len(chuvas) == len(blocos):
        return round(float(sum(chuvas)), 1)
    raise PluviagroIndisponivel("resposta sem total de chuva de 48 h")


def previsao_48h(lat, lon, urlopen=urllib.request.urlopen):
    """Chuva prevista (mm) para as próximas 48 h no ponto, sem o filtro de chuva fraca."""
    chave = _chave()
    if not chave:
        raise PluviagroIndisponivel("sem chave da pluvIAgro")
    query = urllib.parse.urlencode({"lat": f"{lat:.5f}", "lng": f"{lon:.5f}", "days": 1, "filter_virga": "false"})
    req = urllib.request.Request(f"{BASE_URL}/weather?{query}",
                                 headers={"X-API-Key": chave, "Accept": "application/json"})
    try:
        with urlopen(req, timeout=20) as r:
            return _extrair_total(json.loads(r.read()))
    except HTTPError as e:
        raise PluviagroIndisponivel(f"HTTP {e.code}") from e
    except (URLError, TimeoutError, json.JSONDecodeError) as e:
        raise PluviagroIndisponivel(str(e)) from e
