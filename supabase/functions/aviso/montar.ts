/** Dados do aviso de uma cidade, pedido ao Gemini e texto por regras (funções puras). */
import { orientacoesPara, type Orientacoes } from "./orientacoes.ts";

export type Nivel = "baixo" | "atencao" | "alerta" | null;
export type MunicipioDoc = {
  cod_ibge: number;
  nome: string;
  uf: string;
  chuva_obs_mm: number | null;
  chuva_prev_48h_mm: number | null;
  chuva_total_mm: number | null;
  limiar_atencao_mm: number | null;
  limiar_alerta_mm: number | null;
  nivel: Nivel;
};
type HistMun = {
  total: number;
  ultimos_10_anos: number;
  por_tipo: Record<string, number>;
  ultimo: { data: string; tipo: string } | null;
  mortos: number;
  desabrigados_desalojados: number;
};
export type Historico = {
  municipios: Record<string, HistMun>;
  chance_historica?: Record<string, { atencao: number; alerta: number }>;
};

const REGIAO_DA_UF: Record<string, string> = {
  AC: "N", AP: "N", AM: "N", PA: "N", RO: "N", RR: "N", TO: "N",
  AL: "NE", BA: "NE", CE: "NE", MA: "NE", PB: "NE", PE: "NE", PI: "NE", RN: "NE", SE: "NE",
  DF: "CO", GO: "CO", MT: "CO", MS: "CO",
  ES: "SE", MG: "SE", RJ: "SE", SP: "SE",
  PR: "S", SC: "S", RS: "S",
};
const NOME_REGIAO: Record<string, string> = { S: "Sul", SE: "Sudeste", CO: "Centro-Oeste", NE: "Nordeste", N: "Norte" };

export type Texto = { titulo: string; mensagem: string; resumo: string };

export function montarAviso(m: MunicipioDoc, hist: Historico) {
  const h = hist.municipios[String(m.cod_ibge)];
  const tipos = Object.entries(h?.por_tipo ?? {}).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  const regiao = REGIAO_DA_UF[m.uf] ?? "S";
  const nivel = m.nivel === "alerta" ? "alerta" : "atencao";
  const pct = hist.chance_historica?.[regiao]?.[nivel] ?? null;
  const chance = {
    pct,
    texto: pct == null
      ? "Sem histórico suficiente para estimar a chance nesta região."
      : `Em dias com chuva assim, ${pct.toLocaleString("pt-BR")}% tiveram desastre registrado no ${NOME_REGIAO[regiao]} em até 2 dias (Atlas, 2020–2025).`,
  };
  const orientacoes: Orientacoes = orientacoesPara(tipos);
  const dados = {
    cidade: `${m.nome}/${m.uf}`,
    nivel,
    chuva_ultimos_3_dias_mm: arred(m.chuva_obs_mm),
    chuva_prevista_48h_mm: arred(m.chuva_prev_48h_mm),
    chuva_total_5_dias_mm: arred(m.chuva_total_mm),
    limite_atencao_mm: arred(m.limiar_atencao_mm),
    limite_alerta_mm: arred(m.limiar_alerta_mm),
    chance_historica_pct: pct,
    desastres_por_chuva_no_atlas: h?.total ?? 0,
    desastres_ultimos_10_anos: h?.ultimos_10_anos ?? 0,
    tipos_mais_comuns: tipos.slice(0, 3),
    ultimo_desastre: h?.ultimo ? `${h.ultimo.tipo} em ${h.ultimo.data.slice(0, 7)}` : null,
    pessoas_desabrigadas_ou_desalojadas_no_historico: h?.desabrigados_desalojados ?? 0,
    riscos_esperados: orientacoes.riscos,
  };
  return { dados, chance, orientacoes, historico: h ?? null, tipos };
}

export type DadosAviso = ReturnType<typeof montarAviso>["dados"];

export function promptAviso(dados: DadosAviso, simulado = false) {
  const sistema = [
    "Você escreve avisos curtos de risco de desastre por chuva para moradores de uma cidade brasileira.",
    "Regras:",
    "- Português do Brasil, tom sério, calmo e direto. Fale com a pessoa ('você').",
    "- Use SOMENTE os números e fatos dos dados. Não invente valores, horários, bairros nem previsões.",
    "- 'alerta' = chuva acima do limite de alerta da cidade (risco alto); 'atencao' = acima do normal (fique atento).",
    "- A chance histórica é uma frequência do passado, não uma certeza: diga 'em dias assim, X% tiveram desastre'.",
    "- NÃO escreva instruções de segurança: elas são mostradas à parte. Só descreva a situação e o risco.",
    "- titulo: até 60 caracteres, com o nível e a cidade (ex.: 'Alerta de chuva forte em Lages/SC').",
    "- mensagem: até 150 caracteres, para a notificação do celular: o risco e o que a pessoa deve fazer agora em uma frase (ex.: abrir o app para ver como se preparar).",
    "- resumo: 2 ou 3 frases: chuva medida e prevista contra o limite, os riscos esperados e o histórico de desastres da cidade.",
    '- Responda só com JSON: {"titulo": string, "mensagem": string, "resumo": string}',
    ...(simulado ? ["- Estes dados são de um TESTE de demonstração; escreva o aviso normalmente, como se fosse real (o app marca como simulação)."] : []),
  ].join("\n");
  return { sistema, usuario: `Dados (JSON):\n${JSON.stringify(dados)}` };
}

export function validarTexto(x: unknown): Texto | null {
  if (!x || typeof x !== "object") return null;
  const t = x as Record<string, unknown>;
  if (typeof t.titulo !== "string" || typeof t.mensagem !== "string" || typeof t.resumo !== "string") return null;
  return { titulo: t.titulo.slice(0, 80), mensagem: t.mensagem.slice(0, 200), resumo: t.resumo };
}

export function textoPorRegras(d: DadosAviso): Texto {
  const alerta = d.nivel === "alerta";
  const titulo = `${alerta ? "Alerta de chuva forte" : "Atenção para chuva"} em ${d.cidade}`;
  const mensagem = alerta
    ? `Chuva acima do limite de alerta em ${d.cidade}. Abra o app e veja como se preparar.`
    : `Chuva acima do normal em ${d.cidade} nas próximas 48 h. Fique atento e veja como se preparar.`;
  const historico = d.desastres_ultimos_10_anos
    ? ` A cidade registrou ${d.desastres_ultimos_10_anos} ${d.desastres_ultimos_10_anos === 1 ? "desastre" : "desastres"} por chuva nos últimos 10 anos, segundo o Atlas.`
    : "";
  const resumo = `Foram ${d.chuva_ultimos_3_dias_mm ?? "—"} mm nos últimos 3 dias e a previsão é de mais ${d.chuva_prevista_48h_mm ?? "—"} mm em 48 h, ` +
    `somando ${d.chuva_total_5_dias_mm ?? "—"} mm contra o limite de ${alerta ? d.limite_alerta_mm : d.limite_atencao_mm} mm de ${alerta ? "alerta" : "atenção"}.${historico}`;
  return { titulo, mensagem, resumo };
}

function arred(v: number | null): number | null {
  return v == null ? null : Math.round(v);
}
