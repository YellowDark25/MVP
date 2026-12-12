import type { MunicipioBase } from "./risco.ts";

const FORECAST = "https://api.open-meteo.com/v1/forecast";
const LOTE = 100;
const FUSO = "America/Sao_Paulo";

type DailyPayload = {
  daily?: { time: string[]; precipitation_sum: Array<number | null> };
};

function lotes<T>(seq: T[], tamanho: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < seq.length; i += tamanho) out.push(seq.slice(i, i + tamanho));
  return out;
}

async function getJson(url: string, tentativas = 6): Promise<unknown> {
  let espera = 2000;
  for (let i = 0; i < tentativas; i++) {
    const resp = await fetch(url);
    if (resp.ok) return await resp.json();
    const corpo = await resp.text();
    if (resp.status === 429) {
      if (corpo.includes("Daily") || corpo.includes("Monthly")) {
        throw new Error(`Cota Open-Meteo: ${corpo.slice(0, 200)}`);
      }
      // Limite por minuto: espera e tenta de novo.
      await new Promise((r) => setTimeout(r, 65_000));
      continue;
    }
    if (resp.status < 500 || i === tentativas - 1) {
      throw new Error(`Open-Meteo HTTP ${resp.status}: ${corpo.slice(0, 200)}`);
    }
    await new Promise((r) => setTimeout(r, espera));
    espera *= 2;
  }
  throw new Error("falha ao consultar o Open-Meteo");
}

type Ponto = { lat: number; lon: number };

/** Chuva diária em pontos quaisquer: 3 dias observados + 2 previstos (48 h), na ordem de entrada. */
export async function chuvaDiariaPontos(pontos: Ponto[]): Promise<Array<Array<number | null>>> {
  const saida: Array<Array<number | null>> = [];
  const grupos = lotes(pontos, LOTE);
  for (let g = 0; g < grupos.length; g++) {
    const grupo = grupos[g];
    const params = new URLSearchParams({
      latitude: grupo.map((p) => p.lat.toFixed(4)).join(","),
      longitude: grupo.map((p) => p.lon.toFixed(4)).join(","),
      daily: "precipitation_sum",
      timezone: FUSO,
      past_days: "3",
      forecast_days: "2",
    });
    const dados = await getJson(`${FORECAST}?${params}`);
    const lista = Array.isArray(dados) ? dados as DailyPayload[] : [dados as DailyPayload];
    for (let i = 0; i < grupo.length; i++) {
      saida.push((lista[i]?.daily?.precipitation_sum ?? []).slice(0, 5));
    }
    // Evita estourar o limite por minuto do Open-Meteo (plano gratuito).
    if (g < grupos.length - 1) await new Promise((r) => setTimeout(r, 3000));
  }
  return saida;
}

/** Chuva diária por município (centroide): 3 dias observados + 2 previstos (48 h). */
export async function previsao(municipios: MunicipioBase[]): Promise<Map<number, Array<number | null>>> {
  const series = await chuvaDiariaPontos(municipios);
  return new Map(municipios.map((m, i) => [m.cod_ibge, series[i] ?? []]));
}
