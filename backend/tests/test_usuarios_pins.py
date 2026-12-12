import io
import json

import prever
import usuarios
from observatorio import pins, pluviagro

TOKEN = "ExponentPushToken[abc123]"
POA = {"lat": -30.0346, "lon": -51.2177}  # Porto Alegre


class TabelaFalsa:
    def __init__(self):
        self.itens = {}

    def put_item(self, Item):
        self.itens[Item["usuario_id"]] = Item

    def get_item(self, Key):
        it = self.itens.get(Key["usuario_id"])
        return {"Item": it} if it else {}

    def delete_item(self, Key):
        self.itens.pop(Key["usuario_id"], None)


def _evento(metodo, corpo=None, uid=None):
    ev = {"requestContext": {"http": {"method": metodo}}}
    if corpo is not None:
        ev["body"] = json.dumps(corpo)
    if uid:
        ev["pathParameters"] = {"id": uid}
    return ev


def _cadastro(**extra):
    return {"nome": "  Maria   da Silva ", "telefone": "(51) 99999-8888", **POA, "consentimento": True, **extra}


def test_cadastro_completo_ler_editar_apagar():
    t = TabelaFalsa()
    r = usuarios.handler(_evento("POST", _cadastro(token=TOKEN)), None, tabela=t)
    assert r["statusCode"] == 201
    corpo = json.loads(r["body"])
    uid = corpo["usuario_id"]
    assert corpo["municipio"]["nome"] == "Porto Alegre"
    salvo = t.itens[uid]
    assert salvo["nome"] == "Maria da Silva" and salvo["telefone"] == "+5551999998888"
    assert salvo["consentimento_em"] and salvo["token"] == TOKEN

    lido = json.loads(usuarios.handler(_evento("GET", uid=uid), None, tabela=t)["body"])
    assert lido["risco"] is None and "token" not in lido

    t.itens[uid]["risco"] = {"nivel": "alerta"}
    r = usuarios.handler(_evento("PUT", {"lat": -29.1678, "lon": -51.1794}, uid=uid), None, tabela=t)  # Caxias do Sul
    assert r["statusCode"] == 200 and json.loads(r["body"])["municipio"]["nome"] == "Caxias do Sul"
    assert "risco" not in t.itens[uid]  # local novo: risco antigo descartado

    assert usuarios.handler(_evento("DELETE", uid=uid), None, tabela=t)["statusCode"] == 200
    assert uid not in t.itens
    assert usuarios.handler(_evento("GET", uid=uid), None, tabela=t)["statusCode"] == 404


def test_cadastro_rejeita_dados_invalidos():
    t = TabelaFalsa()
    casos = [
        _cadastro(consentimento=False),
        _cadastro(telefone="5133334444"),          # fixo
        _cadastro(telefone="123"),
        _cadastro(nome="A"),
        _cadastro(lat=-23.55, lon=-46.63),        # São Paulo: fora do Sul
        _cadastro(lat="x"),
        _cadastro(token="qualquer-coisa"),
    ]
    for c in casos:
        assert usuarios.handler(_evento("POST", c), None, tabela=t)["statusCode"] == 400, c
    assert not t.itens
    assert usuarios.handler(_evento("GET", uid="nao-e-uuid"), None, tabela=t)["statusCode"] == 404


def test_normalizar_telefone():
    assert pins.normalizar_telefone("+55 (51) 99999-8888") == "+5551999998888"
    assert pins.normalizar_telefone("51999998888") == "+5551999998888"
    assert pins.normalizar_telefone("0519999988") is None


def test_avaliar_pins_usa_pluviagro_e_cai_no_openmeteo():
    muns = [{"cod_ibge": 4314902, "nome": "Porto Alegre", "uf": "RS", "lat": -30.03, "lon": -51.21}]
    limiares = {"4314902": {"atencao_mm": 76.0, "alerta_mm": 145.2}}
    us = [{"usuario_id": "a", "nome": "Ana", "lat": -30.031, "lon": -51.211},
          {"usuario_id": "b", "nome": "Beto", "lat": -30.032, "lon": -51.212},   # mesmo ponto de 1 km
          {"usuario_id": "c", "nome": "Caio", "lat": -30.20, "lon": -51.30}]
    serie = lambda pts: {p["cod_ibge"]: [20.0, 10.0, 13.6, 30.0, 40.0] for p in pts}
    chamadas = []

    def pluvi(lat, lon):
        chamadas.append((lat, lon))
        if len(chamadas) > 1:
            raise pluviagro.PluviagroIndisponivel("HTTP 429")
        return 128.4

    res = {u["usuario_id"]: av for u, av in prever.avaliar_pins(us, muns, limiares, serie, pluvi)}
    assert len(chamadas) == 2  # um ponto por grupo de 1 km
    assert res["a"]["fonte_previsao"].startswith("pluvIAgro") and res["a"]["nivel"] == "alerta"
    assert res["a"]["chuva_total_mm"] == 172.0 and res["b"]["chuva_total_mm"] == 172.0
    assert res["c"]["fonte_previsao"].startswith("open-meteo") and res["c"]["chuva_total_mm"] == 113.6
    assert res["c"]["nivel"] == "atencao"


def test_pluviagro_le_total_e_blocos():
    pluviagro._chave_cache = "pluvi_test_x"
    try:
        def urlopen(req, timeout):
            assert req.headers["X-api-key"] == "pluvi_test_x" and "filter_virga=false" in req.full_url
            return io.BytesIO(json.dumps({"data": {"monan_48h": {"total_precipitation_48h": 42.36}}}).encode())
        assert pluviagro.previsao_48h(-30.0, -51.2, urlopen=urlopen) == 42.4
        blocos = {"data": {"monan_48h": {"blocos_6h": [{"rain_mm": 1.0}, {"rain_mm": 2.5}]}}}
        assert pluviagro._extrair_total(blocos) == 3.5
    finally:
        pluviagro._chave_cache = None
