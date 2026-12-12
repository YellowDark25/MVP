import { buscarClimaViaProxy, climaProxyPronto } from '@/services/clima-proxy';
import {
  blocoMonanParaMmH,
  nowcastingPassoParaMmH,
  type PluviagroMonanBlock,
  type PluviagroNowcastingData,
  type PluviagroWeatherData,
} from '@/services/pluviagro';
import { type Municipio, type Nivel } from '@/services/risco';

/** Sul do Brasil — mesma cobertura do risco.json. */
export const UFS_SUL = ['PR', 'SC', 'RS'] as const;

/** Atualização automática no app (hook) — padrão 20 min. */
export const INTERVALO_CLIMA_MS = 1_200_000;

/** Teto de pontos por rodada de clima (viewport); evita estourar cota PluviAgro. */
export const MAX_PONTOS_CLIMA_VIEWPORT = 80;

/** Limite documentado da Open-Meteo para coordenadas múltiplas por requisição. */
export const LIMITE_LOTE_OPEN_METEO = 100;

export type IntensidadeChuva = 'sem' | 'leve' | 'moderada' | 'forte';

export type MarcoTimeline = {
  rotulo: string;
  mmPorHora: number;
  intensidade: IntensidadeChuva;
};

export type ClimaPonto = {
  codIbge: number;
  lat: number;
  lon: number;
  /** Chuva nas últimas ~15 min do modelo, convertida para mm/h. */
  precipitacaoAtualMmH: number;
  /** Soma horária prevista nas próximas 48 h (mm). */
  precipitacaoPrev48hMm: number;
  intensidade: IntensidadeChuva;
  /** Marcos: agora, +6 h, +12 h, +24 h, +48 h. */
  timeline: MarcoTimeline[];
  consultadoEm: string;
};

type RespostaOpenMeteo = {
  latitude: number;
  longitude: number;
  location_id?: number;
  current?: {
    time: string;
    interval: number;
    precipitation: number;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    wind_speed_10m?: number;
    weather_code?: number;
  };
  hourly?: { time: string[]; precipitation: number[] };
};

/** Condições ao vivo num ponto (endereço do usuário / pin). */
export type ClimaLocalidade = {
  lat: number;
  lon: number;
  temperaturaC: number;
  umidadePct: number;
  ventoKmh: number;
  precipitacaoAtualMmH: number;
  intensidade: IntensidadeChuva;
  codigoTempo: number;
  descricaoTempo: string;
  consultadoEm: string;
};

const BASE = 'https://api.open-meteo.com/v1/forecast';
const HORAS_PREVISAO = 48;
const MARCOS_TIMELINE_H = [0, 6, 12, 24, 48] as const;

/** mm/h — faixas inspiradas em precipitação horária (INMET / WMO). */
const LIMIAR_LEVE = 2.5;
const LIMIAR_MODERADA = 10;

let cacheCompleto: { expira: number; dados: Map<number, ClimaPonto> } | null = null;

export function classificarIntensidade(mmPorHora: number): IntensidadeChuva {
  if (mmPorHora < 0.1) return 'sem';
  if (mmPorHora < LIMIAR_LEVE) return 'leve';
  if (mmPorHora < LIMIAR_MODERADA) return 'moderada';
  return 'forte';
}

export function textoIntensidade(intensidade: IntensidadeChuva): string {
  if (intensidade === 'sem') return 'Sem chuva';
  if (intensidade === 'leve') return 'Leve';
  if (intensidade === 'moderada') return 'Moderada';
  return 'Forte';
}

export function textoMarcoTimeline(marco: MarcoTimeline): string {
  const mm = marco.mmPorHora < 0.1 ? '0' : marco.mmPorHora.toFixed(1);
  return `${marco.rotulo}: ${textoIntensidade(marco.intensidade)} (${mm} mm/h)`;
}

/** Converte precipitação do bloco `current` (intervalo em segundos) para mm/h. */
export function precipitacaoAtualParaMmH(precipitacaoMm: number, intervaloSegundos = 900): number {
  if (intervaloSegundos <= 0) return 0;
  return (precipitacaoMm * 3600) / intervaloSegundos;
}

function nivelPorTotal(total: number, atencao: number | null, alerta: number | null): Nivel {
  if (atencao == null || alerta == null) return null;
  if (total >= alerta) return 'alerta';
  if (total >= atencao) return 'atencao';
  return 'baixo';
}

/** Aplica previsão ao vivo sobre o município do risco.json (observado + previsto 48 h). */
export function aplicarClimaAoMunicipio(municipio: Municipio, clima: ClimaPonto | undefined): Municipio {
  if (!clima) return municipio;
  const obs = municipio.chuva_obs_mm ?? 0;
  const prev48 = clima.precipitacaoPrev48hMm;
  const total = obs + prev48;
  return {
    ...municipio,
    chuva_prev_48h_mm: prev48,
    chuva_total_mm: total,
    nivel: nivelPorTotal(total, municipio.limiar_atencao_mm, municipio.limiar_alerta_mm),
  };
}

