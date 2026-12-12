import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { carregarRisco, type Municipio, type Origem, type RiscoDoc } from '@/services/risco';
import { notificarLocal, obterTokenPush } from '@/services/push';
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
const CHAVE_ULTIMO_AVISO = 'ultimo_aviso_local';

/** Se uma cidade seguida está em alerta, avisa uma vez por atualização do risco.json. */
async function avisarSeguidasEmAlerta(doc: RiscoDoc, seguidas: number[]) {
  const emAlerta = doc.municipios.filter((m) => m.nivel === 'alerta' && seguidas.includes(m.cod_ibge));
  if (emAlerta.length === 0) return;
  const marca = `${doc.atualizado_em}|${emAlerta.map((m) => m.cod_ibge).join(',')}`;
  if ((await AsyncStorage.getItem(CHAVE_ULTIMO_AVISO)) === marca) return;
  await AsyncStorage.setItem(CHAVE_ULTIMO_AVISO, marca);
  const nomes = emAlerta.map((m) => m.nome).join(', ');
  await notificarLocal(`Alerta de chuva: ${nomes}`, 'Chuva prevista para as próximas 48 h acima do limite. Acompanhe a Defesa Civil (199).');
}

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
      await avisarSeguidasEmAlerta(novo, minhas);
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
    return () => clearTimeout(t);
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
      if (!seguindo && doc) await avisarSeguidasEmAlerta(doc, nova);
    },
    [seguidas, doc],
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
