"""
Chance histórica de desastre por nível e região: dos dias em que a chuva de 5 dias passou do limite
de atenção (ou de alerta) de uma estação, quantos tiveram desastre por chuva registrado no Atlas,
num município ligado àquela estação, no mesmo dia ou no seguinte (2020–2025).
Grava em data/limiares.json -> chance_historica[regiao] = {"atencao": %, "alerta": %, "dias_*": n}.

    python scripts/chance_historica.py diario_2020_2025.pkl ATLAS.csv
"""
import json
import pickle
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from calibrar import TIPOS_CHUVA, indicador  # noqa: E402
from calibrar_brasil import REGIAO  # noqa: E402
from observatorio import config, municipios  # noqa: E402


def main(diario, atlas):
    lim = json.loads(config.LIMIARES_JSON.read_text("utf-8"))
    dados = pickle.load(open(diario, "rb"))
    R = {cod: indicador(s) for cod, s in dados["chuva"].items()}
    muns = {str(m["cod_ibge"]): m["uf"] for m in municipios.carregar(ufs=config.TODAS_UFS)}

    at = pd.read_csv(atlas, sep=";", encoding="latin-1", low_memory=False,
                     usecols=["Cod_IBGE_Mun", "Data_Evento", "descricao_tipologia"])
    at["data"] = pd.to_datetime(at["Data_Evento"], dayfirst=True, errors="coerce")
    at = at[at["descricao_tipologia"].isin(TIPOS_CHUVA) & at["data"].between("2020-01-01", "2025-12-31")]
    at["cod"] = at["Cod_IBGE_Mun"].astype(str)
    eventos_por_cod = at.groupby("cod")["data"].apply(set).to_dict()

    # Estação -> municípios que usam o limite dela (por região).
    por_est = {}
    for cod, v in lim["municipios"].items():
        if v.get("estacao") in R and cod in muns:
            por_est.setdefault((REGIAO[muns[cod]], v["estacao"]), []).append(cod)

    saida = {}
    for (reg, est), cods in por_est.items():
        serie = R[est]
        serie = serie[(serie.index >= "2020-01-01") & (serie.index <= "2025-12-31")]
        eventos = set().union(*(eventos_por_cod.get(c, set()) for c in cods))
        for nivel in ("atencao", "alerta"):
            limiar = min(lim["municipios"][c][f"{nivel}_mm"] for c in cods)
            dias = serie[serie >= limiar].index
            acertos = sum(1 for t in dias if t in eventos or (t + pd.Timedelta(days=1)) in eventos)
            r = saida.setdefault(reg, {"dias_atencao": 0, "acertos_atencao": 0, "dias_alerta": 0, "acertos_alerta": 0})
            r[f"dias_{nivel}"] += len(dias)
            r[f"acertos_{nivel}"] += acertos
    chance = {}
    for reg, r in saida.items():
        chance[reg] = {
            "atencao": round(100 * r["acertos_atencao"] / max(r["dias_atencao"], 1), 1),
            "alerta": round(100 * r["acertos_alerta"] / max(r["dias_alerta"], 1), 1),
            "dias_atencao": r["dias_atencao"],
            "dias_alerta": r["dias_alerta"],
        }
    lim["chance_historica"] = chance
    config.LIMIARES_JSON.write_text(json.dumps(lim, ensure_ascii=False, indent=1), "utf-8")
    print(json.dumps(chance, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