export function municipiosDoSul(municipios: Municipio[]): Municipio[] {
  return municipios.filter((m) => UFS_SUL.includes(m.uf as (typeof UFS_SUL)[number]));
}

/**
 * Estratégia de fontes:
 * - Carga inicial e refresh (20 min): viewport via Edge Function `clima` (proxy PluviAgro).
 * - Sem chamar app.pluvi.online no browser (CORS). Sem lote Open-Meteo no mapa.
 */
export function limitarViewportClima(municipios: Municipio[]): Municipio[] {
  const sul = municipiosDoSul(municipios);
  if (sul.length <= MAX_PONTOS_CLIMA_VIEWPORT) return sul;
  return amostrarGrade(sul, MAX_PONTOS_CLIMA_VIEWPORT);
}

/** Espalha os pontos na área visível. Os primeiros códigos IBGE são todos do Paraná. */
function amostrarGrade(municipios: Municipio[], maximo: number): Municipio[] {
  const lado = Math.ceil(Math.sqrt(maximo));
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const municipio of municipios) {
    minLat = Math.min(minLat, municipio.lat);
    maxLat = Math.max(maxLat, municipio.lat);
    minLon = Math.min(minLon, municipio.lon);
    maxLon = Math.max(maxLon, municipio.lon);
  }
  const passoLat = (maxLat - minLat) / lado || 1;
  const passoLon = (maxLon - minLon) / lado || 1;
  const celulas = new Map<string, Municipio>();
  for (const municipio of municipios) {
    const linha = Math.min(lado - 1, Math.floor((municipio.lat - minLat) / passoLat));
    const coluna = Math.min(lado - 1, Math.floor((municipio.lon - minLon) / passoLon));
    const chave = `${linha}:${coluna}`;
    const atual = celulas.get(chave);
    if (!atual || maisPertoDoCentro(municipio, atual, minLat, minLon, linha, coluna, passoLat, passoLon)) {
      celulas.set(chave, municipio);
    }
  }
  return [...celulas.values()];
}

function maisPertoDoCentro(
  candidato: Municipio,
  atual: Municipio,
  minLat: number,
  minLon: number,
  linha: number,
  coluna: number,
  passoLat: number,
  passoLon: number,
): boolean {
  const centroLat = minLat + (linha + 0.5) * passoLat;
  const centroLon = minLon + (coluna + 0.5) * passoLon;
  const distancia = (municipio: Municipio) =>
    (municipio.lat - centroLat) ** 2 + (municipio.lon - centroLon) ** 2;
  return distancia(candidato) < distancia(atual);
}

export async function buscarClimaMunicipios(
  municipios: Municipio[],
  forcar = false,
  _onParcial?: (mapa: Map<number, ClimaPonto>) => void,
): Promise<Map<number, ClimaPonto>> {
  const alvo = limitarViewportClima(municipios);
  if (alvo.length === 0) return new Map();

  const agora = Date.now();
  if (!forcar && cacheCompleto && cacheCompleto.expira > agora) {
    return new Map(cacheCompleto.dados);
  }

  const resultado = await consultarClimaAtual(alvo);
  cacheCompleto = { expira: agora + INTERVALO_CLIMA_MS, dados: resultado };
  return resultado;
}

/** Atualização parcial (viewport) — mescla no mapa existente. */
export async function atualizarClimaMunicipios(
  municipios: Municipio[],
  base: Map<number, ClimaPonto>,
): Promise<Map<number, ClimaPonto>> {
  const alvo = limitarViewportClima(municipios);
  if (alvo.length === 0) return new Map(base);

  const novos = await consultarClimaAtual(alvo);
  const mesclado = new Map(base);
  for (const [cod, ponto] of novos) mesclado.set(cod, ponto);
  return mesclado;
}

async function consultarClimaAtual(municipios: Municipio[]): Promise<Map<number, ClimaPonto>> {
  if (!climaProxyPronto()) {
    throw new Error('Configure o Supabase para buscar clima (proxy PluviAgro)');
  }
  return consultarViaProxySupabase(municipios);
}

async function consultarViaProxySupabase(municipios: Municipio[]): Promise<Map<number, ClimaPonto>> {
  const porId = new Map(municipios.map((m) => [m.cod_ibge, m]));
  const respostas = await buscarClimaViaProxy(
    municipios.map((m) => ({ id: m.cod_ibge, lat: m.lat, lon: m.lon })),
  );

  const resultado = new Map<number, ClimaPonto>();
  for (const r of respostas) {
    const municipio = porId.get(r.id);
    if (!municipio || !r.weather?.monan_48h) continue;
    resultado.set(
      r.id,
      mapearPluviagroParaClimaPonto(municipio, r.weather, r.nowcasting),
    );
  }
  if (resultado.size === 0) {
    throw new Error('Proxy clima sem dados (verifique a Edge Function `clima` e o secret PLUVIAGRO_API_KEY)');
  }
  return resultado;
}

