"""Cliente mínimo do Open-Meteo, só com a biblioteca padrão (cabe numa Lambda sem dependências)."""
import json
import time
import urllib.parse
import urllib.request
from urllib.error import HTTPError

from . import config


class CotaExcedida(RuntimeError):
    """O Open-Meteo respondeu 429: limite de chamadas atingido."""


def _get(url, params, tentativas=4):
    query = urllib.parse.urlencode(params, safe=",")
    espera = 2
    for i in range(tentativas):
        try:
            with urllib.request.urlopen(f"{url}?{query}", timeout=60) as resp:
                return json.loads(resp.read())
        except HTTPError as e:
            corpo = e.read().decode("utf-8", "ignore")
            if e.code == 429:
                if "Daily" in corpo or "Monthly" in corpo or i == tentativas - 1:
                    raise CotaExcedida(corpo) from e
            elif e.code < 500 or i == tentativas - 1:
                raise
        time.sleep(espera)
        espera *= 2
    raise RuntimeError("falha ao consultar o Open-Meteo")


def _lotes(seq, tamanho):
    for i in range(0, len(seq), tamanho):
        yield seq[i:i + tamanho]


def chuva_diaria(municipios, url, extra_params, lote=None):
    """
    Chuva diária (mm) para cada município, em lotes de vários pontos por requisição.
    Devolve {cod_ibge: {"datas": [...], "mm": [...]}}.
    """
    lote = lote or config.OPENMETEO_LOTE
    saida = {}
    for grupo in _lotes(list(municipios), lote):
        params = {
            "latitude": ",".join(f"{m['lat']:.4f}" for m in grupo),
            "longitude": ",".join(f"{m['lon']:.4f}" for m in grupo),
            "daily": "precipitation_sum",
            "timezone": config.FUSO,
            **extra_params,
        }
        dados = _get(url, params)
        if isinstance(dados, dict):  # um só ponto volta como objeto, vários como lista
            dados = [dados]
        for m, d in zip(grupo, dados):
            saida[str(m["cod_ibge"])] = {"datas": d["daily"]["time"], "mm": d["daily"]["precipitation_sum"]}
    return saida


def previsao(municipios, dias_observados=config.DIAS_OBSERVADOS, dias_previstos=config.DIAS_PREVISTOS):
    """Últimos dias observados + próximos dias previstos (a API de previsão devolve os dois)."""
    return chuva_diaria(municipios, config.OPENMETEO_FORECAST,
                        {"past_days": dias_observados, "forecast_days": dias_previstos})


def historico(municipios, inicio, fim):
    """Chuva diária observada (reanálise) entre duas datas ISO; usado para simular dias passados."""
    return chuva_diaria(municipios, config.OPENMETEO_ARCHIVE, {"start_date": inicio, "end_date": fim})
