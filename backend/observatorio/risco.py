"""Regras de risco. Funções puras, sem rede nem disco, fáceis de testar."""
from datetime import datetime, timezone

BAIXO, ATENCAO, ALERTA = "baixo", "atencao", "alerta"
ORDEM = {BAIXO: 0, ATENCAO: 1, ALERTA: 2}


def soma_valida(valores, minimo_validos):
    """Soma ignorando None; devolve None se houver menos valores válidos que o mínimo."""
    validos = [v for v in valores if v is not None]
    if len(validos) < minimo_validos:
        return None
    return round(sum(validos), 1)


def classificar(chuva_total_mm, limiar_atencao, limiar_alerta):
    """Nível de risco a partir da chuva total (3 dias observados + 48 h previstas)."""
    if chuva_total_mm is None:
        return None
    if chuva_total_mm >= limiar_alerta:
        return ALERTA
    if chuva_total_mm >= limiar_atencao:
        return ATENCAO
    return BAIXO


def avaliar_municipio(municipio, limiar, chuva_diaria, dias_observados):
    """
    municipio: dict com cod_ibge, nome, uf, lat, lon
    limiar: dict com atencao_mm e alerta_mm (ou None se não calibrado)
    chuva_diaria: lista de mm por dia, os `dias_observados` primeiros já passaram
    """
    obs = chuva_diaria[:dias_observados]
    prev = chuva_diaria[dias_observados:]
    chuva_obs = soma_valida(obs, minimo_validos=max(1, len(obs) - 1))
    chuva_prev = soma_valida(prev, minimo_validos=len(prev))
    total = None if chuva_obs is None or chuva_prev is None else round(chuva_obs + chuva_prev, 1)
    nivel = classificar(total, limiar["atencao_mm"], limiar["alerta_mm"]) if limiar else None
    return {
        "cod_ibge": municipio["cod_ibge"],
        "nome": municipio["nome"],
        "uf": municipio["uf"],
        "lat": municipio["lat"],
        "lon": municipio["lon"],
        "chuva_obs_mm": chuva_obs,
        "chuva_prev_48h_mm": chuva_prev,
        "chuva_total_mm": total,
        "limiar_atencao_mm": limiar["atencao_mm"] if limiar else None,
        "limiar_alerta_mm": limiar["alerta_mm"] if limiar else None,
        "nivel": nivel,
    }


def montar_risco(municipios, limiares, chuvas, dias_observados, referencia=None, fonte="open-meteo"):
    """Junta todos os municípios num único documento, o risco.json que o app lê."""
    itens = []
    for m in municipios:
        cod = str(m["cod_ibge"])
        serie = chuvas.get(cod)
        if serie is None:
            continue
        itens.append(avaliar_municipio(m, limiares.get(cod), serie, dias_observados))
    contagem = {BAIXO: 0, ATENCAO: 0, ALERTA: 0}
    for it in itens:
        if it["nivel"] in contagem:
            contagem[it["nivel"]] += 1
    return {
        "atualizado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "referencia": referencia,
        "fonte_previsao": fonte,
        "janela": {"dias_observados": dias_observados, "horas_previstas": 48},
        "resumo": contagem,
        "municipios": itens,
    }


def novos_alertas(anterior, atual):
    """Municípios que subiram para alerta desde a rodada anterior (para não repetir push)."""
    antes = {}
    if anterior:
        antes = {str(m["cod_ibge"]): m.get("nivel") for m in anterior.get("municipios", [])}
    saida = []
    for m in atual.get("municipios", []):
        if m.get("nivel") == ALERTA and antes.get(str(m["cod_ibge"])) != ALERTA:
            saida.append(m)
    return saida