function mapearPluviagroParaClimaPonto(
  municipio: Municipio,
  weather: PluviagroWeatherData,
  nowcasting: PluviagroNowcastingData | null,
): ClimaPonto {
  const monan = weather.monan_48h;
  const blocos = monan?.blocos_6h;
  const mmNowcast = nowcastingPassoParaMmH(nowcasting?.steps);
  const mmHAtual = mmNowcast ?? blocoMonanParaMmH(blocos?.[0]) ?? 0;
  const prev48 = monan?.total_precipitation_48h ?? 0;
  const consultadoEm = new Date().toISOString();

  return {
    codIbge: municipio.cod_ibge,
    lat: municipio.lat,
    lon: municipio.lon,
    precipitacaoAtualMmH: mmHAtual,
    precipitacaoPrev48hMm: prev48,
    intensidade: classificarIntensidade(mmHAtual),
    timeline: montarTimelinePluviagro(mmHAtual, blocos),
    consultadoEm,
  };
}

function montarTimelinePluviagro(mmHAtual: number, blocos: PluviagroMonanBlock[] | undefined): MarcoTimeline[] {
  const lista = blocos ?? [];
  return MARCOS_TIMELINE_H.map((horas) => {
    if (horas === 0) {
      return { rotulo: 'Agora', mmPorHora: mmHAtual, intensidade: classificarIntensidade(mmHAtual) };
    }
    const idx = Math.min(Math.floor(horas / 6), Math.max(lista.length - 1, 0));
    const mm = blocoMonanParaMmH(lista[idx]);
    return { rotulo: `+${horas}h`, mmPorHora: mm, intensidade: classificarIntensidade(mm) };
  });
}

/** Open-Meteo limita requisições multi-ponto por minuto; pausa entre lotes. */
const INTERVALO_LOTE_OPEN_METEO_MS = 10_000;
const TENTATIVAS_LOTE_OPEN_METEO = 5;

