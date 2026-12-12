"""Leitura e escrita do risco.json: no S3 quando há bucket, em disco quando não há."""
import json

from . import config


def salvar(documento, chave=None):
    chave = chave or config.RISCO_KEY
    corpo = json.dumps(documento, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if config.BUCKET:
        import boto3
        boto3.client("s3").put_object(Bucket=config.BUCKET, Key=chave, Body=corpo,
                                      ContentType="application/json; charset=utf-8",
                                      CacheControl="max-age=300")
        return f"s3://{config.BUCKET}/{chave}"
    destino = config.SAIDA_LOCAL / chave
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(corpo)
    return str(destino)


def ler(chave=None):
    chave = chave or config.RISCO_KEY
    if config.BUCKET:
        import boto3
        s3 = boto3.client("s3")
        try:
            return json.loads(s3.get_object(Bucket=config.BUCKET, Key=chave)["Body"].read())
        except s3.exceptions.NoSuchKey:
            return None
    destino = config.SAIDA_LOCAL / chave
    return json.loads(destino.read_text("utf-8")) if destino.exists() else None


def carregar_limiares(caminho=config.LIMIARES_JSON):
    """{cod_ibge: {"atencao_mm": .., "alerta_mm": .., ...}}"""
    dados = json.loads(caminho.read_text("utf-8"))
    return {str(k): v for k, v in dados["municipios"].items()}
