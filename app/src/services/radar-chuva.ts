/**
 * Radar de chuva do RainViewer: imagem de radar meteorológico de verdade (mais de 1.200 radares,
 * novo quadro a cada 10 min). API pública, gratuita para uso pessoal e educacional, sem chave.
 *
 * Limites do plano gratuito (desde 01/2026): zoom nativo até 7 (acima disso o mapa amplia a
 * imagem), só o esquema de cores "Universal Blue" e só as últimas 2 h.
 * Docs: https://www.rainviewer.com/api/weather-maps-api.html
 *
 * Substitui a antiga grade interpolada a partir das cidades (ficava pixelada e só
 * cobria o que estava na tela).
 */
const API = 'https://api.rainviewer.com/public/weather-maps.json';

/** Maior zoom em que o RainViewer gera imagem no plano gratuito. */
export const RADAR_ZOOM_NATIVO_MAX = 7;
/** 2 = Universal Blue (o único esquema liberado no plano gratuito). */
const ESQUEMA_CORES = 2;
/** Opções do tile: `{suavizar}_{neve}`. Suavizado e sem destacar neve. */
const OPCOES_TILE = '1_0';
export const INTERVALO_RADAR_MS = 5 * 60_000;
export const OPACIDADE_RADAR = 0.8;

export const ATRIBUICAO_RADAR = 'Radar &copy; <a href="https://www.rainviewer.com/" target="_blank">RainViewer</a>';

export type QuadroRadar = {
  /** Horário da imagem de radar. */
  horario: Date;
  /** Modelo de URL de tile com {z}/{x}/{y}, no formato do Leaflet e do UrlTile. */
  urlTemplate: string;
};

type RespostaRainViewer = {
  host?: string;
  radar?: { past?: { time: number; path: string }[] };
};

/** Quadros das últimas ~2 h, do mais antigo para o mais recente. */
export async function buscarQuadrosRadar(timeoutMs = 15_000): Promise<QuadroRadar[]> {
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), timeoutMs);
  try {
    const resp = await fetch(API, { signal: controle.signal });
    if (!resp.ok) throw new Error(`RainViewer HTTP ${resp.status}`);
    const dados = (await resp.json()) as RespostaRainViewer;
    const host = dados.host ?? 'https://tilecache.rainviewer.com';
    return (dados.radar?.past ?? []).map((q) => ({
      horario: new Date(q.time * 1000),
      urlTemplate: `${host}${q.path}/256/{z}/{x}/{y}/${ESQUEMA_CORES}/${OPCOES_TILE}.png`,
    }));
  } finally {
    clearTimeout(timer);
  }
}

/** "22:40" no fuso do aparelho. */
export function horaDoQuadro(quadro: QuadroRadar): string {
  return quadro.horario.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