function esperar(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function consultarOpenMeteoEmLotes(
  municipios: Municipio[],
  onParcial?: (mapa: Map<number, ClimaPonto>) => void,
): Promise<Map<number, ClimaPonto>> {
  const resultado = new Map<number, ClimaPonto>();
  const erros: string[] = [];
  for (let i = 0; i < municipios.length; i += LIMITE_LOTE_OPEN_METEO) {
    if (i > 0) await esperar(INTERVALO_LOTE_OPEN_METEO_MS);
    const lote = municipios.slice(i, i + LIMITE_LOTE_OPEN_METEO);
    try {
      const pontos = await consultarLoteOpenMeteo(lote);
      for (const ponto of pontos) resultado.set(ponto.codIbge, ponto);
      onParcial?.(new Map(resultado));
    } catch (e) {
      erros.push(e instanceof Error ? e.message : 'falha no lote');
    }
  }
  if (resultado.size === 0) {
    throw new Error(erros[0] ?? 'Open-Meteo sem dados');
  }
  return resultado;
}

async function consultarLoteOpenMeteo(municipios: Municipio[]): Promise<ClimaPonto[]> {
  const params = new URLSearchParams({
    latitude: municipios.map((m) => String(m.lat)).join(','),
    longitude: municipios.map((m) => String(m.lon)).join(','),
    current: 'precipitation',
    hourly: 'precipitation',
    forecast_days: '2',
    timezone: 'America/Sao_Paulo',
  });

  let resp: Response | null = null;
  for (let tentativa = 0; tentativa < TENTATIVAS_LOTE_OPEN_METEO; tentativa++) {
    resp = await fetch(`${BASE}?${params}`);
    if (resp.ok) break;
    if (resp.status === 429 && tentativa < TENTATIVAS_LOTE_OPEN_METEO - 1) {
      await esperar(15_000 * (tentativa + 1));
      continue;
    }
    throw new Error(`Open-Meteo HTTP ${resp.status}`);
  }
  if (!resp?.ok) throw new Error(`Open-Meteo HTTP ${resp?.status ?? '—'}`);

  const corpo = (await resp.json()) as RespostaOpenMeteo | RespostaOpenMeteo[];
  const lista = Array.isArray(corpo) ? corpo : [corpo];
  const consultadoEm = new Date().toISOString();

  return lista.map((item, indice) => {
    const municipio = municipios[item.location_id ?? indice];
    const intervalo = item.current?.interval ?? 900;
    const mmH = precipitacaoAtualParaMmH(item.current?.precipitation ?? 0, intervalo);
    return {
      codIbge: municipio.cod_ibge,
      lat: municipio.lat,
      lon: municipio.lon,
      precipitacaoAtualMmH: mmH,
      precipitacaoPrev48hMm: somarProximasHoras(item.hourly, HORAS_PREVISAO),
      intensidade: classificarIntensidade(mmH),
      timeline: montarTimeline(item.hourly, mmH),
      consultadoEm,
    };
  });
}

function montarTimeline(hourly: RespostaOpenMeteo['hourly'], mmHAtual: number): MarcoTimeline[] {
  const agora = Date.now();
  return MARCOS_TIMELINE_H.map((horas) => {
    if (horas === 0) {
      return { rotulo: 'Agora', mmPorHora: mmHAtual, intensidade: classificarIntensidade(mmHAtual) };
    }
    const instante = agora + horas * 3_600_000;
    const mm = precipitacaoNaHora(hourly, instante);
    return { rotulo: `+${horas}h`, mmPorHora: mm, intensidade: classificarIntensidade(mm) };
  });
}

function precipitacaoNaHora(hourly: RespostaOpenMeteo['hourly'], instanteMs: number): number {
  if (!hourly?.time?.length || !hourly.precipitation?.length) return 0;
  let melhor = -1;
  let menorDist = Infinity;
  for (let i = 0; i < hourly.time.length; i++) {
    const t = new Date(hourly.time[i]).getTime();
    const dist = Math.abs(t - instanteMs);
    if (dist < menorDist) {
      menorDist = dist;
      melhor = i;
    }
  }
  return melhor >= 0 ? (hourly.precipitation[melhor] ?? 0) : 0;
}

function somarProximasHoras(hourly: RespostaOpenMeteo['hourly'], horas: number): number {
  if (!hourly?.time?.length || !hourly.precipitation?.length) return 0;
  const agora = Date.now();
  let total = 0;
  let contadas = 0;
  for (let i = 0; i < hourly.time.length && contadas < horas; i++) {
    const instante = new Date(hourly.time[i]).getTime();
    if (instante + 3_600_000 < agora) continue;
    total += hourly.precipitation[i] ?? 0;
    contadas++;
  }
  return total;
}

/** WMO weather interpretation codes (Open-Meteo) — faixas principais. */
export function textoCodigoTempo(codigo: number): string {
  if (codigo === 0) return 'Céu limpo';
  if (codigo <= 3) return 'Parcialmente nublado';
  if (codigo <= 48) return 'Neblina';
  if (codigo <= 57) return 'Garoa';
  if (codigo <= 67) return 'Chuva';
  if (codigo <= 77) return 'Neve';
  if (codigo <= 82) return 'Pancadas';
  if (codigo <= 86) return 'Pancadas de neve';
  if (codigo <= 99) return 'Tempestade';
  return 'Condição indefinida';
}

/**
 * Clima de um ponto (endereço cadastrado): temperatura, umidade, vento e chuva.
 * Open-Meteo `current` — resposta mapeada direto, sem mock.
 */
export async function buscarClimaLocalidade(lat: number, lon: number): Promise<ClimaLocalidade> {
  const params = new URLSearchParams({
    latitude: String(lat),
    longitude: String(lon),
    current: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code',
    wind_speed_unit: 'kmh',
    timezone: 'America/Sao_Paulo',
  });

  let resp: Response | null = null;
  for (let tentativa = 0; tentativa < TENTATIVAS_LOTE_OPEN_METEO; tentativa++) {
    resp = await fetch(`${BASE}?${params}`);
    if (resp.ok) break;
    if (resp.status === 429 && tentativa < TENTATIVAS_LOTE_OPEN_METEO - 1) {
      await esperar(15_000 * (tentativa + 1));
      continue;
    }
    throw new Error(`Open-Meteo HTTP ${resp.status}`);
  }
  if (!resp?.ok) throw new Error(`Open-Meteo HTTP ${resp?.status ?? '—'}`);

  const corpo = (await resp.json()) as RespostaOpenMeteo;
  const atual = corpo.current;
  const intervalo = atual?.interval ?? 900;
  const mmH = precipitacaoAtualParaMmH(atual?.precipitation ?? 0, intervalo);
  const codigo = atual?.weather_code ?? 0;

  return {
    lat,
    lon,
    temperaturaC: atual?.temperature_2m ?? 0,
    umidadePct: atual?.relative_humidity_2m ?? 0,
    ventoKmh: atual?.wind_speed_10m ?? 0,
    precipitacaoAtualMmH: mmH,
    intensidade: classificarIntensidade(mmH),
    codigoTempo: codigo,
    descricaoTempo: textoCodigoTempo(codigo),
    consultadoEm: new Date().toISOString(),
  };
}