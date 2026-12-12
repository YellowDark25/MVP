"""Gera SQL de seed (municipios + limiares) a partir dos dados locais do backend."""
from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "supabase" / "seed"
CHUNK = 1000


def esc(valor: object) -> str:
    return str(valor).replace("'", "''")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    muns = list(csv.DictReader((ROOT / "backend/data/municipios.csv").open(encoding="utf-8")))
    lim = json.loads((ROOT / "backend/data/limiares.json").read_text(encoding="utf-8"))["municipios"]

    for i in range(0, len(muns), CHUNK):
        parte = muns[i : i + CHUNK]
        vals = [
            f"({int(m['cod_ibge'])}, '{esc(m['nome'])}', '{esc(m['uf'])}', {float(m['lat'])}, {float(m['lon'])})"
            for m in parte
        ]
        sql = (
            "insert into public.municipios (cod_ibge, nome, uf, lat, lon) values\n"
            + ",\n".join(vals)
            + "\non conflict (cod_ibge) do update set nome=excluded.nome, uf=excluded.uf, lat=excluded.lat, lon=excluded.lon;"
        )
        (OUT / f"municipios_{i // CHUNK:02d}.sql").write_text(sql, encoding="utf-8")

    items = list(lim.items())
    for i in range(0, len(items), CHUNK):
        parte = items[i : i + CHUNK]
        vals = []
        for cod, v in parte:
            est = v.get("estacao")
            dist = v.get("dist_km")
            est_sql = "null" if est is None else f"'{esc(est)}'"
            dist_sql = "null" if dist is None else str(dist)
            vals.append(
                f"({int(cod)}, {v['atencao_mm']}, {v['alerta_mm']}, {est_sql}, {dist_sql})"
            )
        sql = (
            "insert into public.limiares (cod_ibge, atencao_mm, alerta_mm, estacao, dist_km) values\n"
            + ",\n".join(vals)
            + "\non conflict (cod_ibge) do update set atencao_mm=excluded.atencao_mm, alerta_mm=excluded.alerta_mm, estacao=excluded.estacao, dist_km=excluded.dist_km;"
        )
        (OUT / f"limiares_{i // CHUNK:02d}.sql").write_text(sql, encoding="utf-8")

    # Arquivo único (municípios + limites) para colar de uma vez no SQL Editor.
    partes = ["-- Seed do Brasil inteiro: municípios e limites (upsert; pode rodar mais de uma vez).", "begin;"]
    for nome in sorted(OUT.glob("municipios_*.sql")) + sorted(OUT.glob("limiares_*.sql")):
        partes.append(nome.read_text(encoding="utf-8"))
    partes.append("commit;")
    (OUT / "seed_brasil.sql").write_text("\n\n".join(partes), encoding="utf-8")

    print(f"ok: {len(list(OUT.glob('*.sql')))} arquivos em {OUT} (inclui seed_brasil.sql)")


if __name__ == "__main__":
    main()
