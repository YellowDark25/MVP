import AsyncStorage from '@react-native-async-storage/async-storage';

import { API_URL } from '@/config';
import { supabase, supabasePronto } from '@/services/supabase';

const CHAVE = 'cidades_seguidas';

export async function lerSeguidas(): Promise<number[]> {
  const salvo = await AsyncStorage.getItem(CHAVE);
  return salvo ? (JSON.parse(salvo) as number[]) : [];
}

export async function salvarSeguidas(codigos: number[]) {
  await AsyncStorage.setItem(CHAVE, JSON.stringify(codigos));
}

/** Registra seguir/deixar no Supabase (ou API AWS legada). Sem token, fica só no aparelho. */
export async function sincronizar(acao: 'seguir' | 'deixar', codIbge: number, token: string | null) {
  if (!token) return { enviado: false };

  if (supabasePronto) {
    if (acao === 'seguir') {
      const { error } = await supabase.from('seguidores').upsert(
        { cod_ibge: codIbge, token },
        { onConflict: 'cod_ibge,token' },
      );
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from('seguidores').delete().eq('cod_ibge', codIbge).eq('token', token);
      if (error) throw new Error(error.message);
    }
    return { enviado: true };
  }

  if (!API_URL) return { enviado: false };
  const resp = await fetch(`${API_URL}/seguir`, {
    method: acao === 'seguir' ? 'POST' : 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, cod_ibge: codIbge }),
  });
  return { enviado: resp.ok };
}
