import { supabase, supabasePronto } from '@/services/supabase';
import type { PluviagroNowcastingData, PluviagroWeatherData } from '@/services/pluviagro';

export type PontoClimaProxy = {
  id: number;
  lat: number;
  lon: number;
};

export type RespostaPontoClima = {
  id: number;
  weather: PluviagroWeatherData | null;
  nowcasting: PluviagroNowcastingData | null;
  erro?: string;
};

/** True quando o app pode pedir clima via Edge Function (sem CORS no browser). */
export function climaProxyPronto(): boolean {
  return supabasePronto;
}

/**
 * Chama a Edge Function `clima` no Supabase (proxy server-side do PluviAgro).
 * O app nunca fala com app.pluvi.online nem conhece a chave: ela fica só no secret
 * PLUVIAGRO_API_KEY da function (evita CORS e vazamento da chave).
 */
export async function buscarClimaViaProxy(pontos: PontoClimaProxy[]): Promise<RespostaPontoClima[]> {
  if (!supabasePronto) throw new Error('Supabase não configurado');
  if (pontos.length === 0) return [];

  const { data, error } = await supabase.functions.invoke<{ pontos?: RespostaPontoClima[]; erro?: string }>(
    'clima',
    { body: { pontos } },
  );

  if (error) throw new Error(error.message);
  if (data?.erro) throw new Error(data.erro);
  return data?.pontos ?? [];
}
