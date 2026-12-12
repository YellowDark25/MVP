import { useCallback, useEffect, useState } from 'react';

import { buscarQuadrosRadar, INTERVALO_RADAR_MS, type QuadroRadar } from '@/services/radar-chuva';

/** Tempo de cada quadro na animação. */
const PASSO_ANIMACAO_MS = 550;
/** Pausa no quadro mais recente antes de recomeçar a volta. */
const PAUSA_NO_FIM_MS = 1800;

/**
 * Quadros do radar de chuva (últimas ~2 h, atualizados a cada 5 min) e a animação.
 * Parado: mostra sempre o quadro mais recente. Tocando: percorre do mais antigo ao mais recente, em loop.
 * Se uma atualização falhar, mantém os últimos quadros bons.
 */
export function useRadarChuva() {
  const [quadros, setQuadros] = useState<QuadroRadar[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [tocando, setTocando] = useState(false);
  const [posicao, setPosicao] = useState(0);

  useEffect(() => {
    let ativo = true;
    const atualizar = async () => {
      try {
        const lista = await buscarQuadrosRadar();
        if (!ativo) return;
        if (lista.length) {
          setQuadros((atuais) => (mesmosQuadros(atuais, lista) ? atuais : lista));
          setErro(null);
        } else {
          setErro('Radar sem imagens no momento');
        }
      } catch (causa) {
        if (ativo) setErro(causa instanceof Error ? causa.message : 'Radar indisponível');
      }
    };
    atualizar();
    const id = setInterval(atualizar, INTERVALO_RADAR_MS);
    return () => {
      ativo = false;
      clearInterval(id);
    };
  }, []);

  const total = quadros.length;
  const indice = tocando ? Math.min(posicao, Math.max(0, total - 1)) : total - 1;

  useEffect(() => {
    if (!tocando || total < 2) return;
    const noFim = indice >= total - 1;
    const id = setTimeout(() => setPosicao(noFim ? 0 : indice + 1), noFim ? PAUSA_NO_FIM_MS : PASSO_ANIMACAO_MS);
    return () => clearTimeout(id);
  }, [tocando, indice, total]);

  const alternar = useCallback(() => {
    setTocando((agora) => {
      if (!agora) setPosicao(0);
      return !agora;
    });
  }, []);

  return {
    /** Todos os quadros, do mais antigo para o mais recente. */
    quadros,
    /** Quadro que deve aparecer no mapa agora. */
    quadro: total ? quadros[indice] : null,
    indice,
    tocando,
    alternar,
    erro,
  };
}

export type EstadoRadar = ReturnType<typeof useRadarChuva>;

function mesmosQuadros(a: QuadroRadar[], b: QuadroRadar[]): boolean {
  return a.length === b.length && a.every((q, i) => q.urlTemplate === b[i].urlTemplate);
}
