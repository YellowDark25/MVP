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

export type Regiao = "S" | "SE" | "CO" | "NE" | "N";
export type Situacao = "alerta" | "atencao" | "tranquilo";
export type Boletim = {
  titulo: string;
  resumo: string;
  regioes: { regiao: Regiao; situacao: Situacao; texto: string }[];
  recomendacoes: string[];
};

const ORDEM: Regiao[] = ["S", "SE", "CO", "NE", "N"];
const NOME: Record<Regiao, string> = { S: "Sul", SE: "Sudeste", CO: "Centro-Oeste", NE: "Nordeste", N: "Norte" };
const REGIAO_DA_UF: Record<string, Regiao> = {
  AC: "N", AP: "N", AM: "N", PA: "N", RO: "N", RR: "N", TO: "N",
  AL: "NE", BA: "NE", CE: "NE", MA: "NE", PB: "NE", PE: "NE", PI: "NE", RN: "NE", SE: "NE",
  DF: "CO", GO: "CO", MT: "CO", MS: "CO",
  ES: "SE", MG: "SE", RJ: "SE", SP: "SE",
  PR: "S", SC: "S", RS: "S",
};
const MAX_CIDADES = 6;

export function montarDados(doc: Doc, hist: Historico) {
  const regioes = ORDEM.filter((r) => doc.municipios.some((m) => REGIAO_DA_UF[m.uf] === r)).map((regiao) => {
    const daRegiao = doc.municipios.filter((m) => REGIAO_DA_UF[m.uf] === regiao);
    const emRisco = daRegiao
      .filter((m) => m.nivel === "alerta" || m.nivel === "atencao")
      .sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === "alerta" ? -1 : 1) || (b.chuva_total_mm ?? 0) - (a.chuva_total_mm ?? 0));
    const cidades = emRisco.slice(0, MAX_CIDADES).map((m) => {
      const h = hist.municipios[String(m.cod_ibge)];
      return {
        nome: m.nome,
        uf: m.uf,
        nivel: m.nivel,
        chuva_5_dias_mm: arred(m.chuva_total_mm),
        chuva_prevista_48h_mm: arred(m.chuva_prev_48h_mm),
        limite_alerta_mm: arred(m.limiar_alerta_mm),
        desastres_por_chuva_no_atlas: h?.total ?? 0,
        desastres_ultimos_10_anos: h?.ultimos_10_anos ?? 0,
        ultimo_desastre: h?.ultimo ? `${h.ultimo.tipo} em ${h.ultimo.data.slice(0, 7)}` : null,
      };
    });
    const ufs = [...new Set(daRegiao.map((m) => m.uf))];
    return {
      regiao,
      nome: NOME[regiao],
      municipios_monitorados: daRegiao.length,
      em_alerta: daRegiao.filter((m) => m.nivel === "alerta").length,
      em_atencao: daRegiao.filter((m) => m.nivel === "atencao").length,
      estados_com_alerta: [...new Set(emRisco.filter((m) => m.nivel === "alerta").map((m) => m.uf))],
      em_risco_com_5_ou_mais_desastres_em_10_anos: emRisco.filter((m) => (hist.municipios[String(m.cod_ibge)]?.ultimos_10_anos ?? 0) >= 5).length,
      principais_cidades: cidades,
      historico_atlas_ultimos_10_anos: ufs.reduce((s, uf) => s + (hist.por_uf[uf]?.ultimos_10_anos ?? 0), 0),
    };
  });
  const area = regioes.length === 1 ? `no ${NOME[regioes[0].regiao]}` : "no Brasil";
  return {
    atualizado_em: doc.atualizado_em,
    /** Data da simulação já em DD/MM/AAAA, ou null quando é previsão de verdade. */
    simulacao_de: doc.referencia && !doc.atualizado_em.startsWith(doc.referencia) ? dataBr(doc.referencia) : null,
    area,
    resumo_geral: doc.resumo,
    total_monitorado: doc.municipios.length,
    em_risco_total: doc.resumo.alerta + doc.resumo.atencao,
    em_risco_com_5_ou_mais_desastres_em_10_anos: regioes.reduce((s, r) => s + r.em_risco_com_5_ou_mais_desastres_em_10_anos, 0),
    periodo_atlas: hist.periodo,
    regioes,
  };
}

