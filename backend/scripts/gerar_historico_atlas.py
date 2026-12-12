"""
Resumo do histórico de desastres por chuva de cada município do Brasil, a partir do Atlas Digital
de Desastres no Brasil (Sedec/MIDR), para o app e para o boletim.

    python scripts/gerar_historico_atlas.py CAMINHO/BD_Atlas_1991_2025_..._Consolidado.csv

Grava:
  - app/assets/data/historico-atlas.json            (tela da cidade)
  - supabase/functions/boletim/historico.json       (boletim com IA)

Usa os mesmos tipos de desastre por chuva da calibração (calibrar.py).
"""
import json
import sys
from pathlib import Path

import pandas as pd

TIPOS_CHUVA = ["Chuvas Intensas", "Enxurradas", "Inundações", "Alagamentos", "Movimento de Massa"]
UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB",
       "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"]
RAIZ = Path(__file__).resolve().parents[2]
MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]


def main(caminho):
    at = pd.read_csv(
        caminho, sep=";", encoding="latin-1", low_memory=False,
        usecols=["Cod_IBGE_Mun", "Sigla_UF", "Data_Evento", "descricao_tipologia",
                 "DH_MORTOS", "DH_DESABRIGADOS", "DH_DESALOJADOS"],
    )
    at["data"] = pd.to_datetime(at["Data_Evento"], dayfirst=True, errors="coerce")
    at = at[at["Sigla_UF"].isin(UFS) & at["descricao_tipologia"].isin(TIPOS_CHUVA) & at["data"].notna()].copy()
    for c in ["DH_MORTOS", "DH_DESABRIGADOS", "DH_DESALOJADOS"]:
        at[c] = pd.to_numeric(at[c], errors="coerce").fillna(0).astype(int)
    at["cod"] = at["Cod_IBGE_Mun"].astype("Int64").astype(str)

    inicio, fim = int(at["data"].dt.year.min()), int(at["data"].dt.year.max())
    recente = fim - 9  # últimos 10 anos

    municipios = {}
    for cod, g in at.groupby("cod"):
        g = g.sort_values("data")
        ultimo = g.iloc[-1]
        meses = g["data"].dt.month.value_counts()
        municipios[cod] = {
            "total": int(len(g)),
            "ultimos_10_anos": int((g["data"].dt.year >= recente).sum()),
            "por_tipo": {k: int(v) for k, v in g["descricao_tipologia"].value_counts().items()},
            "ultimo": {"data": ultimo["data"].strftime("%Y-%m-%d"), "tipo": ultimo["descricao_tipologia"]},
            "meses_frequentes": [MESES[m - 1] for m in meses.index[:3]],
            "mortos": int(g["DH_MORTOS"].sum()),
            "desabrigados_desalojados": int(g["DH_DESABRIGADOS"].sum() + g["DH_DESALOJADOS"].sum()),
        }

    por_uf = {}
    for uf, g in at.groupby("Sigla_UF"):
        por_uf[uf] = {
            "total": int(len(g)),
            "ultimos_10_anos": int((g["data"].dt.year >= recente).sum()),
            "municipios_com_registro": int(g["cod"].nunique()),
            "mortos": int(g["DH_MORTOS"].sum()),
        }

    # Validação da calibração e a estação do INMET de cada município (para o painel "Por que confiar").
    lim = json.loads((RAIZ / "backend/data/limiares.json").read_text(encoding="utf-8"))
    for cod, info in lim["municipios"].items():
        municipios.setdefault(cod, {"total": 0, "ultimos_10_anos": 0, "por_tipo": {}, "ultimo": None,
                                    "meses_frequentes": [], "mortos": 0, "desabrigados_desalojados": 0})
        municipios[cod]["estacao"] = info.get("estacao")
        municipios[cod]["estacao_km"] = info.get("dist_km")

    saida = {
        "fonte": "Atlas Digital de Desastres no Brasil (Sedec/MIDR), " + Path(caminho).name,
        "validacao": {
            "fonte_chuva": lim["fonte"],
            "periodo_calibracao": lim["periodo_calibracao"],
            "percentis": lim["percentis"],
            **lim["backtest"],
        },
        # Validação por região (S = a do Sul acima; demais regiões em calibrar_brasil.py).
        "validacao_por_regiao": lim.get("backtest_por_regiao", {"S": lim["backtest"]}),
        # Chance histórica de desastre em até 2 dias, por nível e região (scripts/chance_historica.py).
        # Alerta usa a mesma taxa da validação (backtest_por_regiao) para não divergir do que o app mostra.
        "chance_historica": {
            reg: {**v, "alerta": lim.get("backtest_por_regiao", {}).get(reg, {}).get("dias_de_alerta_com_desastre_pct", v["alerta"])}
            for reg, v in lim.get("chance_historica", {}).items()
        },
        "periodo": f"{inicio}-{fim}",
        "tipos": TIPOS_CHUVA,
        "por_uf": por_uf,
        "municipios": municipios,
    }
    texto = json.dumps(saida, ensure_ascii=False, separators=(",", ":"))
    for destino in [RAIZ / "app/assets/data/historico-atlas.json", RAIZ / "supabase/functions/boletim/historico.json", RAIZ / "supabase/functions/aviso/historico.json"]:
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(texto, encoding="utf-8")
        print(f"gravado {destino.relative_to(RAIZ)} ({len(texto) / 1024:.0f} KB)")
    print(f"{sum(1 for m in municipios.values() if m['total'])} municípios com registro · {len(at)} desastres por chuva · {inicio}-{fim}")


if __name__ == "__main__":
    main(sys.argv[1])
