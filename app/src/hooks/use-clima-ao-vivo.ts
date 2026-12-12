import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  aplicarClimaAoMunicipio,
  atualizarClimaMunicipios,
  INTERVALO_CLIMA_MS,
  type ClimaPonto,
} from '@/services/clima';
import { type Municipio } from '@/services/risco';

type Estado = {
  climaPorCodigo: Map<number, ClimaPonto>;
  municipiosComClima: Municipio[];
  carregando: boolean;
  erro: string | null;
  recarregar: () => Promise<void>;
};

/**
 * Clima ao vivo no viewport: carga inicial via PluviAgro; a cada 20 min puxa de novo.
 * Open-Meteo só entra como fallback pontual dentro do serviço de clima.
 */
export function useClimaAoVivo(municipios: Municipio[], municipiosVisiveis: Municipio[] = []): Estado {
  const [climaPorCodigo, setClimaPorCodigo] = useState<Map<number, ClimaPonto>>(new Map());
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const climaRef = useRef(climaPorCodigo);
  const visiveisRef = useRef(municipiosVisiveis);
  const cargaInicialFeita = useRef(false);

  climaRef.current = climaPorCodigo;
  visiveisRef.current = municipiosVisiveis;

  const puxarViewport = useCallback(async (mostrarLoading: boolean) => {
    const alvo = visiveisRef.current;
    if (alvo.length === 0) return;

    if (mostrarLoading) {
      setCarregando(true);
      setErro(null);
    }
    try {
      const mesclado = await atualizarClimaMunicipios(alvo, climaRef.current);
      setClimaPorCodigo(mesclado);
      setErro(null);
      cargaInicialFeita.current = true;
    } catch (e) {
      if (climaRef.current.size === 0) {
        setErro(e instanceof Error ? e.message : 'Falha ao consultar o clima');
      }
    } finally {
      if (mostrarLoading) setCarregando(false);
    }
  }, []);

  // Carga inicial quando o mapa entrega o primeiro viewport.
  useEffect(() => {
    if (cargaInicialFeita.current || municipiosVisiveis.length === 0) return;
    const timer = setTimeout(() => {
      void puxarViewport(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [municipiosVisiveis, puxarViewport]);

  // Atualização periódica dos dados atuais (20 min).
  useEffect(() => {
    const intervalo = setInterval(() => {
      void puxarViewport(false);
    }, INTERVALO_CLIMA_MS);
    return () => clearInterval(intervalo);
  }, [puxarViewport]);

  const municipiosComClima = useMemo(
    () => municipios.map((m) => aplicarClimaAoMunicipio(m, climaPorCodigo.get(m.cod_ibge))),
    [municipios, climaPorCodigo],
  );

  const recarregar = useCallback(async () => {
    await puxarViewport(true);
  }, [puxarViewport]);

  return { climaPorCodigo, municipiosComClima, carregando, erro, recarregar };
}
