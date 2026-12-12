/**
 * Regras do pin de cada usuário (funções puras). Mesma lógica de backend/observatorio/pins.py.
 */
import { classificar, somaValida, type Limiar, type MunicipioBase, type Nivel } from "./risco.ts";

export type MunicipioRef = { cod_ibge: string; nome: string; uf: string };

export type RiscoPin = {
  nivel: Nivel;
  chuva_obs_mm: number | null;
  chuva_prev_48h_mm: number | null;
  chuva_total_mm: number | null;
  limiar_atencao_mm: number | null;
  limiar_alerta_mm: number | null;
  fonte_previsao: string;
  avaliado_em: string;
  municipio: MunicipioRef;
};

export function distanciaKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = 6371;
  const rad = (g: number) => (g * Math.PI) / 180;
  const dp = rad(lat2 - lat1);
  const dl = rad(lon2 - lon1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

export function municipioMaisProximo(
  lat: number,
  lon: number,
  municipios: MunicipioBase[],
): { municipio: MunicipioBase; distanciaKm: number } {
  let melhor = municipios[0];
  let dist = Infinity;
  for (const m of municipios) {
    const d = distanciaKm(lat, lon, m.lat, m.lon);
    if (d < dist) {
      dist = d;
      melhor = m;
    }
  }
  return { municipio: melhor, distanciaKm: dist };
}

/** Pins a menos de ~1 km entre si dividem a mesma consulta de previsão. */
export function chavePonto(lat: number, lon: number): string {
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}

export function refMunicipio(m: MunicipioBase): MunicipioRef {
  return { cod_ibge: String(m.cod_ibge), nome: m.nome, uf: m.uf };
}

/**
 * chuvaObsDias: mm dos 3 dias anteriores no ponto
 * chuvaPrev48h: mm previstos para as próximas 48 h no ponto
 * limiar: o do município do pin
 */
export function avaliarPin(
  municipio: MunicipioBase,
  limiar: Limiar | undefined,
  chuvaObsDias: Array<number | null>,
  chuvaPrev48h: number | null,
  fonte: string,
  avaliadoEm: string,
): RiscoPin {
  const obs = somaValida(chuvaObsDias, Math.max(1, chuvaObsDias.length - 1));
  const prev = chuvaPrev48h === null ? null : Math.round(chuvaPrev48h * 10) / 10;
  const total = obs === null || prev === null ? null : Math.round((obs + prev) * 10) / 10;
  const nivel = limiar ? classificar(total, limiar.atencao_mm, limiar.alerta_mm) : null;
  return {
    nivel,
    chuva_obs_mm: obs,
    chuva_prev_48h_mm: prev,
    chuva_total_mm: total,
    limiar_atencao_mm: limiar?.atencao_mm ?? null,
    limiar_alerta_mm: limiar?.alerta_mm ?? null,
    fonte_previsao: fonte,
    avaliado_em: avaliadoEm,
    municipio: refMunicipio(municipio),
  };
}

export function mensagemPin(nome: string, risco: RiscoPin) {
  const primeiro = (nome ?? "").trim().split(/\s+/)[0] || "Olá";
  const total = risco.chuva_total_mm ?? 0;
  return {
    title: `Alerta de chuva no seu local (${risco.municipio.nome})`,
    body: `${primeiro}, a chuva prevista para as próximas 48 h no local que você marcou passa do limite ` +
      `(${total.toFixed(0)} mm em 5 dias). Acompanhe a Defesa Civil (199).`,
  };
}
