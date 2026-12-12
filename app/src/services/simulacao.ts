import type { RealtimeChannel } from '@supabase/supabase-js';

import type { Aviso } from '@/services/avisos';
import { supabase, supabasePronto } from '@/services/supabase';

/**
 * Simulação ao vivo pelo canal público do Realtime.
 * O app não tem sessão do Supabase Auth, então o canal não pode ser privado.
 * Só recebe quem está com o app aberto: fechou, a conexão cai e o aviso não chega.
 */
const TOPICO = 'simulacao-alerta';
const EVENTO = 'disparo';
const ORIGEM = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

type Pacote = { aviso: Aviso; origem: string; cidades: number[] };
type Ouvinte = (aviso: Aviso, cidades: number[]) => void;

let canal: RealtimeChannel | null = null;
let assinatura: 'nao' | 'pedindo' | 'ok' = 'nao';
let pronto: Promise<boolean> | null = null;
let jaTentou = false;
const ouvintes = new Set<Ouvinte>();

/** Há cidade em comum: a do alerta ou alguma que quem enviou também segue. */
export function cidadeEmComum(aviso: Aviso, cidades: number[], seguidas: number[]): boolean {
  const minhas = new Set(seguidas.map((cod) => Number(cod)));
  const anuncio = (cidades.length ? cidades : [aviso.cod_ibge]).map((cod) => Number(cod));
  return anuncio.some((cod) => minhas.has(cod));
}

export function ouvirSimulacao(ouvinte: Ouvinte): () => void {
  const atual = garantirCanal();
  ouvintes.add(ouvinte);
  if (atual) void assinar(atual);
  return () => {
    ouvintes.delete(ouvinte);
  };
}

/** Reabre a escuta se a conexão caiu enquanto o app estava em segundo plano. */
export function garantirEscuta() {
  if (assinatura === 'ok' || !ouvintes.size) return;
  const atual = canalParaUsar();
  if (atual) void assinar(atual);
}

/**
 * Manda o aviso para os outros apps conectados.
 * `seguidas` entra no pacote: quem segue a mesma cidade também recebe,
 * mesmo que o endereço de quem enviou seja outra cidade.
 */
export async function enviarSimulacao(aviso: Aviso, seguidas: number[]): Promise<boolean> {
  const atual = canalParaUsar();
  if (!atual) return false;
  const pacote: Pacote = { aviso, origem: ORIGEM, cidades: cidadesDoPacote(aviso, seguidas) };
  if (await assinar(atual)) {
    const status = await atual.send({ type: 'broadcast', event: EVENTO, payload: pacote });
    if (status === 'ok') return true;
  }
  try {
    const resp = await atual.httpSend(EVENTO, pacote);
    return resp.success;
  } catch {
    return false;
  }
}

function cidadesDoPacote(aviso: Aviso, seguidas: number[]): number[] {
  const codigos = [aviso.cod_ibge, ...seguidas].map(codigoIbge).filter((cod): cod is number => cod !== null);
  return [...new Set(codigos)];
}

function garantirCanal(): RealtimeChannel | null {
  if (!supabasePronto) return null;
  if (canal) return canal;
  canal = supabase.channel(TOPICO, {
    config: { private: false, broadcast: { self: false, ack: true } },
  });
  canal.on('broadcast', { event: EVENTO }, ({ payload }) => entregar(payload));
  return canal;
}

function canalParaUsar(): RealtimeChannel | null {
  if (jaTentou && assinatura === 'nao' && !pronto) return recriarCanal();
  return garantirCanal();
}

function recriarCanal(): RealtimeChannel | null {
  if (canal) void supabase.removeChannel(canal);
  canal = null;
  assinatura = 'nao';
  pronto = null;
  return garantirCanal();
}

function assinar(atual: RealtimeChannel): Promise<boolean> {
  if (assinatura === 'ok' && canal === atual) return Promise.resolve(true);
  if (pronto && assinatura === 'pedindo' && canal === atual) return pronto;
  assinatura = 'pedindo';
  jaTentou = true;
  const este = atual;
  pronto = new Promise((resolve) => {
    let resolvido = false;
    const limite = setTimeout(() => {
      if (resolvido || canal !== este) return;
      resolvido = true;
      assinatura = 'nao';
      pronto = null;
      resolve(false);
    }, 8000);
    este.subscribe((status) => {
      if (canal !== este) return;
      if (status === 'SUBSCRIBED') {
        clearTimeout(limite);
        assinatura = 'ok';
        if (!resolvido) {
          resolvido = true;
          resolve(true);
        }
        return;
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        clearTimeout(limite);
        assinatura = 'nao';
        pronto = null;
        if (!resolvido) {
          resolvido = true;
          resolve(false);
        }
      }
    });
  });
  return pronto;
}

function entregar(payload: unknown) {
  const pacote = payload as Pacote | undefined;
  if (!pacote || pacote.origem === ORIGEM || !avisoSimulado(pacote.aviso)) return;
  const cidades = Array.isArray(pacote.cidades) ? pacote.cidades.map(codigoIbge).filter((cod): cod is number => cod !== null) : [];
  for (const ouvir of ouvintes) ouvir(pacote.aviso, cidades);
}

function avisoSimulado(aviso: unknown): aviso is Aviso {
  if (!aviso || typeof aviso !== 'object') return false;
  const candidato = aviso as Aviso;
  return (
    candidato.simulado === true &&
    codigoIbge(candidato.cod_ibge) !== null &&
    (candidato.nivel === 'alerta' || candidato.nivel === 'atencao') &&
    typeof candidato.titulo === 'string' &&
    typeof candidato.mensagem === 'string' &&
    typeof candidato.nome === 'string'
  );
}

function codigoIbge(valor: unknown): number | null {
  const cod = Number(valor);
  if (!Number.isInteger(cod) || cod < 1000000 || cod > 5399999) return null;
  return cod;
}
