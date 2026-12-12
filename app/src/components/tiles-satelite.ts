/** Imagem de satélite da Esri. Sem chave. A ordem do mosaico é z/y/x. */
export const URL_SATELITE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

/** Nomes de cidades e fronteiras, feitos para ficar por cima do satélite. */
export const URL_NOMES =
  'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places_Alternate/MapServer/tile/{z}/{y}/{x}';

export const ATRIBUICAO_SATELITE =
  'Imagens &copy; <a href="https://www.esri.com/">Esri</a>, Maxar, Earthstar Geographics';
