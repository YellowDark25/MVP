"""
Calibra o limite de chuva de cada município e mede como o alerta teria se saído no passado.

Indicador: chuva de 5 dias = 3 dias já observados + 48 h seguintes.
Limiar de atenção = percentil 95 desse indicador; de alerta = percentil 99 (com pisos em mm).

Fonte de calibração: estações automáticas do INMET (CSV diários do BDMEP).
Cada município usa a estação calibrada mais próxima.

Uso:
    python calibrar.py --inmet PASTA_CSV_INMET --atlas ATLAS.csv
"""
import argparse
import glob
import json
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd

from observatorio import config, municipios

TIPOS_CHUVA = ["Chuvas Intensas", "Enxurradas", "Inundações", "Alagamentos", "Movimento de Massa"]
JANELA = config.DIAS_OBSERVADOS + config.DIAS_PREVISTOS
MIN_DIAS_VALIDOS = 3 * 365  # estação precisa de pelo menos 3 anos de indicador válido


def ler_estacoes(pasta):
    cols = ["data", "chuva_mm", "pressao_mb", "orvalho_c", "tmax_c", "tmed_c", "tmin_c",
            "ur_med", "ur_min", "rajada_ms", "vento_ms"]
    meta, chuva = [], {}
    for f in sorted(glob.glob(str(Path(pasta) / "dados_*_D_*.csv"))):
        with open(f, encoding="latin-1") as fh:
            cab = [next(fh) for _ in range(10)]
        h = {l.split(":", 1)[0].strip(): l.split(":", 1)[1].strip() for l in cab if ":" in l}
        d = pd.read_csv(f, sep=";", skiprows=10, encoding="latin-1", decimal=",", na_values=["null"])
        d = d.loc[:, ~d.columns.str.startswith("Unnamed")]
        d.columns = cols
        d["data"] = pd.to_datetime(d["data"])
        r = d.set_index("data")["chuva_mm"].asfreq("D")
        r = r.where(r >= 0)  # faixa física: chuva negativa vira ausente
        codigo = h["Codigo Estacao"]
        chuva[codigo] = r
        meta.append({"estacao": codigo, "nome": h["Nome"], "lat": float(h["Latitude"]), "lon": float(h["Longitude"])})
    return pd.DataFrame(meta).set_index("estacao"), chuva


def indicador(r):
    """No dia t: soma de t-3 .. t+1 (3 dias observados + 48 h), com no máximo 1 dia faltando."""
    return r.rolling(JANELA, min_periods=JANELA - 1).sum().shift(-(config.DIAS_PREVISTOS - 1))


def distancia_km(lat1, lon1, lat2, lon2):
    p = np.pi / 180
    a = np.sin((lat2 - lat1) * p / 2) ** 2 + np.cos(lat1 * p) * np.cos(lat2 * p) * np.sin((lon2 - lon1) * p / 2) ** 2
    return 2 * 6371 * np.arcsin(np.sqrt(a))


