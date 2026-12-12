"""Lista de municípios com nome e centroide, a partir das APIs do IBGE."""
import csv
import json
import urllib.request
from pathlib import Path

from . import config

URL_NOMES = "https://servicodados.ibge.gov.br/api/v1/localidades/estados/{uf}/municipios"
URL_MALHA = ("https://servicodados.ibge.gov.br/api/v3/malhas/estados/{uf}"
             "?intrarregiao=municipio&formato=application/vnd.geo%2Bjson&qualidade=minima")


def _json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "observatorio-desastres"})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read())


def _centroide(anel):
    """Área e centroide de um polígono (fórmula do laço), sem depender do numpy."""
    area = cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(anel, anel[1:] + anel[:1]):
        cruz = x0 * y1 - x1 * y0
        area += cruz
        cx += (x0 + x1) * cruz
        cy += (y0 + y1) * cruz
    area /= 2
    return area, cx / (6 * area), cy / (6 * area)


def baixar(ufs=None):
    ufs = ufs or config.UFS
    linhas = []
    for uf in ufs:
        nomes = {int(m["id"]): m["nome"] for m in _json(URL_NOMES.format(uf=uf))}
        for ft in _json(URL_MALHA.format(uf=uf))["features"]:
            g = ft["geometry"]
            polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
            _, lon, lat = max((_centroide(p[0]) for p in polys), key=lambda t: abs(t[0]))
            cod = int(ft["properties"]["codarea"])
            linhas.append({"cod_ibge": cod, "nome": nomes.get(cod, ""), "uf": uf,
                           "lat": round(lat, 5), "lon": round(lon, 5)})
    return sorted(linhas, key=lambda r: (r["uf"], r["nome"]))


def salvar(linhas, caminho=config.MUNICIPIOS_CSV):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    with open(caminho, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["cod_ibge", "nome", "uf", "lat", "lon"])
        w.writeheader()
        w.writerows(linhas)


def carregar(caminho=config.MUNICIPIOS_CSV, ufs=None):
    ufs = set(ufs or config.UFS)
    with open(caminho, encoding="utf-8") as f:
        return [{"cod_ibge": int(r["cod_ibge"]), "nome": r["nome"], "uf": r["uf"],
                 "lat": float(r["lat"]), "lon": float(r["lon"])}
                for r in csv.DictReader(f) if r["uf"] in ufs]


def carregar_contornos(caminho=config.CONTORNOS_JSON):
    """Limites dos municípios ({cod_ibge: [poligonos]}), gerados por baixar_contornos()."""
    if not Path(caminho).exists():
        return {}
    with open(caminho, encoding="utf-8") as f:
        return json.load(f)


def baixar_contornos(ufs=None, caminho=config.CONTORNOS_JSON):
    """Baixa do IBGE os limites municipais (qualidade intermediária) e grava em forma compacta."""
    codigos_uf = {"PR": 41, "SC": 42, "RS": 43, "SP": 35, "MS": 50, "MT": 51, "GO": 52, "MG": 31, "RJ": 33, "ES": 32,
                  "BA": 29, "SE": 28, "AL": 27, "PE": 26, "PB": 25, "RN": 24, "CE": 23, "PI": 22, "MA": 21, "TO": 17,
                  "AP": 16, "PA": 15, "RR": 14, "AM": 13, "AC": 12, "RO": 11, "DF": 53}
    saida = {}
    for uf in ufs or config.UFS:
        dados = _json(f"https://servicodados.ibge.gov.br/api/v3/malhas/estados/{codigos_uf[uf]}"
                      "?formato=application/vnd.geo+json&qualidade=intermediaria&intrarregiao=municipio")
        for f in dados["features"]:
            g = f["geometry"]
            poligonos = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
            saida[f["properties"]["codarea"]] = [[[[round(x, 4), round(y, 4)] for x, y in anel] for anel in pol]
                                                 for pol in poligonos]
    with open(caminho, "w", encoding="utf-8") as f:
        json.dump(saida, f, separators=(",", ":"))
    return len(saida)


if __name__ == "__main__":
    linhas = baixar()
    salvar(linhas)
    print(f"{len(linhas)} municípios salvos em {config.MUNICIPIOS_CSV}")
    print(f"{baixar_contornos()} contornos salvos em {config.CONTORNOS_JSON}")
