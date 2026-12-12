import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { carregarRisco, type Municipio, type Origem, type RiscoDoc } from '@/services/risco';
import { obterTokenPush } from '@/services/push';
import { lerSeguidas, salvarSeguidas, sincronizar } from '@/services/seguidas';

type Estado = {
  doc: RiscoDoc | null;
  origem: Origem | null;
  carregando: boolean;
  erro: string | null;
  porCodigo: Map<number, Municipio>;
  seguidas: number[];
  recarregar: () => Promise<void>;
  alternarSeguir: (codIbge: number) => Promise<void>;
};

const RiscoContext = createContext<Estado | null>(null);
/** Atualiza o risco sozinho enquanto o app está aberto (os avisos dependem disso). */
const INTERVALO_RISCO_MS = 10 * 60_000;

export function RiscoProvider({ children }: { children: ReactNode }) {
  const [doc, setDoc] = useState<RiscoDoc | null>(null);
  const [origem, setOrigem] = useState<Origem | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [seguidas, setSeguidas] = useState<number[]>([]);

  // Busca os dados; só mexe no estado depois do primeiro await
  const carregar = useCallback(async () => {
    try {
      const [{ doc: novo, origem: de }, minhas] = await Promise.all([carregarRisco(), lerSeguidas()]);
      setDoc(novo);
      setOrigem(de);
      setSeguidas(minhas);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao carregar os dados');
    } finally {
      setCarregando(false);
    }
  }, []);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    await carregar();
  }, [carregar]);

  // Primeira carga ao abrir o app (o estado só muda no retorno da promessa)
  useEffect(() => {
    const t = setTimeout(() => {
      carregar();
    }, 0);
    // Avisos são do AvisosProvider; aqui só mantemos o risco atualizado (a cada 10 min e ao voltar ao app).
    const id = setInterval(() => carregar(), INTERVALO_RISCO_MS);
    const sub = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') carregar();
    });
    return () => {
      clearTimeout(t);
      clearInterval(id);
      sub.remove();
    };
  }, [carregar]);

  const alternarSeguir = useCallback(
    async (codIbge: number) => {
      const seguindo = seguidas.includes(codIbge);
      const nova = seguindo ? seguidas.filter((c) => c !== codIbge) : [...seguidas, codIbge];
      setSeguidas(nova);
      await salvarSeguidas(nova);
      try {
        const token = await obterTokenPush();
        await sincronizar(seguindo ? 'deixar' : 'seguir', codIbge, token);
      } catch {
        // sem rede ou API fora do ar: a cidade continua seguida no aparelho
      }
    },
    [seguidas],
  );

  const porCodigo = useMemo(() => new Map((doc?.municipios ?? []).map((m) => [m.cod_ibge, m])), [doc]);

  const valor = useMemo(
    () => ({ doc, origem, carregando, erro, porCodigo, seguidas, recarregar, alternarSeguir }),
    [doc, origem, carregando, erro, porCodigo, seguidas, recarregar, alternarSeguir],
  );
  return <RiscoContext.Provider value={valor}>{children}</RiscoContext.Provider>;
}

export function useRisco(): Estado {
  const ctx = useContext(RiscoContext);
  if (!ctx) throw new Error('useRisco precisa estar dentro de <RiscoProvider>');
  return ctx;
}
