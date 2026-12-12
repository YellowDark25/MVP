/**
 * Orientações de proteção FIXAS, conferidas a partir das recomendações padrão da Defesa Civil.
 * A IA não escreve estas instruções: só escolhemos quais blocos mostrar pelo histórico da cidade.
 */
export type Orientacoes = {
  riscos: string[];
  preparar: string[];
  se_nao_conseguir_sair: string[];
  sinais_deslizamento: string[];
  ajuda: { nome: string; telefone: string }[];
};

export const AJUDA = [
  { nome: "Defesa Civil", telefone: "199" },
  { nome: "Bombeiros", telefone: "193" },
  { nome: "SAMU", telefone: "192" },
];

const RISCO_INUNDACAO = "Rios e córregos podem transbordar e a água pode invadir ruas e casas em áreas baixas.";
const RISCO_ALAGAMENTO = "Ruas podem alagar rapidamente, com bueiros transbordando e falta de energia.";
const RISCO_ENXURRADA = "Enxurradas podem se formar em minutos, com correnteza forte em ruas, valas e encostas.";
const RISCO_DESLIZAMENTO = "Com o solo encharcado, morros e barrancos podem deslizar.";

const PREPARAR_BASE = [
  "Separe documentos, remédios, água, lanterna e carregador de celular num saco plástico fechado.",
  "Combine com a família um ponto de encontro em local alto e seguro e quem busca crianças e idosos.",
  "Tire da parte baixa da casa objetos de valor, eletrônicos e produtos de limpeza ou químicos.",
  "Deixe o celular carregado e receba os alertas oficiais: envie seu CEP por SMS para 40199 (gratuito).",
  "Se a Defesa Civil mandar sair, saia: não espere a água chegar.",
];
const PREPARAR_ENCOSTA = "Se você mora em encosta ou perto de barranco, saia ao primeiro sinal de deslizamento e vá para um local seguro.";
const PREPARAR_RIO = "Se você mora perto de rio ou córrego, acompanhe o nível da água e já deixe pronto o caminho de saída.";

const SE_NAO_CONSEGUIR_SAIR = [
  "Desligue a energia no quadro de luz e feche o registro do gás, se for seguro chegar até eles.",
  "Vá para o ponto mais alto da casa (andar de cima ou laje). Nunca fique em porão ou subsolo.",
  "Não entre na água: 15 cm de correnteza já derrubam uma pessoa e 30 cm podem arrastar um carro.",
  "Não encoste em fios ou postes e fique longe de águas que possam estar eletrificadas.",
  "Sinalize onde você está (lanterna, pano claro na janela) e ligue 193 informando o endereço e quantas pessoas estão com você.",
];
const SE_NAO_SAIR_ENCOSTA = "Em risco de deslizamento, fique no cômodo mais afastado do barranco e chame ajuda pelo 193.";

const SINAIS_DESLIZAMENTO = [
  "Rachaduras novas em paredes, no chão ou no terreno.",
  "Portas e janelas emperrando de repente.",
  "Árvores, postes ou muros inclinando.",
  "Água barrenta minando do morro ou estalos e barulho de terra.",
];

/** Escolhe os blocos pelo tipo de desastre que a cidade já teve no Atlas. */
export function orientacoesPara(tipos: string[]): Orientacoes {
  const tem = (t: string) => tipos.includes(t);
  const deslizamento = tem("Movimento de Massa");
  const riscos: string[] = [];
  if (tem("Inundações") || !tipos.length) riscos.push(RISCO_INUNDACAO);
  if (tem("Alagamentos") || tem("Chuvas Intensas")) riscos.push(RISCO_ALAGAMENTO);
  if (tem("Enxurradas")) riscos.push(RISCO_ENXURRADA);
  if (deslizamento) riscos.push(RISCO_DESLIZAMENTO);
  if (!riscos.length) riscos.push(RISCO_ALAGAMENTO);

  const preparar = [...PREPARAR_BASE];
  if (tem("Inundações") || tem("Enxurradas")) preparar.splice(2, 0, PREPARAR_RIO);
  if (deslizamento) preparar.splice(2, 0, PREPARAR_ENCOSTA);

  return {
    riscos,
    preparar,
    se_nao_conseguir_sair: deslizamento ? [...SE_NAO_CONSEGUIR_SAIR, SE_NAO_SAIR_ENCOSTA] : SE_NAO_CONSEGUIR_SAIR,
    sinais_deslizamento: deslizamento ? SINAIS_DESLIZAMENTO : [],
    ajuda: AJUDA,
  };
}
