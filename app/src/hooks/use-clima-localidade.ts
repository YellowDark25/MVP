import { useCallback, useEffect, useState } from 'react';

import { buscarClimaLocalidade, INTERVALO_CLIMA_MS, type ClimaLocalidade } from '@/services/clima';

type Estado = {
  clima: ClimaLocalidade | null;
  carregando: boolean;
  erro: string | null;
  recarregar: () => Promise<void>;
};

/** Condições Open-Meteo no ponto do endereço cadastrado (lat/lon). */
export function useClimaLocalidade(lat: number | null, lon: number | null): Estado {
  const [clima, setClima] = useState<ClimaLocalidade | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (lat == null || lon == null) {
      setClima(null);
      setErro(null);
      return;
    }
    setCarregando(true);
    setErro(null);
    try {
      setClima(await buscarClimaLocalidade(lat, lon));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao consultar o clima local');
    } finally {
      setCarregando(false);
    }
  }, [lat, lon]);

  useEffect(() => {
    const timer = setTimeout(() => {
      carregar();
    }, 0);
    return () => clearTimeout(timer);
  }, [carregar]);

  useEffect(() => {
    if (lat == null || lon == null) return;
    const id = setInterval(() => {
      carregar();
    }, INTERVALO_CLIMA_MS);
    return () => clearInterval(id);
  }, [carregar, lat, lon]);

  return { clima, carregando, erro, recarregar: carregar };
}
