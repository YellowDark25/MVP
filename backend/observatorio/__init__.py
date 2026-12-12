"""Observatório de Desastres: previsão de risco de desastre em 48 h por município."""
import os
from pathlib import Path


def _carregar_env():
    """
    Lê o arquivo .env da raiz do projeto (C:\\Dev\\MVP\\.env), se existir, para rodar no computador.
    Fica fora da pasta backend de propósito: assim não entra no pacote da Lambda.
    Variáveis já definidas no sistema têm prioridade. Na AWS não há .env: a chave vem do Secrets Manager.
    """
    arquivo = Path(__file__).resolve().parents[2] / ".env"
    if not arquivo.is_file():
        return
    for linha in arquivo.read_text(encoding="utf-8-sig").splitlines():
        linha = linha.strip()
        if not linha or linha.startswith("#") or "=" not in linha:
            continue
        nome, valor = linha.split("=", 1)
        valor = valor.strip().strip('"').strip("'")
        if valor:
            os.environ.setdefault(nome.strip(), valor)


_carregar_env()
