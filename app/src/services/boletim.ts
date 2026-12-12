import { supabase, supabasePronto } from '@/services/supabase';

export type SituacaoEstado = 'alerta' | 'atencao' | 'tranquilo';

export type Boletim = {
  titulo: string;
  resumo: string;
  estados: { uf: string; situacao: SituacaoEstado; texto: string }[];
  recomendacoes: string[];
};

export type RespostaBoletim = {
  boletim: Boletim;
  /** 'gemini' = escrito pela IA; 'regras' = montado automaticamente (sem chave ou se a IA falhar). */
  fonte: 'gemini' | 'regras';
  modelo: string | null;
  gerado_em: string;
  rodada: { atualizado_em: string; referencia: string | null };
};

/** Boletim da rodada de risco atual (Edge Function `boletim`). */
export async function buscarBoletim(): Promise<RespostaBoletim> {
  if (!supabasePronto) throw new Error('Supabase não configurado');
  const { data, error } = await supabase.functions.invoke<RespostaBoletim & { erro?: string }>('boletim', { body: {} });
  if (error) throw new Error(error.message);
  if (!data || data.erro || !data.boletim) throw new Error(data?.erro ?? 'Boletim indisponível');
  return data;
}
