/**
 * Lotes da rodada nacional. Cada lote cabe no tempo de uma Edge Function e no limite por minuto
 * do Open-Meteo (~1.200 cidades no máximo). Sem lote no pedido, roda o Sul (compatível com o cron antigo).
 */
export const LOTES: Record<string, string[]> = {
  S: ["PR", "SC", "RS"],
  MG: ["MG"],
  SE: ["SP", "RJ", "ES"],
  NE1: ["BA", "SE", "AL", "PE"],
  NE2: ["CE", "RN", "PB", "PI", "MA"],
  NO_CO: ["AC", "AP", "AM", "PA", "RO", "RR", "TO", "DF", "GO", "MT", "MS"],
};
export const LOTE_PADRAO = "S";

export function ufsDoLote(lote: string | null | undefined): { lote: string; ufs: string[] } | null {
  const chave = (lote ?? LOTE_PADRAO).toUpperCase();
  const ufs = LOTES[chave];
  return ufs ? { lote: chave, ufs } : null;
}
