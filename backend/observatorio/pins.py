"""Regras do pin de cada usuário. Funções puras, sem rede nem disco."""
import math
import re

from . import risco

DISTANCIA_MAX_KM = 60.0  # pin mais longe que isso de qualquer sede coberta: fora da área
TELEFONE_RE = re.compile(r"^[1-9][1-9]9\d{8}$")  # DDD + celular de 9 dígitos começando com 9


def distancia_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def municipio_mais_proximo(lat, lon, municipios):
    """Sede municipal (centroide) mais próxima do pin, e a distância até ela em km."""
    melhor, dist = None, float("inf")
    for m in municipios:
        d = distancia_km(lat, lon, m["lat"], m["lon"])
        if d < dist:
            melhor, dist = m, d
    return melhor, dist


def _dentro_do_anel(x, y, anel):
    dentro = False
    j = len(anel) - 1
    for i in range(len(anel)):
        xi, yi = anel[i]
        xj, yj = anel[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            dentro = not dentro
        j = i
    return dentro


def _dentro_do_poligono(x, y, poligono):
    """Polígono = [anel externo, buracos...], cada anel uma lista de [lon, lat]."""
    return _dentro_do_anel(x, y, poligono[0]) and not any(_dentro_do_anel(x, y, b) for b in poligono[1:])


def indexar_contornos(contornos):
    """{cod: [poligonos]} -> lista com a caixa envolvente de cada município, para filtrar rápido."""
    indice = []
    for cod, poligonos in contornos.items():
        xs = [p[0] for pol in poligonos for p in pol[0]]
        ys = [p[1] for pol in poligonos for p in pol[0]]
        indice.append((str(cod), min(xs), min(ys), max(xs), max(ys), poligonos))
    return indice


def municipio_do_ponto(lat, lon, municipios, indice=None):
    """
    Município que contém o pin (pelos limites do IBGE). Se o pin cair fora de todos
    (mar, lagoa, borda imprecisa), usa a sede mais próxima. Devolve (municipio, distancia_km),
    com distância 0 quando o pin está dentro do município.
    """
    if indice:
        por_cod = {str(m["cod_ibge"]): m for m in municipios}
        for cod, x0, y0, x1, y1, poligonos in indice:
            if x0 <= lon <= x1 and y0 <= lat <= y1 and cod in por_cod:
                if any(_dentro_do_poligono(lon, lat, pol) for pol in poligonos):
                    return por_cod[cod], 0.0
    return municipio_mais_proximo(lat, lon, municipios)


def normalizar_telefone(texto):
    """Aceita '(51) 99999-8888', '+55 51 99999 8888' etc. Devolve '+5551999998888' ou None."""
    digitos = re.sub(r"\D", "", str(texto or ""))
    if digitos.startswith("55") and len(digitos) == 13:
        digitos = digitos[2:]
    if not TELEFONE_RE.match(digitos):
        return None
    return "+55" + digitos


def chave_ponto(lat, lon):
    """Pins a menos de ~1 km entre si dividem a mesma consulta de previsão."""
    return f"{lat:.2f},{lon:.2f}"


def avaliar_pin(municipio, limiar, chuva_obs_dias, chuva_prev_48h, fonte):
    """
    chuva_obs_dias: mm dos 3 dias anteriores no ponto
    chuva_prev_48h: mm previstos para as próximas 48 h no ponto
    limiar: o do município mais próximo (calibrado com a estação que o representa)
    """
    obs = risco.soma_valida(chuva_obs_dias, minimo_validos=max(1, len(chuva_obs_dias) - 1))
    prev = None if chuva_prev_48h is None else round(float(chuva_prev_48h), 1)
    total = None if obs is None or prev is None else round(obs + prev, 1)
    nivel = risco.classificar(total, limiar["atencao_mm"], limiar["alerta_mm"]) if limiar else None
    return {
        "nivel": nivel,
        "chuva_obs_mm": obs,
        "chuva_prev_48h_mm": prev,
        "chuva_total_mm": total,
        "limiar_atencao_mm": limiar["atencao_mm"] if limiar else None,
        "limiar_alerta_mm": limiar["alerta_mm"] if limiar else None,
        "fonte_previsao": fonte,
        "municipio": {"cod_ibge": str(municipio["cod_ibge"]), "nome": municipio["nome"], "uf": municipio["uf"]},
    }


def mensagem_pin(nome, avaliacao):
    return {
        "title": f"Alerta de chuva no seu local ({avaliacao['municipio']['nome']})",
        "body": (f"{nome.split()[0]}, a chuva prevista para as próximas 48 h no local que você marcou passa do limite "
                 f"({avaliacao['chuva_total_mm']:.0f} mm em 5 dias). Acompanhe a Defesa Civil (199)."),
        "data": {"tipo": "pin", "nivel": avaliacao["nivel"]},
    }
