/**
 * Histórico de desastres por chuva de cada município (Atlas Digital de Desastres no Brasil, Sedec/MIDR)
 * e a validação da calibração dos limites. Gerado por backend/scripts/gerar_historico_atlas.py.
 */
export type HistoricoMunicipio = {
  total: number;
  ultimos_10_anos: number;
  por_tipo: Record<string, number>;
  ultimo: { data: string; tipo: string } | null;
  meses_frequentes: string[];
  mortos: number;
  desabrigados_desalojados: number;
  estacao?: string | null;
  estacao_km?: number | null;
};

type Validacao = {
  fonte_chuva: string;
  periodo_calibracao: string;
  percentis: { atencao: number; alerta: number };
  mesmo_dia: { eventos: number; detectados_atencao_pct: number; detectados_alerta_pct: number };
  vespera: { eventos: number; detectados_atencao_pct: number; detectados_alerta_pct: number };
  dias_de_alerta_com_desastre_pct: number;
  alertas_por_estacao_por_ano: number;
};

type ArquivoHistorico = {
  fonte: string;
  periodo: string;
  validacao: Validacao;
  por_uf: Record<string, { total: number; ultimos_10_anos: number; municipios_com_registro: number; mortos: number }>;
  municipios: Record<string, HistoricoMunicipio>;
};

let cache: ArquivoHistorico | null = null;

function ler(): ArquivoHistorico {
  if (!cache) cache = require('../../assets/data/historico-atlas.json') as ArquivoHistorico;
  return cache;
}

export function historicoDe(codIbge: number): HistoricoMunicipio | null {
  return ler().municipios[String(codIbge)] ?? null;
}

export function validacao(): Validacao {
  return ler().validacao;
}

export function periodoAtlas(): string {
  return ler().periodo.replace('-', '–');
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** '2025-06-26' → 'jun/2025' */
export function mesAno(iso: string): string {
  const [ano, mes] = iso.split('-');
  return `${MESES[Number(mes) - 1] ?? mes}/${ano}`;
}
