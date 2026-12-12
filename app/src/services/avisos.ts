import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Nivel } from '@/services/risco';
import { supabase, supabasePronto } from '@/services/supabase';

/** Aviso de risco de uma cidade (Edge Function `aviso`). */
export type Aviso = {
  cod_ibge: number;
  nome: string;
  uf: string;
  nivel: Nivel;
  rodada_atualizada_em: string;
  titulo: string;
  mensagem: string;
  resumo: string;
  chance: { pct: number | null; texto: string };
  numeros: {
    chuva_obs_mm: number | null;
    chuva_prev_48h_mm: number | null;
    chuva_total_mm: number | null;
    limiar_atencao_mm: number | null;
    limiar_alerta_mm: number | null;
  };
  historico: { total: number; ultimos_10_anos: number; ultimo: { data: string; tipo: string } | null; tipos: string[] } | null;
  riscos: string[];
  preparar: string[];
  se_nao_conseguir_sair: string[];
  sinais_deslizamento: string[];
  ajuda: { nome: string; telefone: string }[];
  /** Quando o app recebeu (ISO). */
  recebido_em?: string;
  /** Por que a pessoa recebeu: o local dela ou uma cidade seguida. */
  motivo?: 'local' | 'seguida';
  /** Aviso de demonstração (números inventados). */
  simulado?: boolean;
};

const CHAVE_LISTA = 'avisos_recebidos';
const CHAVE_MARCAS = 'avisos_marcas';
const CHAVE_ATIVOS = 'avisos_ativos';
const MAX_AVISOS = 30;

export async function buscarAviso(codIbge: number, simulado = false): Promise<Aviso | null> {
  if (!supabasePronto) return null;
  const { data, error } = await supabase.functions.invoke<Aviso & { erro?: string }>('aviso', {
    body: simulado ? { cod_ibge: codIbge, simulado: true } : { cod_ibge: codIbge },
  });
  if (error || !data || data.erro) return null;
  if (data.nivel !== 'alerta' && data.nivel !== 'atencao') return null;
  return data;
}

export async function lerAvisos(): Promise<Aviso[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(CHAVE_LISTA)) ?? '[]') as Aviso[];
  } catch {
    return [];
  }
}

export async function guardarAviso(aviso: Aviso): Promise<Aviso[]> {
  const lista = (await lerAvisos()).filter((a) => !(a.cod_ibge === aviso.cod_ibge && a.nivel === aviso.nivel && dia(a.recebido_em) === dia(aviso.recebido_em)));
  const nova = [aviso, ...lista].slice(0, MAX_AVISOS);
  await AsyncStorage.setItem(CHAVE_LISTA, JSON.stringify(nova));
  return nova;
}

/** Uma vez por dia, cidade e nível: não repete a cada rodada; avisa de novo se piorar para alerta. */
export function marcaAviso(codIbge: number, nivel: Nivel, data = new Date()): string {
  return `${data.toISOString().slice(0, 10)}|${codIbge}|${nivel}`;
}

export async function jaAvisado(marca: string): Promise<boolean> {
  const marcas = JSON.parse((await AsyncStorage.getItem(CHAVE_MARCAS)) ?? '[]') as string[];
  return marcas.includes(marca);
}

export async function registrarMarca(marca: string): Promise<void> {
  const marcas = JSON.parse((await AsyncStorage.getItem(CHAVE_MARCAS)) ?? '[]') as string[];
  await AsyncStorage.setItem(CHAVE_MARCAS, JSON.stringify([marca, ...marcas].slice(0, 200)));
}

export async function lerAvisosAtivos(): Promise<boolean> {
  return (await AsyncStorage.getItem(CHAVE_ATIVOS)) === '1';
}

export async function salvarAvisosAtivos(ativo: boolean): Promise<void> {
  await AsyncStorage.setItem(CHAVE_ATIVOS, ativo ? '1' : '0');
}

function dia(iso?: string): string {
  return (iso ?? '').slice(0, 10);
}
