import { UFS_SUL, type ClimaPonto } from '@/services/clima';
import { type Municipio } from '@/services/risco';

import type { HeatMapOptions } from 'leaflet';

/**
 * mm/h que mapeia para intensidade 1 no heatmap.
 * Teto mais baixo deixa chuva moderada legível no zoom do Brasil.
 */
export const TETO_MM_H_HEAT = 25;

/** Zoom em que cada ponto atinge intensidade cheia (enquadramento Brasil ≈ 4–5). */
const MAX_ZOOM_HEAT_BRASIL = 5;

/** Chave do gradiente Leaflet: fração de intensidade = mm/h ÷ TETO_MM_H_HEAT. */
function paradaGradienteMmH(mmPorHora: number): string {
  return String(mmPorHora / TETO_MM_H_HEAT);
}

/**
 * Radar: ciano na chuva leve (como a referência), cores quentes só acima de ~10 mm/h.
 */
export const GRADIENTE_PRECIPITACAO: Record<string, string> = {
  '0.02': '#67e8f9',
  [paradaGradienteMmH(2)]: '#22d3ee',
  [paradaGradienteMmH(5)]: '#38bdf8',
  [paradaGradienteMmH(10)]: '#818cf8',
  [paradaGradienteMmH(18)]: '#c084fc',
  '1': '#7e22ce',
};

export type PontoHeat = [lat: number, lon: number, intensidade: number];

export function intensidadeHeatDeMmH(mmPorHora: number): number {
  if (mmPorHora < 0.1) return 0;
  return Math.min(mmPorHora / TETO_MM_H_HEAT, 1);
}

/** Chuva agora (nowcasting). A previsão de +6h/+12h fica na timeline, não no mapa. */
export function mmHParaHeatmap(clima: ClimaPonto): number {
  return clima.precipitacaoAtualMmH;
}

/** Pontos do Sul com precipitação ao vivo (atual ou prevista em 12 h). */
export function pontosHeatmapDeClima(
  municipios: Municipio[],
  climaPorCodigo?: ReadonlyMap<number, ClimaPonto>,
): PontoHeat[] {
  if (!climaPorCodigo?.size) return [];
  const pontos: PontoHeat[] = [];
  for (const municipio of municipios) {
    if (!UFS_SUL.includes(municipio.uf as (typeof UFS_SUL)[number])) continue;
    const clima = climaPorCodigo.get(municipio.cod_ibge);
    if (!clima) continue;
    const intensidade = intensidadeHeatDeMmH(mmHParaHeatmap(clima));
    if (intensidade <= 0) continue;
    pontos.push([municipio.lat, municipio.lon, intensidade]);
  }
  return pontos;
}

export const OPCOES_HEAT_CHUVA: HeatMapOptions = {
  pane: 'chuva',
  radius: 70,
  blur: 48,
  minOpacity: 0.35,
  max: 1,
  maxZoom: MAX_ZOOM_HEAT_BRASIL,
  gradient: GRADIENTE_PRECIPITACAO,
};