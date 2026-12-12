r"""
Teste rápido da API pluvIAgro: previsão de 48 h nas capitais do Sul e no vale do Taquari,
para conferir a cobertura e ver os limites de chamadas (cabeçalhos X-RateLimit-*).

A chave NÃO vai no código: ela fica no arquivo .env da raiz do projeto (C:\Dev\MVP\.env),
na linha PLUVIAGRO_API_KEY=... Depois é só rodar, dentro da pasta backend:
  python testar_pluviagro.py
Outro endereço da API (se o padrão não responder): descomente PLUVIAGRO_URL no .env.
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from urllib.error import HTTPError, URLError

from observatorio import pluviagro

PONTOS = [
    ("Porto Alegre - RS", -30.0346, -51.2177),
    ("Muçum - RS (vale do Taquari)", -29.1650, -51.8710),
    ("Florianópolis - SC", -27.5954, -48.5480),
    ("Blumenau - SC", -26.9194, -49.0661),
    ("Curitiba - PR", -25.4284, -49.2733),
]


def main():
    chave = os.environ.get("PLUVIAGRO_API_KEY", "").strip()
    if not chave:
        sys.exit("Chave não encontrada: preencha PLUVIAGRO_API_KEY no arquivo C:\\Dev\\MVP\\.env")
    print(f"API: {pluviagro.BASE_URL}\n")
    for nome, lat, lon in PONTOS:
        q = urllib.parse.urlencode({"lat": lat, "lng": lon, "days": 1, "filter_virga": "false"})
        req = urllib.request.Request(f"{pluviagro.BASE_URL}/weather?{q}",
                                     headers={"X-API-Key": chave, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                limites = {k: v for k, v in r.headers.items() if k.lower().startswith("x-ratelimit")}
                dados = json.loads(r.read())
            total = pluviagro._extrair_total(dados)
            monan = dados["data"]["monan_48h"]
            print(f"OK  {nome}: {total} mm em 48 h | estação de referência: {monan.get('station_reference')} "
                  f"(distância {monan.get('distance_deg')}°) | ciclo {monan.get('cycle_time_utc')}")
            if limites:
                print(f"    limites: {limites}")
        except HTTPError as e:
            print(f"ERRO {nome}: HTTP {e.code} {e.read().decode('utf-8', 'ignore')[:200]}")
        except (URLError, TimeoutError) as e:
            print(f"ERRO {nome}: sem resposta ({e})")
        except pluviagro.PluviagroIndisponivel as e:
            print(f"ERRO {nome}: {e}")


if __name__ == "__main__":
    main()
