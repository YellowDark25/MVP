/**
 * Tipos das respostas da pluvIAgro e conversões usadas no mapa ao vivo.
 * O app não chama a pluvIAgro direto: os dados chegam pela Edge Function `clima`
 * (ver clima-proxy.ts), que guarda a chave no servidor.
 */

export type PluviagroNowcastingStep = {
  step_index?: number;
  time_utc?: string;
  time_relative_min?: number;
  probability_pct?: number;
  reflectivity_dbz?: number;
  precipitation_mm?: number;
  intensity_label?: string;
  window_status?: string;
};

export type PluviagroNowcastingData = {
  location?: { latitude?: number; longitude?: number; elevation_m?: number };
  model?: string;
  cycle_time_utc?: string;
  forecast_horizon_hours?: number;
  summary?: {
    max_precipitation_mm?: number;
    rain_expected_next_2h?: boolean;
    recommendation?: string;
  };
  steps?: PluviagroNowcastingStep[];
};

export type PluviagroMonanBlock = {
  block_id?: number;
  precipitation_mm?: number;
  rain_mm?: number;
  peak_risk_mmh?: number;
  is_rain?: boolean;
  condition?: string;
  hours_range?: string;
  shift_name?: string;
};

export type PluviagroMonan48h = {
  total_precipitation_48h?: number;
  intensity_class?: string;
  intensity_label?: string;
  blocos_6h?: PluviagroMonanBlock[];
};

export type PluviagroWeatherData = {
  location?: { latitude?: number; longitude?: number };
  monan_48h?: PluviagroMonan48h;
};

/** mm/h a partir do primeiro passo do nowcasting (~intervalo entre passos). */
export function nowcastingPassoParaMmH(steps: PluviagroNowcastingStep[] | undefined): number | null {
  if (!steps?.length) return null;
  const primeiro = steps[0];
  const precip = primeiro.precipitation_mm ?? 0;
  const minutos =
    primeiro.time_relative_min && primeiro.time_relative_min > 0
      ? primeiro.time_relative_min
      : steps.length > 1 && steps[1].time_relative_min != null
        ? steps[1].time_relative_min
        : 10;
  if (minutos <= 0) return null;
  return (precip * 60) / minutos;
}

export function blocoMonanParaMmH(bloco: PluviagroMonanBlock | undefined): number {
  if (!bloco) return 0;
  if (typeof bloco.peak_risk_mmh === 'number') return bloco.peak_risk_mmh;
  const mm = bloco.precipitation_mm ?? bloco.rain_mm ?? 0;
  return mm / 6;
}
