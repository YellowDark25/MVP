import AsyncStorage from '@react-native-async-storage/async-storage';

import { API_URL } from '@/config';
import { obterTokenPush } from '@/services/push';
import type { Municipio, Nivel } from '@/services/risco';
import { supabase, supabasePronto } from '@/services/supabase';

export type MunicipioRef = { cod_ibge: string; nome: string; uf: string };

export type Usuario = {
  /** null = cadastro só no aparelho (modo demonstração, sem backend) */
  usuario_id: string | null;
  nome: string;
  telefone: string;
  lat: number;
  lon: number;
  municipio: MunicipioRef | null;
  email?: string;
  cep?: string;
  endereco?: string;
  bairro?: string;
  cidade?: string;
};

/** Risco calculado pelo backend no ponto exato do pin. */
export type RiscoPin = {
  nivel: Nivel;
  chuva_obs_mm: number | null;
  chuva_prev_48h_mm: number | null;
  chuva_total_mm: number | null;
  limiar_atencao_mm: number | null;
  limiar_alerta_mm: number | null;
  fonte_previsao: string;
  avaliado_em?: string;
  municipio: MunicipioRef;
};

export type DadosCadastro = {
  nome: string;
  email: string;
  telefone: string;
  cep: string;
  endereco: string;
  bairro: string;
  cidade: string;
  lat: number;
  lon: number;
};

const CHAVE = 'usuario';

export async function lerUsuario(): Promise<Usuario | null> {
  const salvo = await AsyncStorage.getItem(CHAVE);
  return salvo ? (JSON.parse(salvo) as Usuario) : null;
}

async function gravar(u: Usuario | null) {
  if (u) await AsyncStorage.setItem(CHAVE, JSON.stringify(u));
  else await AsyncStorage.removeItem(CHAVE);
}

/** Só os dígitos: DDD + 9 dígitos do celular. */
export function digitosTelefone(texto: string): string {
  let d = texto.replace(/\D/g, '');
  if (d.startsWith('55') && d.length === 13) d = d.slice(2);
  return d.slice(0, 11);
}

export function telefoneValido(texto: string): boolean {
  return /^[1-9][1-9]9\d{8}$/.test(digitosTelefone(texto));
}

/** Formata enquanto digita: (51) 99999-8888 */
export function formatarTelefone(texto: string): string {
  const d = digitosTelefone(texto);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

async function chamar(metodo: string, caminho: string, corpo?: object) {
  const resp = await fetch(`${API_URL}${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(json.erro ?? `Erro ${resp.status} no servidor`);
  return json;
}

/** Cria ou atualiza o cadastro no Supabase e guarda uma cópia no aparelho. */
export async function salvarCadastro(dados: DadosCadastro, atual: Usuario | null): Promise<Usuario> {
  const telefone = `+55${digitosTelefone(dados.telefone)}`;
  const base = { nome: dados.nome.trim(), telefone, lat: dados.lat, lon: dados.lon };
  const endereco = dadosLocais(dados);
  const usuario = await resolverUsuario(dados, telefone, base, endereco, atual);
  await gravar(usuario);
  return usuario;
}

async function resolverUsuario(
  dados: DadosCadastro,
  telefone: string,
  base: { nome: string; telefone: string; lat: number; lon: number },
  endereco: ReturnType<typeof dadosLocais>,
  atual: Usuario | null,
): Promise<Usuario> {
  if (supabasePronto) {
    const usuario_id = await salvarNoSupabase(dados, telefone, atual?.usuario_id ?? null);
    return { usuario_id, ...base, ...endereco, municipio: atual?.municipio ?? null };
  }
  if (!API_URL) {
    return { usuario_id: null, ...base, ...endereco, municipio: null };
  }
  const token = await obterTokenPush().catch(() => null);
  const corpo = { ...base, ...(token ? { token } : {}) };
  if (atual?.usuario_id) {
    const r = await chamar('PUT', `/usuarios/${atual.usuario_id}`, corpo);
    return { usuario_id: atual.usuario_id, ...base, ...endereco, municipio: r.municipio ?? null };
  }
  const r = await chamar('POST', '/usuarios', { ...corpo, consentimento: true });
  return { usuario_id: r.usuario_id, ...base, ...endereco, municipio: r.municipio ?? null };
}

async function salvarNoSupabase(dados: DadosCadastro, telefone: string, usuarioId: string | null) {
  const token = await obterTokenPush().catch(() => null);
  const linha = {
    nome: dados.nome.trim(),
    email: dados.email.trim(),
    telefone,
    cep: dados.cep,
    endereco: dados.endereco.trim(),
    bairro: dados.bairro.trim(),
    cidade: dados.cidade.trim(),
    latitude: dados.lat,
    longitude: dados.lon,
    atualizado_em: new Date().toISOString(),
    ...(token ? { token } : {}),
  };
  if (usuarioId) {
    const { data, error } = await supabase.from('usuarios').update(linha).eq('id', usuarioId).select('id').single();
    if (error) throw new Error(error.message);
    return data.id as string;
  }
  const { data, error } = await supabase
    .from('usuarios')
    .insert({ ...linha, consentimento_em: new Date().toISOString() })
    .select('id')
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

/** Apaga no Supabase (se houver) e no aparelho. */
export async function apagarCadastro(atual: Usuario | null) {
  if (supabasePronto && atual?.usuario_id) {
    const { error } = await supabase.from('usuarios').delete().eq('id', atual.usuario_id);
    if (error) throw new Error(error.message);
  }
  if (API_URL && atual?.usuario_id) {
    try {
      await chamar('DELETE', `/usuarios/${atual.usuario_id}`);
    } catch (e) {
      // já apagado no servidor: segue e limpa o aparelho
      if (!(e instanceof Error && e.message.includes('não encontrado'))) throw e;
    }
  }
  await gravar(null);
}

/** Último risco calculado no pin (null até a próxima rodada do backend). */
export async function buscarRiscoPin(atual: Usuario | null): Promise<RiscoPin | null> {
  if (!atual?.usuario_id) return null;
  if (supabasePronto) {
    const { data, error } = await supabase.from('usuarios').select('risco').eq('id', atual.usuario_id).maybeSingle();
    if (error) throw new Error(error.message);
    return (data?.risco as RiscoPin | null) ?? null;
  }
  if (!API_URL) return null;
  const r = await chamar('GET', `/usuarios/${atual.usuario_id}`);
  return (r.risco as RiscoPin | null) ?? null;
}

function dadosLocais(dados: DadosCadastro) {
  return {
    email: dados.email.trim(),
    cep: dados.cep,
    endereco: dados.endereco.trim(),
    bairro: dados.bairro.trim(),
    cidade: dados.cidade.trim(),
  };
}

function distanciaKm(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

/** Sede municipal mais próxima do pin (aproximação usada quando o backend ainda não respondeu). */
export function municipioMaisProximo(lat: number, lon: number, municipios: Municipio[]) {
  let melhor: Municipio | null = null;
  let dist = Infinity;
  for (const m of municipios) {
    const d = distanciaKm(lat, lon, m.lat, m.lon);
    if (d < dist) {
      melhor = m;
      dist = d;
    }
  }
  return { municipio: melhor, distanciaKm: dist };
}
