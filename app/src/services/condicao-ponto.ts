/**
 * Condição do tempo agora num ponto qualquer (clique/toque no mapa): chuva agora, nuvens,
 * temperatura e a chuva das próximas 6 h, do Open-Meteo. Sem chave; chamada direto do aparelho.
 * Cache de 10 min por célula de ~5 km para não repetir a consulta ao clicar de novo perto.
 */
import { classificarIntensidade, precipitacaoAtualParaMmH, textoCodigoTempo, textoIntensidade } from '@/services/clima';

export type CondicaoPonto = {
  chuvaAgoraMmH: number;
  textoChuvaAgora: string;
  descricao: string;
  nuvensPct: number;
  temperaturaC: number;
  proximas6hMm: number;
  probabilidadeMaxPct: number | null;
  /** Hora local (HH:mm) da primeira hora com chuva prevista, se houver. */
  inicioChuva: string | null;
};

type Resposta = {
  current?: { precipitation?: number; interval?: number; cloud_cover?: number; temperature_2m?: number; weather_code?: number };
  hourly?: { time: string[]; precipitation: (number | null)[]; precipitation_probability?: (number | null)[] };
};

const cache = new Map<string, { expira: number; valor: CondicaoPonto }>();

export async function buscarCondicaoPonto(lat: number, lon: number): Promise<CondicaoPonto> {
  const chave = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const guardado = cache.get(chave);
  if (guardado && guardado.expira > Date.now()) return guardado.valor;

  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    current: 'precipitation,cloud_cover,temperature_2m,weather_code',
    hourly: 'precipitation,precipitation_probability',
    forecast_hours: '6',
    timezone: 'auto',
  });
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), 12_000);
  let corpo: Resposta;
  try {
    const resp = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: controle.signal });
    if (!resp.ok) throw new Error(`Open-Meteo HTTP ${resp.status}`);
    corpo = (await resp.json()) as Resposta;
  } finally {
    clearTimeout(timer);
  }

  const atual = corpo.current ?? {};
  const mmH = precipitacaoAtualParaMmH(atual.precipitation ?? 0, atual.interval ?? 900);
  const chuvas = corpo.hourly?.precipitation ?? [];
  const probs = (corpo.hourly?.precipitation_probability ?? []).filter((p): p is number => typeof p === 'number');
  const primeira = chuvas.findIndex((v) => (v ?? 0) >= 0.2);
  const valor: CondicaoPonto = {
    chuvaAgoraMmH: Math.round(mmH * 10) / 10,
    textoChuvaAgora: mmH < 0.1 ? 'Sem chuva agora' : `${textoIntensidade(classificarIntensidade(mmH))} · ${mmH.toFixed(1)} mm/h`,
    descricao: descreverCeu(atual.weather_code ?? 0, atual.cloud_cover ?? 0),
    nuvensPct: Math.round(atual.cloud_cover ?? 0),
    temperaturaC: Math.round(atual.temperature_2m ?? 0),
    proximas6hMm: Math.round(chuvas.reduce<number>((s, v) => s + (v ?? 0), 0) * 10) / 10,
    probabilidadeMaxPct: probs.length ? Math.max(...probs) : null,
    inicioChuva: primeira >= 0 ? (corpo.hourly?.time[primeira] ?? '').slice(11, 16) || null : null,
  };
  cache.set(chave, { expira: Date.now() + 10 * 60_000, valor });
  return valor;
}

/**
 * Códigos 0–3 só dizem "limpo/parcial/nublado" e às vezes contradizem a cobertura medida;
 * nesses casos descreve pela cobertura. Chuva, neblina e trovoada mantêm o texto do código.
 */
function descreverCeu(codigo: number, nuvensPct: number): string {
  if (codigo > 3) return textoCodigoTempo(codigo);
  if (nuvensPct >= 85) return 'Céu encoberto';
  if (nuvensPct >= 60) return 'Muito nublado';
  if (nuvensPct >= 25) return 'Parcialmente nublado';
  return 'Céu limpo';
}

/** "Próximas 6 h: 4,2 mm a partir das 03:00 (chance de até 70%)" */
export function textoProximas6h(c: CondicaoPonto): string {
  const prob = c.probabilidadeMaxPct ? ` (chance de até ${c.probabilidadeMaxPct}%)` : '';
  if (c.proximas6hMm < 0.2) return `Próximas 6 h: sem chuva prevista${prob}`;
  const inicio = c.inicioChuva ? ` a partir das ${c.inicioChuva}` : '';
  return `Próximas 6 h: ${c.proximas6hMm.toLocaleString('pt-BR')} mm${inicio}${prob}`;
}
