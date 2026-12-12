import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { AvisoModal } from '@/components/aviso-modal';
import { useRisco } from '@/context/risco-context';
import { useUsuario } from '@/context/usuario-context';
import {
  buscarAviso,
  guardarAviso,
  jaAvisado,
  lerAvisos,
  lerAvisosAtivos,
  marcaAviso,
  registrarMarca,
  salvarAvisosAtivos,
  type Aviso,
} from '@/services/avisos';
import { notificarEm, notificarLocal, ouvirNotificacoes, pedirPermissao, temPermissao } from '@/services/push';
import { cidadeEmComum, enviarSimulacao, garantirEscuta, ouvirSimulacao } from '@/services/simulacao';
import { municipioMaisProximo } from '@/services/usuario';

type Estado = {
  avisos: Aviso[];
  /** A pessoa ativou os avisos e o aparelho/navegador deu permissão. */
  ativos: boolean;
  ativar: () => Promise<boolean>;
  desativar: () => Promise<void>;
  abrir: (aviso: Aviso) => void;
  /** Busca e abre o aviso de uma cidade (ex.: demonstração). */
  abrirCidade: (codIbge: number) => Promise<boolean>;
  /**
   * Demonstração: gera um alerta simulado do local da pessoa, avisa na hora quem segue
   * essa cidade com o app aberto, e manda a notificação local em `segundos`.
   */
  testarAviso: (segundos?: number) => Promise<{ nome: string; enviado: boolean } | null>;
};

const AvisosContext = createContext<Estado | null>(null);
const PESO = { alerta: 0, atencao: 1 } as const;

/**
 * Monitora o local da pessoa e as cidades seguidas. Quando uma delas entra em atenção ou alerta,
 * busca o aviso (texto do Gemini + orientações fixas), guarda, mostra o pop-up no app e dispara a
 * notificação do sistema (celular ou navegador), uma vez por dia, cidade e nível.
 * Com o app fechado o aviso depende do push (development build), ainda não configurado.
 * A simulação do botão de teste também sai na hora para quem segue a cidade e está com o app aberto.
 */