export type Dados = ReturnType<typeof montarDados>;

export function promptGemini(dados: Dados) {
  const sistema = [
    "Você escreve o boletim do Observatório de Desastres, um app que avisa sobre risco de desastres por chuva",
    "no Brasil com até 48 h de antecedência. Público: a população em geral.",
    "Regras:",
    "- Escreva em português do Brasil, tom sereno, claro e direto, sem sensacionalismo.",
    "- Datas no formato DD/MM/AAAA. Números com unidade (ex.: 254 mm). Cite cidades com a sigla do estado (ex.: Lages/SC).",
    "- Use SOMENTE os números e nomes que estão nos dados. Não invente cidades, valores, datas nem previsões.",
    "- 'Alerta' = chuva acima do limite de alerta da cidade; 'atenção' = acima do normal para a cidade.",
    "- Quando uma cidade em risco tem muitos desastres no histórico do Atlas, destaque isso como agravante.",
    "- titulo: diga quantas cidades estão em alerta (resumo_geral.alerta) e use 'area' (ex.: '65 cidades em alerta de chuva no Brasil').",
    "  Se 'simulacao_de' não for nulo, termine o título com ' (simulação de ' + simulacao_de + ')'.",
    "  Sem cidades em alerta, fale das em atenção; sem nenhuma, diga que não há risco relevante.",
    "- resumo: comece pelos totais (resumo_geral.alerta em alerta e resumo_geral.atencao em atenção, de total_monitorado",
    "  cidades monitoradas) e, se em_risco_com_5_ou_mais_desastres_em_10_anos > 0, diga quantas das em_risco_total cidades",
    "  em risco tiveram 5 ou mais desastres por chuva nos últimos 10 anos, segundo o Atlas. Se for simulação, diga isso.",
    "- texto de cada região: cite 2 ou 3 cidades com a chuva em 5 dias e o limite de alerta (ex.: 'Manoel Viana/RS: 254 mm,",
    "  limite de 157 mm') e o histórico do Atlas de pelo menos uma delas. Região sem risco: uma frase curta.",
    "- recomendacoes: 3 frases curtas e práticas. A última deve ser exatamente:",
    "  'Este app complementa, mas não substitui, a Defesa Civil: em emergência, ligue 199.'",
    "- Responda só com JSON no formato:",
    '{"titulo": string (até 80 caracteres), "resumo": string (2 a 3 frases), "regioes": [{"regiao": "S"|"SE"|"CO"|"NE"|"N",',
    '"situacao": "alerta"|"atencao"|"tranquilo", "texto": string (1 a 3 frases)}], "recomendacoes": [string, string, string]}',
    "- Inclua todas as regiões dos dados, na mesma ordem. situacao = 'alerta' se em_alerta > 0, 'atencao' se só em_atencao > 0, senão 'tranquilo'.",
  ].join("\n");
  const usuario = `Dados da rodada de risco (JSON):\n${JSON.stringify(dados)}`;
  return { sistema, usuario };
}

