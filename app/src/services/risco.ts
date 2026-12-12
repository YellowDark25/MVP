import AsyncStorage from '@react-native-async-storage/async-storage';

import { RISCO_URL } from '@/config';
import { supabase, supabasePronto } from '@/services/supabase';

export type Nivel = 'baixo' | 'atencao' | 'alerta' | null;

export type Municipio = {
  cod_ibge: number;
  nome: string;
  uf: string;
  lat: number;
  lon: number;
  chuva_obs_mm: number | null;
  chuva_prev_48h_mm: number | null;
  chuva_total_mm: number | null;
  limiar_atencao_mm: number | null;
  limiar_alerta_mm: number | null;
  nivel: Nivel;
};

/** Formato do documento de risco (view risco_atual / antigo risco.json). */
export type RiscoDoc = {
  atualizado_em: string;
  referencia: string | null;
  fonte_previsao: string;
  janela: { dias_observados: number; horas_previstas: number };
  resumo: { baixo: number; atencao: number; alerta: number };
  municipios: Municipio[];
};

/** De onde vieram os dados que o app está mostrando. */
export type Origem = 'online' | 'cache' | 'exemplo';

const CHAVE_CACHE = 'risco_cache';

function exemplo(): RiscoDoc {
  return require('../../assets/data/risco-exemplo.json') as RiscoDoc;
}

async function baixar(url: string, timeoutMs = 15000): Promise<RiscoDoc> {
  const controle = new AbortController();
  const timer = setTimeout(() => controle.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: controle.signal });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return (await resp.json()) as RiscoDoc;
  } finally {
    clearTimeout(timer);
  }
}

async function carregarDoSupabase(): Promise<RiscoDoc | null> {
  const { data, error } = await supabase.from('risco_atual').select('documento').maybeSingle();
  if (error) throw new Error(error.message);
  if (!data?.documento) return null;
  return data.documento as RiscoDoc;
}

/** Preferência: Supabase → RISCO_URL legado → cache → exemplo. */
export async function carregarRisco(): Promise<{ doc: RiscoDoc; origem: Origem }> {
  if (supabasePronto) {
    try {
      const doc = await carregarDoSupabase();
      if (doc?.municipios?.length) {
        await AsyncStorage.setItem(CHAVE_CACHE, JSON.stringify(doc));
        return { doc, origem: 'online' };
      }
    } catch {
      const salvo = await AsyncStorage.getItem(CHAVE_CACHE);
      if (salvo) return { doc: JSON.parse(salvo) as RiscoDoc, origem: 'cache' };
    }
  }

  if (RISCO_URL) {
    try {
      const doc = await baixar(RISCO_URL);
      await AsyncStorage.setItem(CHAVE_CACHE, JSON.stringify(doc));
      return { doc, origem: 'online' };
    } catch {
      const salvo = await AsyncStorage.getItem(CHAVE_CACHE);
      if (salvo) return { doc: JSON.parse(salvo) as RiscoDoc, origem: 'cache' };
    }
  }

  const salvo = await AsyncStorage.getItem(CHAVE_CACHE);
  if (salvo) return { doc: JSON.parse(salvo) as RiscoDoc, origem: 'cache' };
  return { doc: exemplo(), origem: 'exemplo' };
}

/** Busca por nome ignorando acentos e maiúsculas. */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function textoNivel(nivel: Nivel): string {
  if (nivel === 'alerta') return 'Alerta';
  if (nivel === 'atencao') return 'Atenção';
  if (nivel === 'baixo') return 'Risco baixo';
  return 'Sem dados';
}

/** Data da simulação (DD/MM/AAAA) quando a rodada é a reconstituição de um dia passado; senão null. */
export function dataSimulacao(doc: Pick<RiscoDoc, 'referencia' | 'atualizado_em'> | null | undefined): string | null {
  if (!doc?.referencia || doc.atualizado_em.startsWith(doc.referencia)) return null;
  const [a, m, d] = doc.referencia.split('-');
  return `${d}/${m}/${a}`;
}
