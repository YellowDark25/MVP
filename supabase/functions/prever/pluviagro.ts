/**
 * Cliente da pluvIAgro (previsão MONAN de 48 h num ponto) para a rodada de risco.
 * A chave vem só do secret PLUVIAGRO_API_KEY do projeto. Sem chave, `chavePluviagro()`
 * devolve null e a rodada usa a previsão do Open-Meteo no ponto.
 * Mesma regra de backend/observatorio/pluviagro.py.
 */
const BASE_URL = Deno.env.get("PLUVIAGRO_URL") ?? "https://app.pluvi.online/api/v1";

export function chavePluviagro(): string | null {
  const chave = (Deno.env.get("PLUVIAGRO_API_KEY") ?? "").trim();
  return chave || null;
}

type MonanBloco = { rain_mm?: number };
type RespostaWeather = {
  data?: { monan_48h?: { total_precipitation_48h?: number; blocos_6h?: MonanBloco[] } };
};

export function extrairTotal48h(resposta: RespostaWeather): number {
  const monan = resposta?.data?.monan_48h ?? {};
  const total = monan.total_precipitation_48h;
  if (typeof total === "number" && Number.isFinite(total)) return Math.round(total * 10) / 10;
  // Reserva: soma dos blocos de 6 h, só se todos tiverem valor.
  const blocos = monan.blocos_6h ?? [];
  const chuvas = blocos.map((b) => b.rain_mm).filter((v): v is number => typeof v === "number");
  if (blocos.length && chuvas.length === blocos.length) {
    return Math.round(chuvas.reduce((a, b) => a + b, 0) * 10) / 10;
  }
  throw new Error("resposta sem total de chuva de 48 h");
}

/** Chuva prevista (mm) nas próximas 48 h no ponto, sem o filtro de chuva fraca. */
export async function previsao48hPonto(lat: number, lon: number, chave: string): Promise<number> {
  const params = new URLSearchParams({
    lat: lat.toFixed(5),
    lng: lon.toFixed(5),
    days: "1",
    filter_virga: "false",
  });
  const resp = await fetch(`${BASE_URL}/weather?${params}`, {
    headers: { Accept: "application/json", "X-API-Key": chave },
    signal: AbortSignal.timeout(20_000),
  });
  if (!resp.ok) throw new Error(`pluvIAgro HTTP ${resp.status}`);
  return extrairTotal48h(await resp.json() as RespostaWeather);
}