export function validarBoletim(x: unknown): Boletim | null {
  if (!x || typeof x !== "object") return null;
  const b = x as Record<string, unknown>;
  if (typeof b.titulo !== "string" || typeof b.resumo !== "string") return null;
  const lista = Array.isArray(b.regioes) ? b.regioes : Array.isArray(b.estados) ? b.estados : null;
  if (!lista || !Array.isArray(b.recomendacoes)) return null;
  const regioes = lista
    .filter((e): e is Record<string, unknown> => !!e && typeof e === "object")
    .filter((e) => ORDEM.includes(String(e.regiao) as Regiao) && typeof e.texto === "string")
    .map((e) => ({
      regiao: String(e.regiao) as Regiao,
      situacao: (["alerta", "atencao", "tranquilo"].includes(String(e.situacao)) ? e.situacao : "tranquilo") as Situacao,
      texto: String(e.texto),
    }));
  const recomendacoes = b.recomendacoes.filter((r): r is string => typeof r === "string").slice(0, 4);
  if (!regioes.length) return null;
  return { titulo: b.titulo.slice(0, 120), resumo: b.resumo, regioes, recomendacoes };
}

export function boletimPorRegras(dados: Dados): Boletim {
  const { alerta, atencao } = dados.resumo_geral;
  const sim = dados.simulacao_de ? ` (simulação de ${dados.simulacao_de})` : "";
  const titulo = alerta
    ? `${alerta} ${alerta === 1 ? "cidade" : "cidades"} em alerta de chuva ${dados.area}${sim}`
    : atencao
      ? `${atencao} ${atencao === 1 ? "cidade" : "cidades"} em atenção ${dados.area}${sim}`
      : `Sem risco relevante de chuva ${dados.area}${sim}`;
  const historico = dados.em_risco_com_5_ou_mais_desastres_em_10_anos
    ? ` Das ${dados.em_risco_total} cidades em risco, ${dados.em_risco_com_5_ou_mais_desastres_em_10_anos} tiveram 5 ou mais desastres por chuva nos últimos 10 anos, segundo o Atlas.`
    : "";
  const resumo = alerta || atencao
    ? `Das ${dados.total_monitorado.toLocaleString("pt-BR")} cidades monitoradas, ${alerta} estão em alerta e ${atencao} em atenção para as próximas 48 horas.${historico}`
    : `Nenhuma das ${dados.total_monitorado.toLocaleString("pt-BR")} cidades monitoradas passa do limite de atenção nas próximas 48 horas.`;
  const regioes = dados.regioes.map((r) => {
    const situacao: Situacao = r.em_alerta ? "alerta" : r.em_atencao ? "atencao" : "tranquilo";
    if (situacao === "tranquilo") {
      return { regiao: r.regiao, situacao, texto: `Nenhuma cidade do ${r.nome} acima do limite de atenção.` };
    }
    const top = r.principais_cidades.slice(0, 3).map((c) => `${c.nome}/${c.uf} (${c.chuva_5_dias_mm ?? "—"} mm)`).join(", ");
    const pior = [...r.principais_cidades].sort((a, b) => b.desastres_ultimos_10_anos - a.desastres_ultimos_10_anos)[0];
    const hist = pior && pior.desastres_ultimos_10_anos >= 3
      ? ` ${pior.nome}/${pior.uf} registrou ${pior.desastres_ultimos_10_anos} desastres por chuva nos últimos 10 anos, segundo o Atlas.`
      : "";
    return { regiao: r.regiao, situacao, texto: `${r.em_alerta} em alerta e ${r.em_atencao} em atenção. Maiores acumulados: ${top}.${hist}` };
  });
  const recomendacoes = alerta || atencao
    ? [
      "Siga as cidades onde você mora ou trabalha para receber o aviso quando entrarem em alerta.",
      "Evite áreas alagáveis e encostas durante chuva forte e não atravesse ruas inundadas.",
      "Este app complementa, mas não substitui, a Defesa Civil: em emergência, ligue 199.",
    ]
    : [
      "Mantenha suas cidades seguidas para ser avisado se o cenário mudar.",
      "A previsão é atualizada várias vezes por dia.",
      "Este app complementa, mas não substitui, a Defesa Civil: em emergência, ligue 199.",
    ];
  return { titulo, resumo, regioes, recomendacoes };
}

function arred(v: number | null): number | null {
  return v == null ? null : Math.round(v);
}

function dataBr(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}