export function AvisosProvider({ children }: { children: ReactNode }) {
  const { doc, seguidas, origem } = useRisco();
  const { usuario } = useUsuario();
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [ativos, setAtivos] = useState(false);
  const [fila, setFila] = useState<Aviso[]>([]);
  const processando = useRef(false);
  const avisosRef = useRef<Aviso[]>([]);
  const seguidasRef = useRef(seguidas);
  const usuarioRef = useRef(usuario);
  useEffect(() => {
    avisosRef.current = avisos;
  }, [avisos]);
  seguidasRef.current = seguidas;
  usuarioRef.current = usuario;

  // Simulação ao vivo: app aberto (pode estar em segundo plano), cadastrado e com cidade em comum.
  useEffect(() => {
    if (!usuario) return;
    let vivo = true;
    const parar = ouvirSimulacao((aviso, cidades) => {
      if (!vivo || !usuarioRef.current) return;
      if (!cidadeEmComum(aviso, cidades, seguidasRef.current)) return;
      void apresentarSimulacao(aviso, () => vivo, setAvisos, setFila, avisosRef);
    });
    const aoVoltar = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') garantirEscuta();
    });
    return () => {
      vivo = false;
      parar();
      aoVoltar.remove();
    };
  }, [usuario]);

  // Notificação do app: ao chegar com o app aberto, ou ao ser tocada, abre o aviso correspondente.
  useEffect(() => {
    const abrirPorDados = (dados: Record<string, unknown>) => {
      const chave = typeof dados.aviso === 'string' ? dados.aviso : null;
      const aviso = chave ? avisosRef.current.find((a) => chaveDe(a) === chave) : null;
      if (aviso) setFila((atual) => (atual.some((x) => chaveDe(x) === chave) ? atual : [aviso, ...atual]));
    };
    return ouvirNotificacoes(abrirPorDados, abrirPorDados);
  }, []);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const [lista, pref, perm] = await Promise.all([
        lerAvisos(),
        lerAvisosAtivos(),
        temPermissao().catch(() => false),
      ]);
      if (!vivo) return;
      setAvisos(lista);
      setAtivos(pref && perm);
    })();
    return () => {
      vivo = false;
    };
  }, []);

  // Cidades monitoradas: a do local cadastrado e as seguidas.
  const alvos = useMemo(() => {
    const mapa = new Map<number, 'local' | 'seguida'>();
    if (usuario && doc) {
      const cod = Number(usuario.municipio?.cod_ibge);
      if (cod) mapa.set(cod, 'local');
      else {
        const { municipio, distanciaKm } = municipioMaisProximo(usuario.lat, usuario.lon, doc.municipios);
        if (municipio && distanciaKm <= 60) mapa.set(municipio.cod_ibge, 'local');
      }
    }
    for (const c of seguidas) if (!mapa.has(c)) mapa.set(c, 'seguida');
    return mapa;
  }, [usuario, doc, seguidas]);

  useEffect(() => {
    if (!doc || !alvos.size || processando.current || origem === 'cache') return;
    processando.current = true;
    (async () => {
      try {
        const emRisco = doc.municipios
          .filter((m) => alvos.has(m.cod_ibge) && (m.nivel === 'alerta' || m.nivel === 'atencao'))
          .sort((a, b) => PESO[a.nivel as 'alerta' | 'atencao'] - PESO[b.nivel as 'alerta' | 'atencao']);
        const novos: Aviso[] = [];
        for (const m of emRisco) {
          const marca = marcaAviso(m.cod_ibge, m.nivel);
          if (await jaAvisado(marca)) continue;
          const aviso = await buscarAviso(m.cod_ibge);
          if (!aviso) continue;
          const completo: Aviso = { ...aviso, recebido_em: new Date().toISOString(), motivo: alvos.get(m.cod_ibge) };
          await registrarMarca(marca);
          setAvisos(await guardarAviso(completo));
          if (ativos)
            await notificarEm(completo.titulo, completo.mensagem, 1, { aviso: chaveDe(completo) }).catch(
              () => undefined,
            );
          novos.push(completo);
        }
        if (novos.length) setFila((atual) => [...atual, ...novos]);
      } finally {
        processando.current = false;
      }
    })();
  }, [doc, alvos, ativos, origem]);

  const ativar = useCallback(async () => {
    const ok = await pedirPermissao().catch(() => false);
    await salvarAvisosAtivos(ok);
    setAtivos(ok);
    return ok;
  }, []);

  const desativar = useCallback(async () => {
    await salvarAvisosAtivos(false);
    setAtivos(false);
  }, []);

  const abrir = useCallback((aviso: Aviso) => setFila((atual) => [aviso, ...atual]), []);

  const abrirCidade = useCallback(async (codIbge: number) => {
    const aviso = await buscarAviso(codIbge);
    if (!aviso) return false;
    setFila((atual) => [{ ...aviso, recebido_em: new Date().toISOString() }, ...atual]);
    return true;
  }, []);

  const testarAviso = useCallback(
    async (segundos = 5) => {
      const codLocal = [...alvos.entries()].find(([, motivo]) => motivo === 'local')?.[0];
      if (!codLocal) return null;
      const aviso = await buscarAviso(codLocal, true);
      if (!aviso) return null;
      const completo: Aviso = { ...aviso, recebido_em: new Date().toISOString(), motivo: 'local', simulado: true };
      setAvisos(await guardarAviso(completo));
      avisosRef.current = [completo, ...avisosRef.current];
      const enviado = await enviarSimulacao(completo, seguidasRef.current);
      await notificarEm(completo.titulo, completo.mensagem, segundos, { aviso: chaveDe(completo) }).catch(
        () => undefined,
      );
      // Sem notificação do sistema (web ou permissão negada): abre o pop-up quando ela "chegaria".
      // Com notificação, o pop-up abre ao chegar (app aberto) ou ao tocar nela.
      if (Platform.OS === 'web' || !(await temPermissao())) {
        setTimeout(() => setFila((atual) => [completo, ...atual]), segundos * 1000);
      }
      return { nome: completo.nome, enviado };
    },
    [alvos],
  );

  const valor = useMemo(
    () => ({ avisos, ativos, ativar, desativar, abrir, abrirCidade, testarAviso }),
    [avisos, ativos, ativar, desativar, abrir, abrirCidade, testarAviso],
  );

  return (
    <AvisosContext.Provider value={valor}>
      {children}
      <AvisoModal aviso={fila[0] ?? null} onFechar={() => setFila((atual) => atual.slice(1))} />
    </AvisosContext.Provider>
  );
}

export function useAvisos(): Estado {
  const ctx = useContext(AvisosContext);
  if (!ctx) throw new Error('useAvisos precisa estar dentro de <AvisosProvider>');
  return ctx;
}

/** Identifica um aviso recebido (cidade, nível e horário). */
function chaveDe(a: Aviso): string {
  return `${a.cod_ibge}|${a.nivel}|${a.recebido_em ?? ''}`;
}

/** Abre o alarme da simulação que chegou de outro aparelho. */
async function apresentarSimulacao(
  aviso: Aviso,
  continua: () => boolean,
  setAvisos: (avisos: Aviso[]) => void,
  setFila: (atualizar: (atual: Aviso[]) => Aviso[]) => void,
  avisosRef: { current: Aviso[] },
) {
  const completo: Aviso = { ...aviso, recebido_em: new Date().toISOString(), motivo: 'seguida', simulado: true };
  try {
    const lista = await guardarAviso(completo);
    if (!continua()) return;
    setAvisos(lista);
    avisosRef.current = lista;
  } catch {
    // O alarme abre mesmo se a lista local não gravar.
  }
  if (!continua()) return;
  setFila((atual) => [completo, ...atual]);
  await notificarLocal(completo.titulo, completo.mensagem).catch(() => undefined);
}
