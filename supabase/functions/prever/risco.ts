export type Nivel = "baixo" | "atencao" | "alerta" | null;

export type MunicipioBase = {
  cod_ibge: number;
  nome: string;
  uf: string;
  lat: number;
  lon: number;
};

export type Limiar = { atencao_mm: number; alerta_mm: number };

export type MunicipioRisco = MunicipioBase & {
  chuva_obs_mm: number | null;
  chuva_prev_48h_mm: number | null;
  chuva_total_mm: number | null;
  limiar_atencao_mm: number | null;
  limiar_alerta_mm: number | null;
  nivel: Nivel;
};

export type RiscoDoc = {
  /** Horário de cada lote da rodada nacional (S, MG, SE, NE1, NE2, NO_CO). */
  lotes?: Record<string, string>;
  atualizado_em: string;
  referencia: string | null;
  fonte_previsao: string;
  janela: { dias_observados: number; horas_previstas: number };
  resumo: { baixo: number; atencao: number; alerta: number };
  municipios: MunicipioRisco[];
};

const DIAS_OBSERVADOS = 3;

export function somaValida(valores: Array<number | null>, minimoValidos: number): number | null {
  const validos = valores.filter((v): v is number => v !== null && v !== undefined);
  if (validos.length < minimoValidos) return null;
  return Math.round(validos.reduce((a, b) => a + b, 0) * 10) / 10;
}

export function classificar(
  chuvaTotalMm: number | null,
  limiarAtencao: number,
  limiarAlerta: number,
): Nivel {
  if (chuvaTotalMm === null) return null;
  if (chuvaTotalMm >= limiarAlerta) return "alerta";
  if (chuvaTotalMm >= limiarAtencao) return "atencao";
  return "baixo";
}

export function avaliarMunicipio(
  municipio: MunicipioBase,
  limiar: Limiar | undefined,
  chuvaDiaria: Array<number | null>,
): MunicipioRisco {
  const obs = chuvaDiaria.slice(0, DIAS_OBSERVADOS);
  const prev = chuvaDiaria.slice(DIAS_OBSERVADOS);
  const chuvaObs = somaValida(obs, Math.max(1, obs.length - 1));
  const chuvaPrev = somaValida(prev, prev.length);
  const total = chuvaObs === null || chuvaPrev === null
    ? null
    : Math.round((chuvaObs + chuvaPrev) * 10) / 10;
  const nivel = limiar ? classificar(total, limiar.atencao_mm, limiar.alerta_mm) : null;
  return {
    ...municipio,
    chuva_obs_mm: chuvaObs,
    chuva_prev_48h_mm: chuvaPrev,
    chuva_total_mm: total,
    limiar_atencao_mm: limiar?.atencao_mm ?? null,
    limiar_alerta_mm: limiar?.alerta_mm ?? null,
    nivel,
  };
}

export function montarRisco(
  municipios: MunicipioBase[],
  limiares: Map<number, Limiar>,
  chuvas: Map<number, Array<number | null>>,
  fonte: string,
  referencia: string | null,
): RiscoDoc {
  const itens: MunicipioRisco[] = [];
  for (const m of municipios) {
    const serie = chuvas.get(m.cod_ibge);
    if (!serie) continue;
    itens.push(avaliarMunicipio(m, limiares.get(m.cod_ibge), serie));
  }
  const resumo = resumir(itens);
  return {
    atualizado_em: new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00"),
    referencia,
    fonte_previsao: fonte,
    janela: { dias_observados: DIAS_OBSERVADOS, horas_previstas: 48 },
    resumo,
    municipios: itens,
  };
}

export function novosAlertas(
  anterior: RiscoDoc | null,
  atual: RiscoDoc,
): MunicipioRisco[] {
  const antes = new Map<number, Nivel>();
  for (const m of anterior?.municipios ?? []) antes.set(m.cod_ibge, m.nivel);
  return atual.municipios.filter((m) => m.nivel === "alerta" && antes.get(m.cod_ibge) !== "alerta");
}

export function resumir(itens: MunicipioRisco[]): RiscoDoc["resumo"] {
  const resumo = { baixo: 0, atencao: 0, alerta: 0 };
  for (const it of itens) {
    if (it.nivel === "baixo") resumo.baixo += 1;
    else if (it.nivel === "atencao") resumo.atencao += 1;
    else if (it.nivel === "alerta") resumo.alerta += 1;
  }
  return resumo;
}