def ler_desastres(atlas_csv, ufs, inicio="2020-01-01", fim="2025-12-31"):
    at = pd.read_csv(atlas_csv, sep=";", encoding="latin-1", low_memory=False,
                     usecols=["Cod_IBGE_Mun", "Sigla_UF", "Data_Evento", "descricao_tipologia"])
    at["data"] = pd.to_datetime(at["Data_Evento"], dayfirst=True, errors="coerce")
    at = at[at["Sigla_UF"].isin(ufs) & at["descricao_tipologia"].isin(TIPOS_CHUVA) & at["data"].between(inicio, fim)]
    return at.rename(columns={"Cod_IBGE_Mun": "cod_ibge", "descricao_tipologia": "tipo"})[["cod_ibge", "data", "tipo"]]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--inmet", required=True, help="pasta com os CSV diários do INMET")
    ap.add_argument("--atlas", required=True, help="CSV completo do Atlas Digital de Desastres")
    args = ap.parse_args()

    muns = pd.DataFrame(municipios.carregar())
    meta, chuva = ler_estacoes(args.inmet)

    # 1. limiares por estação
    R, lim_est = {}, {}
    for cod, r in chuva.items():
        ind = indicador(r)
        if ind.notna().sum() < MIN_DIAS_VALIDOS:
            continue
        R[cod] = ind
        lim_est[cod] = (float(np.nanpercentile(ind, config.PERCENTIL_ATENCAO)),
                        float(np.nanpercentile(ind, config.PERCENTIL_ALERTA)))
    est = meta.loc[list(lim_est)]
    print(f"{len(lim_est)} de {len(chuva)} estações com histórico suficiente")

    # 2. cada município herda a estação calibrada mais próxima
    limiares = {}
    for m in muns.itertuples():
        d = distancia_km(m.lat, m.lon, est.lat.values, est.lon.values)
        j = int(np.argmin(d))
        cod_est = est.index[j]
        p_at, p_al = lim_est[cod_est]
        atencao = max(p_at, config.PISO_ATENCAO_MM)
        alerta = max(p_al, config.PISO_ALERTA_MM, atencao + 10)
        limiares[str(m.cod_ibge)] = {"atencao_mm": round(atencao, 1), "alerta_mm": round(alerta, 1),
                                     "estacao": cod_est, "dist_km": round(float(d[j]), 1)}

    # 3. backtest com a chuva medida (equivale a uma previsão perfeita: é o teto do sistema)
    ev = ler_desastres(args.atlas, config.UFS)
    ev["estacao"] = ev["cod_ibge"].astype(str).map(lambda c: limiares.get(c, {}).get("estacao"))
    ev = ev.dropna(subset=["estacao"])
    linhas = []
    for e in ev.itertuples():
        lim = limiares[str(e.cod_ibge)]
        serie = R[e.estacao]
        for rotulo, desloc in (("vespera", 1), ("mesmo_dia", 0)):
            t = e.data - pd.Timedelta(days=desloc)
            v = serie.get(t, np.nan)
            if pd.notna(v):
                linhas.append({"quando": rotulo, "tipo": e.tipo, "atencao": v >= lim["atencao_mm"], "alerta": v >= lim["alerta_mm"]})
    bt = pd.DataFrame(linhas)
    resumo = {}
    for quando, g in bt.groupby("quando"):
        resumo[quando] = {"eventos": int(len(g)),
                          "detectados_atencao_pct": round(100 * g["atencao"].mean(), 1),
                          "detectados_alerta_pct": round(100 * g["alerta"].mean(), 1)}

    # precisão: dos dias de alerta de cada estação, quantos tiveram desastre de chuva nos 2 dias cobertos
    muns_por_est = pd.Series({c: v["estacao"] for c, v in limiares.items()})
    dias_evento = ev.assign(cod=ev["cod_ibge"].astype(str)).groupby("estacao")["data"].apply(set)
    alertas_total = acertos = 0
    for cod_est, serie in R.items():
        if cod_est not in set(muns_por_est.values):
            continue
        lim_al = min(limiares[c]["alerta_mm"] for c in muns_por_est[muns_por_est == cod_est].index)
        dias = serie[(serie >= lim_al) & (serie.index >= "2020-01-01") & (serie.index <= "2025-12-31")].index
        evs = dias_evento.get(cod_est, set())
        alertas_total += len(dias)
        acertos += sum(1 for t in dias if t in evs or (t + pd.Timedelta(days=1)) in evs)
    resumo["dias_de_alerta_com_desastre_pct"] = round(100 * acertos / max(alertas_total, 1), 1)
    resumo["alertas_por_estacao_por_ano"] = round(alertas_total / max(len(set(muns_por_est.values)), 1) / 6, 1)

    saida = {
        "gerado_em": date.today().isoformat(),
        "fonte": "INMET, estações automáticas (diário)",
        "periodo_calibracao": "2020-01-01 a 2026-12-11",
        "indicador": f"chuva de {JANELA} dias: {config.DIAS_OBSERVADOS} observados + 48 h",
        "percentis": {"atencao": config.PERCENTIL_ATENCAO, "alerta": config.PERCENTIL_ALERTA},
        "pisos_mm": {"atencao": config.PISO_ATENCAO_MM, "alerta": config.PISO_ALERTA_MM},
        "backtest": resumo,
        "municipios": limiares,
    }
    config.LIMIARES_JSON.write_text(json.dumps(saida, ensure_ascii=False, indent=1), "utf-8")
    print(f"{len(limiares)} municípios calibrados -> {config.LIMIARES_JSON}")
    print(json.dumps(resumo, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
