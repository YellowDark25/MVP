/** Monta os dados, o pedido ao Gemini e o boletim por regras (funções puras, testáveis sem rede). */

export type Nivel = "baixo" | "atencao" | "alerta" | null;
export type MunicipioDoc = {
  cod_ibge: number;
  nome: string;
  uf: string;
  chuva_obs_mm: number | null;
  chuva_prev_48h_mm: number | null;
  chuva_total_mm: number | null;
  limiar_alerta_mm: number | null;
  nivel: Nivel;
};
export type Doc = {
  atualizado_em: string;
  referencia: string | null;
  resumo: { baixo: number; atencao: number; alerta: number };
  municipios: MunicipioDoc[];
};
type HistMun = { total: number; ultimos_10_anos: number; ultimo: { data: string; tipo: string } | null };
type Historico = {
  periodo: string;
  por_uf: Record<string, { total: number; ultimos_10_anos: number; mortos: number }>;
  municipios: Record<string, HistMun>;
};

export type Boletim = {
  titulo: string;
  resumo: string;
  estados: { uf: string; situacao: "alerta" | "atencao" | "tranquilo"; texto: string }[];
  recomendacoes: string[];
};

const UFS = ["RS", "SC", "PR"] as const;
const NOME_UF: Record<string, string> = { PR: "Paraná", SC: "Santa Catarina", RS: "Rio Grande do Sul" };
const DE_UF: Record<string, string> = { PR: "do Paraná", SC: "de Santa Catarina", RS: "do Rio Grande do Sul" };
const MAX_CIDADES = 6;

export function montarDados(doc: Doc, hist: Historico) {
  const estados = UFS.map((uf) => {
    const daUf = doc.municipios.filter((m) => m.uf === uf);
    const emRisco = daUf
      .filter((m) => m.nivel === "alerta" || m.nivel === "atencao")
      .sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "alerta" ? -1 : 1) || (b.chuva_total_mm ?? 0) - (a.chuva_total_mm ?? 0));
    const cidades = emRisco.slice(0, MAX_CIDADES).map((m) => {
      const h = hist.municipios[String(m.cod_ibge)];
      return {
        nome: m.nome,
        nivel: m.nivel,
        chuva_5_dias_mm: arred(m.chuva_total_mm),
        chuva_prevista_48h_mm: arred(m.chuva_prev_48h_mm),
        limite_alerta_mm: arred(m.limiar_alerta_mm),
        desastres_por_chuva_no_atlas: h?.total ?? 0,
        desastres_ultimos_10_anos: h?.ultimos_10_anos ?? 0,
        ultimo_desastre: h?.ultimo ? `${h.ultimo.tipo} em ${h.ultimo.data.slice(0, 7)}` : null,
      };
    });
    const alerta = daUf.filter((m) => m.nivel === "alerta").length;
    const atencao = daUf.filter((m) => m.nivel === "atencao").length;
    const comHistoricoForte = emRisco.filter((m) => (hist.municipios[String(m.cod_ibge)]?.ultimos_10_anos ?? 0) >= 5).length;
    return {
      uf,
      estado: NOME_UF[uf],
      municipios_monitorados: daUf.length,
      em_alerta: alerta,
      em_atencao: atencao,
      em_risco_com_5_ou_mais_desastres_em_10_anos: comHistoricoForte,
      principais_cidades: cidades,
      historico_estado_atlas: hist.por_uf[uf] ?? null,
    };
  });
  const emRiscoTotal = doc.resumo.alerta + doc.resumo.atencao;
  return {
    atualizado_em: doc.atualizado_em,
    /** Data da simulação já em DD/MM/AAAA, ou null quando é previsão de verdade. */
    simulacao_de: doc.referencia ? dataBr(doc.referencia) : null,
    resumo_geral: doc.resumo,
    total_monitorado: doc.municipios.length,
    em_risco_total: emRiscoTotal,
    em_risco_com_5_ou_mais_desastres_em_10_anos: estados.reduce((s, e) => s + e.em_risco_com_5_ou_mais_desastres_em_10_anos, 0),
    periodo_atlas: hist.periodo,
    estados,
  };
}

export type Dados = ReturnType<typeof montarDados>;

