/**
 * Nuvens de tempestade por satélite: canal infravermelho limpo (banda 13) do GOES-East, via NASA GIBS.
 * Cobre o Brasil inteiro (inclusive onde não há radar), nova imagem a cada 10 min, ~40 min de atraso.
 * Gratuito e sem chave. Só a web usa: a imagem é filtrada pixel a pixel no navegador.
 */
export const URL_NUVENS =
  'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_Band13_Clean_Infrared/default/default/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png';
export const NUVENS_ZOOM_NATIVO_MAX = 6;
export const INTERVALO_NUVENS_MS = 10 * 60_000;
export const ATRIBUICAO_NUVENS = 'Nuvens: GOES-East (NOAA) via <a href="https://www.earthdata.nasa.gov/gibs" target="_blank">NASA GIBS</a>';

/**
 * Na paleta da NASA, cinza = chão ou nuvem rasa/quente; colorido = topo de nuvem frio (convecção,
 * onde costuma chover). Mantém só o colorido, repintado em branco translúcido e, nos topos mais
 * frios (amarelo/vermelho na paleta), em lilás — para não confundir com o azul do radar.
 */
export function filtrarNuvens(pixels: Uint8ClampedArray): void {
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const saturacao = Math.max(r, g, b) - Math.min(r, g, b);
    if (saturacao < 35) {
      pixels[i + 3] = 0;
      continue;
    }
    const forte = r > 170 && b < 120; // amarelo / laranja / vermelho = topos mais frios
    const alfa = Math.min(1, (saturacao - 35) / 50);
    if (forte) {
      pixels[i] = 196;
      pixels[i + 1] = 181;
      pixels[i + 2] = 253;
      pixels[i + 3] = Math.round(215 * alfa);
    } else {
      pixels[i] = 241;
      pixels[i + 1] = 245;
      pixels[i + 2] = 249;
      pixels[i + 3] = Math.round(125 * alfa);
    }
  }
}
