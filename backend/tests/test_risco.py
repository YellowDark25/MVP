from observatorio import risco

LIM = {"atencao_mm": 60.0, "alerta_mm": 100.0}
MUN = {"cod_ibge": 4314902, "nome": "Porto Alegre", "uf": "RS", "lat": -30.0, "lon": -51.2}


def test_classificar_niveis():
    assert risco.classificar(10, 60, 100) == risco.BAIXO
    assert risco.classificar(60, 60, 100) == risco.ATENCAO
    assert risco.classificar(100, 60, 100) == risco.ALERTA
    assert risco.classificar(None, 60, 100) is None


def test_avaliar_soma_observado_e_previsto():
    r = risco.avaliar_municipio(MUN, LIM, [10, 20, 30, 25, 25], dias_observados=3)
    assert r["chuva_obs_mm"] == 60
    assert r["chuva_prev_48h_mm"] == 50
    assert r["chuva_total_mm"] == 110
    assert r["nivel"] == risco.ALERTA


def test_previsao_incompleta_nao_classifica():
    r = risco.avaliar_municipio(MUN, LIM, [10, 20, 30, None, 25], dias_observados=3)
    assert r["nivel"] is None


def test_um_dia_observado_faltando_e_tolerado():
    r = risco.avaliar_municipio(MUN, LIM, [None, 20, 30, 5, 5], dias_observados=3)
    assert r["chuva_total_mm"] == 60
    assert r["nivel"] == risco.ATENCAO


def test_municipio_sem_limiar_fica_sem_nivel():
    r = risco.avaliar_municipio(MUN, None, [1, 1, 1, 1, 1], dias_observados=3)
    assert r["nivel"] is None


def test_montar_risco_conta_niveis():
    muns = [MUN, {**MUN, "cod_ibge": 1, "nome": "X"}]
    lim = {"4314902": LIM, "1": LIM}
    chuvas = {"4314902": [50, 50, 0, 0, 0], "1": [0, 0, 0, 0, 0]}
    doc = risco.montar_risco(muns, lim, chuvas, 3)
    assert doc["resumo"] == {"baixo": 1, "atencao": 0, "alerta": 1}


def test_novos_alertas_ignora_quem_ja_estava_em_alerta():
    antes = {"municipios": [{"cod_ibge": 1, "nivel": "alerta"}, {"cod_ibge": 2, "nivel": "atencao"}]}
    agora = {"municipios": [{"cod_ibge": 1, "nivel": "alerta"}, {"cod_ibge": 2, "nivel": "alerta"}]}
    assert [m["cod_ibge"] for m in risco.novos_alertas(antes, agora)] == [2]
    assert len(risco.novos_alertas(None, agora)) == 2
