import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase, supabasePronto } from '@/services/supabase';

/**
 * Relatos da população ("está alagando aqui"). Anônimos: o servidor guarda só o ponto arredondado
 * (~110 m), o horário e um identificador aleatório deste aparelho, usado para limitar abuso.
 */

export type TipoRelato = 'alagamento' | 'enxurrada' | 'deslizamento' | 'arvore' | 'rua_bloqueada';
export type NivelAgua = 'meio_fio' | 'canela' | 'joelho' | 'cintura' | 'dentro_de_casa';

export const TIPOS_RELATO: { id: TipoRelato; rotulo: string; emoji: string; cor: string }[] = [
  { id: 'alagamento', rotulo: 'Alagamento', emoji: '💧', cor: '#38bdf8' },
  { id: 'enxurrada', rotulo: 'Enxurrada', emoji: '🌊', cor: '#0ea5e9' },
  { id: 'deslizamento', rotulo: 'Deslizamento', emoji: '⛰️', cor: '#f59e0b' },
  { id: 'arvore', rotulo: 'Árvore caída', emoji: '🌳', cor: '#22c55e' },
  { id: 'rua_bloqueada', rotulo: 'Rua bloqueada', emoji: '🚧', cor: '#f97316' },
];

export const NIVEIS_AGUA: { id: NivelAgua; rotulo: string }[] = [
  { id: 'meio_fio', rotulo: 'No meio-fio' },
  { id: 'canela', rotulo: 'Na canela' },
  { id: 'joelho', rotulo: 'No joelho' },
  { id: 'cintura', rotulo: 'Na cintura' },
  { id: 'dentro_de_casa', rotulo: 'Entrou em casa' },
];

/** Tipos em que faz sentido perguntar a altura da água. */
export const TEM_NIVEL_AGUA: readonly TipoRelato[] = ['alagamento', 'enxurrada'];

export type Relato = {
  id: string;
  criado_em: string;
  cod_ibge: number | null;
  lat: number;
  lon: number;
  tipo: TipoRelato;
  nivel_agua: NivelAgua | null;
};

export type NovoRelato = {
  lat: number;
  lon: number;
  cod_ibge: number | null;
  tipo: TipoRelato;
  nivel_agua?: NivelAgua | null;
  comentario?: string;
};

const CHAVE_DISPOSITIVO = 'observatorio:dispositivo';

/** Identificador aleatório deste aparelho (não tem nome, telefone nem nada da pessoa). */
async function idDispositivo(): Promise<string> {
  try {
    const salvo = await AsyncStorage.getItem(CHAVE_DISPOSITIVO);
    if (salvo) return salvo;
  } catch {
    // sem armazenamento: gera um novo
  }
  const novo = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  try {
    await AsyncStorage.setItem(CHAVE_DISPOSITIVO, novo);
  } catch {
    // segue sem salvar
  }
  return novo;
}

export async function enviarRelato(relato: NovoRelato): Promise<void> {
  if (!supabasePronto) throw new Error('Servidor não configurado.');
  const { error } = await supabase.rpc('registrar_relato', {
    p_lat: relato.lat,
    p_lon: relato.lon,
    p_tipo: relato.tipo,
    p_dispositivo: await idDispositivo(),
    p_nivel_agua: TEM_NIVEL_AGUA.includes(relato.tipo) ? (relato.nivel_agua ?? null) : null,
    p_comentario: relato.comentario?.trim() || null,
    p_cod_ibge: relato.cod_ibge,
  });
  if (error) {
    if (error.message.includes('limite'))
      throw new Error('Você já enviou 5 relatos na última hora. Tente de novo mais tarde.');
    throw new Error('Não deu para enviar agora. Confira a internet e tente de novo.');
  }
  ouvintes.forEach((fn) => fn());
}

const ouvintes = new Set<() => void>();

/** Avisa quando este aparelho envia um relato (o mapa recarrega na hora). */
export function aoEnviarRelato(fn: () => void): () => void {
  ouvintes.add(fn);
  return () => {
    ouvintes.delete(fn);
  };
}

export async function buscarRelatosRecentes(horas = 24): Promise<Relato[]> {
  if (!supabasePronto) return [];
  const { data, error } = await supabase.rpc('relatos_recentes', { p_horas: horas });
  if (error || !Array.isArray(data)) return [];
  return data as Relato[];
}

export function infoTipo(tipo: TipoRelato) {
  return TIPOS_RELATO.find((t) => t.id === tipo) ?? TIPOS_RELATO[0];
}

/** "Alagamento · água no joelho" */
export function textoRelato(r: Pick<Relato, 'tipo' | 'nivel_agua'>): string {
  const tipo = infoTipo(r.tipo).rotulo;
  const nivel = NIVEIS_AGUA.find((n) => n.id === r.nivel_agua);
  if (!nivel) return tipo;
  return nivel.id === 'dentro_de_casa'
    ? `${tipo} · água entrou em casa`
    : `${tipo} · água ${nivel.rotulo.toLowerCase()}`;
}

/** "agora", "há 12 min", "há 3 h" */
export function tempoDesde(iso: string, agora = Date.now()): string {
  const min = Math.max(0, Math.round((agora - Date.parse(iso)) / 60000));
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  return `há ${Math.round(min / 60)} h`;
}
