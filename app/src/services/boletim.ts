import { supabase, supabasePronto } from '@/services/supabase';

export type SituacaoEstado = 'alerta' | 'atencao' | 'tranquilo';

export type Boletim = {
  titulo: string;
  resumo: string;
  /** Uma entrada por região com dados (S, SE, CO, NE, N). */
  regioes?: { regiao: string; situacao: SituacaoEstado; texto: string }[];
  /** Formato antigo (por estado do Sul). */
  estados?: { uf: string; situacao: SituacaoEstado; texto: string }[];
  recomendacoes: string[];
};

/** Lista única de blocos do boletim (regiões, ou estados no formato antigo), com o nome para mostrar. */
export function blocosDoBoletim(b: Boletim, nomeRegiao: (codigo: string) => string) {
  if (b.regioes?.length) return b.regioes.map((r) => ({ chave: r.regiao, nome: nomeRegiao(r.regiao), situacao: r.situacao, texto: r.texto }));
  return (b.estados ?? []).map((e) => ({ chave: e.uf, nome: e.uf, situacao: e.situacao, texto: e.texto }));
}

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
