import { useEffect, useState } from 'react';

import { aoEnviarRelato, buscarRelatosRecentes, type Relato } from '@/services/relatos';

const INTERVALO_MS = 3 * 60 * 1000;

/** Relatos da população nas últimas 24 h; atualiza a cada 3 min e logo após um envio deste aparelho. */
export function useRelatos(): Relato[] {
  const [relatos, setRelatos] = useState<Relato[]>([]);

  useEffect(() => {
    let ativo = true;
    const carregar = () => {
      buscarRelatosRecentes(24)
        .then((lista) => ativo && setRelatos(lista))
        .catch(() => undefined);
    };
    carregar();
    const id = setInterval(carregar, INTERVALO_MS);
    const parar = aoEnviarRelato(carregar);
    return () => {
      ativo = false;
      clearInterval(id);
      parar();
    };
  }, []);

  return relatos;
}
