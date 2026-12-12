"""
Converte os arquivos anuais de dados horários do INMET (portal.inmet.gov.br/dadoshistoricos, ANO.zip)
em chuva diária por estação automática, no horário de Brasília (UTC-3).

    python scripts/inmet_horario_para_diario.py PASTA_DOS_ZIPS SAIDA.pkl [2020 2021 ...]

Regras (as mesmas do projeto):
  - valor negativo (ex.: -9999) vira ausente;
  - um dia só é somado se tiver pelo menos 20 das 24 horas com medição; senão fica ausente.
Saída: pickle com {"meta": DataFrame(estacao, nome, uf, lat, lon), "chuva": {estacao: Series diária}}.
"""
import io
import pickle
import sys
import zipfile
from pathlib import Path

import numpy as np
import pandas as pd

MIN_HORAS = 20


def _num(texto):
    return float(str(texto).strip().replace(",", "."))


def ler_estacao(conteudo: bytes):
    linhas = conteudo.decode("latin-1").splitlines()
    cab = {}
    for l in linhas[:8]:
        if ":" in l:
            k, v = l.split(":", 1)
            cab[k.strip().upper()] = v.strip(" ;")
    d = pd.read_csv(io.StringIO("\n".join(linhas[8:])), sep=";", usecols=[0, 1, 2], header=0,
                    names=["data", "hora", "chuva"], dtype=str)
    data = d["data"].str.replace("/", "-", regex=False)
    hora = d["hora"].str.extract(r"(\d{2})")[0]
    quando = pd.to_datetime(data + " " + hora + ":00", format="%Y-%m-%d %H:%M", errors="coerce")
    chuva = pd.to_numeric(d["chuva"].str.replace(",", ".", regex=False), errors="coerce")
    chuva = chuva.where(chuva >= 0)
    s = pd.Series(chuva.values, index=quando - pd.Timedelta(hours=3)).dropna()
    s = s[s.index.notna()]
    dia = s.groupby(s.index.normalize())
    diaria = dia.sum().where(dia.count() >= MIN_HORAS)
    meta = {
        "estacao": cab.get("CODIGO (WMO)"),
        "nome": cab.get("ESTACAO"),
        "uf": cab.get("UF"),
        "lat": _num(cab.get("LATITUDE", "nan")),
        "lon": _num(cab.get("LONGITUDE", "nan")),
    }
    return meta, diaria


def main(pasta, saida, anos):
    meta, partes = {}, {}
    for ano in anos:
        z = zipfile.ZipFile(Path(pasta) / f"{ano}.zip")
        nomes = [n for n in z.namelist() if n.lower().endswith(".csv")]
        ok = 0
        for n in nomes:
            try:
                m, s = ler_estacao(z.read(n))
            except Exception as e:  # arquivo quebrado: pula a estação naquele ano
                print(f"  {ano} {n}: {e}", file=sys.stderr)
                continue
            if not m["estacao"] or np.isnan(m["lat"]):
                continue
            meta[m["estacao"]] = m
            partes.setdefault(m["estacao"], []).append(s)
            ok += 1
        print(f"{ano}: {ok}/{len(nomes)} estações", flush=True)
    chuva = {}
    for est, ps in partes.items():
        s = pd.concat(ps).sort_index()
        s = s[~s.index.duplicated(keep="first")]
        chuva[est] = s.asfreq("D")
    df_meta = pd.DataFrame(meta.values()).set_index("estacao")
    with open(saida, "wb") as f:
        pickle.dump({"meta": df_meta, "chuva": chuva}, f)
    print(f"{len(chuva)} estações -> {saida}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], [int(a) for a in sys.argv[3:]] or list(range(2020, 2026)))
