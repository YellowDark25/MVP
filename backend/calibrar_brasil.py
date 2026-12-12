"""
Estende a calibração para o Brasil inteiro sem mexer no Sul.

- Sul (PR, SC, RS): mantém os limites e a validação já gravados em data/limiares.json.
- Demais estados: limites pelas estações automáticas do INMET (dados horários agregados por
  scripts/inmet_horario_para_diario.py), com o mesmo indicador, percentis e pisos do calibrar.py.
- Validação contra o Atlas (2020–2025), separada por região.

    python calibrar_brasil.py --diario diario_2020_2025.pkl --atlas BD_Atlas_..._Consolidado.csv
"""
import argparse
import json
import pickle
from datetime import date

import numpy as np
import pandas as pd

from calibrar import JANELA, MIN_DIAS_VALIDOS, TIPOS_CHUVA, distancia_km, indicador
from observatorio import config, municipios

SUL = {"PR", "SC", "RS"}
REGIAO = {
    "AC": "N", "AP": "N", "AM": "N", "PA": "N", "RO": "N", "RR": "N", "TO": "N",
    "AL": "NE", "BA": "NE", "CE": "NE", "MA": "NE", "PB": "NE", "PE": "NE", "PI": "NE", "RN": "NE", "SE": "NE",
    "DF": "CO", "GO": "CO", "MT": "CO", "MS": "CO",
    "ES": "SE", "MG": "SE", "RJ": "SE", "SP": "SE",
    "PR": "S", "SC": "S", "RS": "S",
}


def backtest(ev, limiares, R):
    """Mesma conta do calibrar.py: detecção na véspera e no dia, e quantos dias de alerta tiveram desastre."""
    ev = ev.assign(estacao=ev["cod_ibge"].astype(str).map(lambda c: limiares.get(c, {}).get("estacao"))).dropna(subset=["estacao"])
    linhas = []
    for e in ev.itertuples():
        lim = limiares[str(e.cod_ibge)]
        serie = R.get(e.estacao)
        if serie is None:
            continue
        for rotulo, desloc in (("vespera", 1), ("mesmo_dia", 0)):
            v = serie.get(e.data - pd.Timedelta(days=desloc), np.nan)
            if pd.notna(v):
                linhas.append({"quando": rotulo, "atencao": v >= lim["atencao_mm"], "alerta": v >= lim["alerta_mm"]})
    bt = pd.DataFrame(linhas)
    resumo = {}
    for quando, g in bt.groupby("quando"):
        resumo[quando] = {"eventos": int(len(g)),
                          "detectados_atencao_pct": round(100 * g["atencao"].mean(), 1),
                          "detectados_alerta_pct": round(100 * g["alerta"].mean(), 1)}
    muns_por_est = pd.Series({c: v["estacao"] for c, v in limiares.items()})
    dias_evento = ev.groupby("estacao")["data"].apply(set)
    alertas = acertos = 0
    estacoes = set(muns_por_est.values)
    for cod_est in estacoes:
        serie = R.get(cod_est)
        if serie is None:
            continue
        lim_al = min(limiares[c]["alerta_mm"] for c in muns_por_est[muns_por_est == cod_est].index)
        dias = serie[(serie >= lim_al) & (serie.index >= "2020-01-01") & (serie.index <= "2025-12-31")].index
        evs = dias_evento.get(cod_est, set())
        alertas += len(dias)
        acertos += sum(1 for t in dias if t in evs or (t + pd.Timedelta(days=1)) in evs)
    resumo["dias_de_alerta_com_desastre_pct"] = round(100 * acertos / max(alertas, 1), 1)
    resumo["alertas_por_estacao_por_ano"] = round(alertas / max(len(estacoes), 1) / 6, 1)
    return resumo


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--diario", required=True)
    ap.add_argument("--atlas", required=True)
    args = ap.parse_args()

    atual = json.loads(config.LIMIARES_JSON.read_text("utf-8"))
    dados = pickle.load(open(args.diario, "rb"))
    meta, chuva = dados["meta"], dados["chuva"]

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

    muns = pd.DataFrame(municipios.carregar(ufs=config.TODAS_UFS))
    limiares = dict(atual["municipios"])  # Sul intacto
    novos = 0
    for m in muns.itertuples():
        if m.uf in SUL:
            continue
        d = distancia_km(m.lat, m.lon, est.lat.values, est.lon.values)
        j = int(np.argmin(d))
        cod_est = est.index[j]
        p_at, p_al = lim_est[cod_est]
        atencao = max(p_at, config.PISO_ATENCAO_MM)
        alerta = max(p_al, config.PISO_ALERTA_MM, atencao + 10)
        limiares[str(m.cod_ibge)] = {"atencao_mm": round(atencao, 1), "alerta_mm": round(alerta, 1),
                                     "estacao": cod_est, "dist_km": round(float(d[j]), 1)}
        novos += 1
    print(f"{novos} municípios fora do Sul calibrados")

    at = pd.read_csv(args.atlas, sep=";", encoding="latin-1", low_memory=False,
                     usecols=["Cod_IBGE_Mun", "Sigla_UF", "Data_Evento", "descricao_tipologia"])
    at["data"] = pd.to_datetime(at["Data_Evento"], dayfirst=True, errors="coerce")
    at = at[at["descricao_tipologia"].isin(TIPOS_CHUVA) & at["data"].between("2020-01-01", "2025-12-31")]
    at = at.rename(columns={"Cod_IBGE_Mun": "cod_ibge"})

    por_regiao = {"S": atual["backtest"]}
    for reg in ["N", "NE", "CO", "SE"]:
        ufs = [u for u, r in REGIAO.items() if r == reg]
        lim_reg = {c: v for c, v in limiares.items() if REGIAO.get(muns.set_index(muns.cod_ibge.astype(str)).uf.get(c, ""), "") == reg}
        ev = at[at["Sigla_UF"].isin(ufs)][["cod_ibge", "data"]]
        por_regiao[reg] = backtest(ev, lim_reg, R)
        print(reg, json.dumps(por_regiao[reg], ensure_ascii=False))

    dists = pd.Series({c: v["dist_km"] for c, v in limiares.items()})
    saida = dict(atual)
    saida.update({
        "gerado_em": date.today().isoformat(),
        "fonte_fora_do_sul": "INMET, estações automáticas (horário agregado em dias, 2020–2025)",
        "backtest_por_regiao": por_regiao,
        "distancia_estacao_km": {"mediana": round(float(dists.median()), 1), "p90": round(float(dists.quantile(0.9)), 1)},
        "municipios": limiares,
    })
    config.LIMIARES_JSON.write_text(json.dumps(saida, ensure_ascii=False, indent=1), "utf-8")
    print(f"{len(limiares)} municípios em {config.LIMIARES_JSON}")
    print("distância até a estação:", saida["distancia_estacao_km"])


if __name__ == "__main__":
    main()