export function promptGemini(dados: Dados) {
  const sistema = [
    "Você escreve o boletim do Observatório de Desastres, um app que avisa sobre risco de desastres por chuva",
    "no Sul do Brasil com até 48 h de antecedência. Público: a população em geral.",
    "Regras:",
    "- Escreva em português do Brasil, tom sereno, claro e direto, sem sensacionalismo.",
    "- Datas no formato DD/MM/AAAA. Números com unidade (ex.: 254 mm).",
    "- Use SOMENTE os números e nomes que estão nos dados. Não invente cidades, valores, datas nem previsões.",
    "- 'Alerta' = chuva acima do limite de alerta da cidade; 'atenção' = acima do normal. Explique isso em palavras simples quando ajudar.",
    "- Quando uma cidade em risco tem muitos desastres no histórico do Atlas, destaque isso como agravante.",
    "- titulo: diga quantas cidades estão em alerta no Sul (resumo_geral.alerta), ex.: '65 cidades em alerta de chuva no Sul'.",
    "  Se 'simulacao_de' não for nulo, termine o título com ' (simulação de ' + simulacao_de + ')'.",
    "  Sem cidades em alerta, fale das em atenção; sem nenhuma, diga que o Sul está sem risco relevante.",
    "- resumo: comece pelos totais (resumo_geral.alerta em alerta e resumo_geral.atencao em atenção, de total_monitorado",
    "  cidades monitoradas) e, se em_risco_com_5_ou_mais_desastres_em_10_anos > 0, diga quantas das em_risco_total cidades",
    "  em risco tiveram 5 ou mais desastres por chuva nos últimos 10 anos, segundo o Atlas. Se for simulação, diga isso.",
    "- texto de cada estado: cite 2 ou 3 cidades com a chuva em 5 dias e o limite de alerta (ex.: 'Manoel Viana: 254 mm,",
    "  limite de 157 mm') e o histórico do Atlas de pelo menos uma delas.",
    "- recomendacoes: 3 frases curtas e práticas. A última deve ser exatamente:",
    "  'Este app complementa, mas não substitui, a Defesa Civil: em emergência, ligue 199.'",
    "- Responda só com JSON no formato:",
    '{"titulo": string (até 70 caracteres), "resumo": string (2 a 3 frases), "estados": [{"uf": "RS"|"SC"|"PR",',
    '"situacao": "alerta"|"atencao"|"tranquilo", "texto": string (2 a 3 frases)}], "recomendacoes": [string, string, string]}',
    "- Inclua os três estados, na ordem RS, SC, PR. situacao = 'alerta' se em_alerta > 0, 'atencao' se só em_atencao > 0, senão 'tranquilo'.",
  ].join("\n");
  const usuario = `Dados da rodada de risco (JSON):\n${JSON.stringify(dados)}`;
  return { sistema, usuario };
}

export function validarBoletim(x: unknown): Boletim | null {
  if (!x || typeof x !== "object") return null;
  const b = x as Record<string, unknown>;
  if (typeof b.titulo !== "string" || typeof b.resumo !== "string") return null;
  if (!Array.isArray(b.estados) || !Array.isArray(b.recomendacoes)) return null;
  const estados = b.estados
    .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
    .filter((e) => typeof e.uf === "string" && typeof e.texto === "string")
    .map((e) => ({
      uf: String(e.uf),
      situacao: (["alerta", "atencao", "tranquilo"].includes(String(e.situacao)) ? e.situacao : "tranquilo") as Boletim["estados"][number]["situacao"],
      texto: String(e.texto),
    }));
  const recomendacoes = b.recomendacoes.filter((r): r is string => typeof r === "string").slice(0, 4);
  if (!estados.length) return null;
  return { titulo: b.titulo.slice(0, 120), resumo: b.resumo, estados, recomendacoes };
}

export function boletimPorRegras(dados: Dados): Boletim {
  const { alerta, atencao } = dados.resumo_geral;
  const total = dados.estados.reduce((s, e) => s + e.municipios_monitorados, 0);
  const sim = dados.simulacao_de ? ` (simulação de ${dados.simulacao_de})` : "";
  const titulo = alerta
    ? `${alerta} ${alerta === 1 ? "cidade" : "cidades"} em alerta de chuva no Sul${sim}`
    : atencao
      ? `${atencao} ${atencao === 1 ? "cidade" : "cidades"} em atenção no Sul${sim}`
      : `Sem risco relevante de chuva no Sul${sim}`;
  const resumo = alerta || atencao
    ? `Das ${total} cidades monitoradas, ${alerta} estão em alerta e ${atencao} em atenção para as próximas 48 horas. ` +
      `O risco leva em conta a chuva dos últimos 3 dias somada à prevista, comparada com o histórico de cada cidade.`
    : `Nenhuma das ${total} cidades monitoradas passa do limite de atenção nas próximas 48 horas.`;
  const estados = dados.estados.map((e) => {
    const situacao: Boletim["estados"][number]["situacao"] = e.em_alerta ? "alerta" : e.em_atencao ? "atencao" : "tranquilo";
    if (situacao === "tranquilo") {
      return { uf: e.uf, situacao, texto: `Nenhuma cidade ${DE_UF[e.uf] ?? e.estado} acima do limite de atenção.` };
    }
    const top = e.principais_cidades.slice(0, 3);
    const nomes = top.map((c) => `${c.nome} (${c.chuva_5_dias_mm ?? "—"} mm)`).join(", ");
    const pior = [...e.principais_cidades].sort((a, b) => b.desastres_ultimos_10_anos - a.desastres_ultimos_10_anos)[0];
    const historico = pior && pior.desastres_ultimos_10_anos >= 3
      ? ` ${pior.nome} registrou ${pior.desastres_ultimos_10_anos} desastres por chuva nos últimos 10 anos, segundo o Atlas.`
      : "";
    return {
      uf: e.uf,
      situacao,
      texto: `${e.em_alerta} em alerta e ${e.em_atencao} em atenção. Maiores acumulados: ${nomes}.${historico}`,
    };
  });
  const recomendacoes = alerta || atencao
    ? [
      "Siga as cidades onde você mora ou trabalha para receber o aviso quando entrarem em alerta.",
      "Evite áreas alagáveis e encostas durante chuva forte e não atravesse ruas inundadas.",
      "Este aviso complementa, mas não substitui, a Defesa Civil: em emergência, ligue 199.",
    ]
    : [
      "Mantenha suas cidades seguidas para ser avisado se o cenário mudar.",
      "A previsão é atualizada a cada 6 horas.",
      "Em emergência, ligue para a Defesa Civil (199).",
    ];
  return { titulo, resumo, estados, recomendacoes };
}

function arred(v: number | null): number | null {
  return v == null ? null : Math.round(v);
}

function dataBr(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}
