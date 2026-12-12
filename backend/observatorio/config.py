"""Configurações centrais. Tudo que muda entre ambientes vem de variáveis de ambiente."""
import os
from pathlib import Path

# Pasta de dados que vai junto com o código (municípios e limiares calibrados)
DATA_DIR = Path(os.environ.get("DATA_DIR", Path(__file__).resolve().parent.parent / "data"))
MUNICIPIOS_CSV = DATA_DIR / "municipios.csv"
LIMIARES_JSON = DATA_DIR / "limiares.json"
CONTORNOS_JSON = DATA_DIR / "contornos.json"  # limites dos municípios (IBGE), para achar o município de um pin

# Estados cobertos. Para o Brasil inteiro: UFS="todas"
_ufs = os.environ.get("UFS", "PR,SC,RS")
TODAS_UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB",
             "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"]
UFS = TODAS_UFS if _ufs.strip().lower() == "todas" else [u.strip().upper() for u in _ufs.split(",") if u.strip()]

# Indicador de risco: chuva dos 3 dias anteriores (observada) + 48 h seguintes (prevista)
DIAS_OBSERVADOS = 3
DIAS_PREVISTOS = 2

# Limiares: percentis da própria série do município (ou da estação que o representa)
PERCENTIL_ATENCAO = 95
PERCENTIL_ALERTA = 99
# Pisos em mm, para que lugares muito secos não entrem em alerta com pouca chuva
PISO_ATENCAO_MM = 30.0
PISO_ALERTA_MM = 50.0

# Saída
BUCKET = os.environ.get("BUCKET")              # sem bucket: grava em disco
RISCO_KEY = os.environ.get("RISCO_KEY", "risco.json")
SAIDA_LOCAL = Path(os.environ.get("SAIDA_LOCAL", DATA_DIR.parent / "saida"))
TABELA_SEGUIDORES = os.environ.get("TABELA_SEGUIDORES")  # sem tabela: não envia push
TABELA_USUARIOS = os.environ.get("TABELA_USUARIOS")      # sem tabela: não avalia os pins
# Teto de consultas à pluvIAgro por rodada (pins acima disso usam a previsão do Open-Meteo)
PLUVIAGRO_MAX_CHAMADAS = int(os.environ.get("PLUVIAGRO_MAX_CHAMADAS", "500"))

# Open-Meteo
OPENMETEO_FORECAST = "https://api.open-meteo.com/v1/forecast"
OPENMETEO_ARCHIVE = "https://archive-api.open-meteo.com/v1/archive"
OPENMETEO_LOTE = int(os.environ.get("OPENMETEO_LOTE", "100"))  # municípios por requisição
FUSO = "America/Sao_Paulo"
