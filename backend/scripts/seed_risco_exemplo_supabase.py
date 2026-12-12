"""Insere a rodada de exemplo (simulação) como risco_atual no SQL stdout."""
from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DOC = json.loads((ROOT / "app/assets/data/risco-exemplo.json").read_text(encoding="utf-8"))


def main() -> None:
    corpo = json.dumps(DOC, ensure_ascii=False).replace("'", "''")
    sql = f"""
update public.risco_rodadas set ativa = false where ativa;
insert into public.risco_rodadas (
  atualizado_em, referencia, fonte_previsao, janela, resumo, documento, ativa
) values (
  '{DOC["atualizado_em"]}',
  {("'" + str(DOC["referencia"]) + "'") if DOC.get("referencia") else "null"},
  '{DOC["fonte_previsao"].replace("'", "''")}',
  '{json.dumps(DOC["janela"])}'::jsonb,
  '{json.dumps(DOC["resumo"])}'::jsonb,
  '{corpo}'::jsonb,
  true
);
"""
    out = ROOT / "supabase" / "seed" / "risco_exemplo_rodada.sql"
    out.write_text(sql, encoding="utf-8")
    print(f"ok: {out} ({out.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
