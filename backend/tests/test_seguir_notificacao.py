import io
import json

import seguir
from observatorio import notificacao

TOKEN = "ExponentPushToken[abc123]"


class TabelaFalsa:
    def __init__(self):
        self.itens = set()

    def put_item(self, Item):
        self.itens.add((Item["cod_ibge"], Item["token"]))

    def delete_item(self, Key):
        self.itens.discard((Key["cod_ibge"], Key["token"]))


def _evento(metodo, corpo):
    return {"requestContext": {"http": {"method": metodo}}, "body": json.dumps(corpo)}


def test_seguir_e_deixar_de_seguir():
    t = TabelaFalsa()
    r = seguir.handler(_evento("POST", {"token": TOKEN, "cod_ibge": 4314902}), None, tabela=t)
    assert r["statusCode"] == 200 and ("4314902", TOKEN) in t.itens
    seguir.handler(_evento("DELETE", {"token": TOKEN, "cod_ibge": 4314902}), None, tabela=t)
    assert not t.itens


def test_seguir_rejeita_dados_invalidos():
    t = TabelaFalsa()
    assert seguir.handler(_evento("POST", {"token": "x", "cod_ibge": 4314902}), None, tabela=t)["statusCode"] == 400
    assert seguir.handler(_evento("POST", {"token": TOKEN, "cod_ibge": 12}), None, tabela=t)["statusCode"] == 400


def test_push_em_lotes_de_100():
    alerta = {"cod_ibge": 4314902, "nome": "Porto Alegre", "nivel": "alerta", "chuva_total_mm": 172.0}
    envios = notificacao.montar_envios([alerta], {"4314902": [f"ExponentPushToken[{i}]" for i in range(250)]})
    assert len(envios) == 250 and "Porto Alegre" in envios[0]["title"]
    lotes = []

    class Resp(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def urlopen_falso(req, timeout):
        lotes.append(len(json.loads(req.data)))
        return Resp(b'{"data": []}')

    notificacao.enviar_expo(envios, urlopen=urlopen_falso)
    assert lotes == [100, 100, 50]
