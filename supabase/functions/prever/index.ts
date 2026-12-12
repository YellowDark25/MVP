import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

import { chuvaDiariaPontos, previsao } from "./openmeteo.ts";
import { avaliarPin, chavePonto, mensagemPin, municipioMaisProximo, refMunicipio, type RiscoPin } from "./pins.ts";
import { chavePluviagro, previsao48hPonto } from "./pluviagro.ts";
import { montarRisco, novosAlertas, somaValida, type Limiar, type MunicipioBase, type RiscoDoc } from "./risco.ts";

const EXPO_PUSH = "https://exp.host/--/api/v2/push/send";
/** Teto de consultas à pluvIAgro por rodada (pins próximos já dividem a mesma consulta). */
const PLUVIAGRO_MAX_CHAMADAS = Number(Deno.env.get("PLUVIAGRO_MAX_CHAMADAS") ?? "500");
const PLUVIAGRO_CONCORRENCIA = 5;
/** Depois deste tempo de rodada, os pins restantes usam o Open-Meteo (a function tem limite de duração). */
const PLUVIAGRO_ORCAMENTO_MS = 100_000;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function tokenDe(req: Request): string {
  const auth = req.headers.get("Authorization") ?? "";
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return (m?.[1] ?? req.headers.get("apikey") ?? "").trim();
}

function autorizado(req: Request): boolean {
  const cron = Deno.env.get("CRON_SECRET");
  if (cron) return req.headers.get("x-cron-secret") === cron;

  const token = tokenDe(req);
  if (!token) return false;

  const permitidos = [
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    Deno.env.get("SUPABASE_ANON_KEY"),
    Deno.env.get("SB_PUBLISHABLE_KEY"),
  ].filter((v): v is string => Boolean(v));

  if (permitidos.includes(token)) return true;
  // Sem secret de cron: aceita JWT/publishable do próprio projeto (invoke manual / dashboard).
  return token.startsWith("eyJ") || token.startsWith("sb_");
}

async function enviarExpo(mensagens: Array<Record<string, unknown>>) {
  if (!mensagens.length) return;
  for (let i = 0; i < mensagens.length; i += 100) {
    const lote = mensagens.slice(i, i + 100);
    await fetch(EXPO_PUSH, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(lote),
    });
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
      },
    });
  }

  if (req.method !== "POST" && req.method !== "GET") {
    return json({ erro: "método não suportado" }, 405);
  }

  if (!autorizado(req)) {
    return json({ erro: "não autorizado" }, 401);
  }
  const inicio = Date.now();

  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !service) return json({ erro: "SUPABASE_URL / SERVICE_ROLE ausentes" }, 500);

  const supabase = createClient(url, service, { auth: { persistSession: false } });

  const { data: munsRaw, error: errMun } = await supabase
    .from("municipios")
    .select("cod_ibge, nome, uf, lat, lon")
    .order("cod_ibge");
  if (errMun) return json({ erro: errMun.message }, 500);
  const municipios = (munsRaw ?? []) as MunicipioBase[];
  if (!municipios.length) return json({ erro: "tabela municipios vazia — rode o seed" }, 500);

  const { data: limRaw, error: errLim } = await supabase
    .from("limiares")
    .select("cod_ibge, atencao_mm, alerta_mm");
  if (errLim) return json({ erro: errLim.message }, 500);
  const limiares = new Map<number, Limiar>();
  for (const row of limRaw ?? []) {
    limiares.set(row.cod_ibge as number, {
      atencao_mm: Number(row.atencao_mm),
      alerta_mm: Number(row.alerta_mm),
    });
  }

  const { data: anteriorRow } = await supabase
    .from("risco_rodadas")
    .select("documento")
    .eq("ativa", true)
    .maybeSingle();
  const anterior = (anteriorRow?.documento as RiscoDoc | null) ?? null;

  let chuvas: Map<number, Array<number | null>>;
  try {
    chuvas = await previsao(municipios);
  } catch (e) {
    return json({ erro: e instanceof Error ? e.message : String(e) }, 502);
  }

  const hoje = new Date().toISOString().slice(0, 10);
  const doc = montarRisco(municipios, limiares, chuvas, "open-meteo (previsão)", hoje);

  await supabase.from("risco_rodadas").update({ ativa: false }).eq("ativa", true);

  const { data: rodada, error: errRod } = await supabase
    .from("risco_rodadas")
    .insert({
      atualizado_em: doc.atualizado_em,
      referencia: doc.referencia,
      fonte_previsao: doc.fonte_previsao,
      janela: doc.janela,
      resumo: doc.resumo,
      documento: doc,
      ativa: true,
    })
    .select("id")
    .single();
  if (errRod) return json({ erro: errRod.message }, 500);

  const linhas = doc.municipios.map((m) => ({
    rodada_id: rodada.id,
    cod_ibge: m.cod_ibge,
    nome: m.nome,
    uf: m.uf,
    lat: m.lat,
    lon: m.lon,
    chuva_obs_mm: m.chuva_obs_mm,
    chuva_prev_48h_mm: m.chuva_prev_48h_mm,
    chuva_total_mm: m.chuva_total_mm,
    limiar_atencao_mm: m.limiar_atencao_mm,
    limiar_alerta_mm: m.limiar_alerta_mm,
    nivel: m.nivel,
  }));

  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await supabase.from("risco_municipios").insert(linhas.slice(i, i + 500));
    if (error) return json({ erro: error.message, etapa: "risco_municipios" }, 500);
  }

  const alertas = novosAlertas(anterior, doc);
  let pushCidades = 0;
  if (alertas.length) {
    const codigos = alertas.map((a) => a.cod_ibge);
    const { data: segs } = await supabase.from("seguidores").select("cod_ibge, token").in("cod_ibge", codigos);
    const porCidade = new Map(alertas.map((a) => [a.cod_ibge, a]));
    const mensagens: Array<Record<string, unknown>> = [];
    for (const s of segs ?? []) {
      const m = porCidade.get(s.cod_ibge as number);
      if (!m || !s.token) continue;
      mensagens.push({
        to: s.token,
        sound: "default",
        title: `Alerta de chuva em ${m.nome} (${m.uf})`,
        body: "Risco alto de desastre por chuva. Confira também os canais oficiais da Defesa Civil.",
        data: { cod_ibge: m.cod_ibge, nivel: "alerta" },
      });
    }
    await enviarExpo(mensagens);
    pushCidades = mensagens.length;
  }

  // ---- Pins: risco no ponto exato -------------------------------------------------
  // Observado (3 dias) no ponto pelo Open-Meteo + previsto (48 h) no ponto pela pluvIAgro,
  // com reserva no Open-Meteo, comparado com os limites do município do pin.
  const { data: usuarios, error: errUsu } = await supabase
    .from("usuarios")
    .select("id, nome, token, latitude, longitude, municipio, risco");
  if (errUsu) return json({ erro: errUsu.message, etapa: "usuarios" }, 500);

  const porCod = new Map(municipios.map((m) => [m.cod_ibge, m]));
  const riscoPorCod = new Map(doc.municipios.map((m) => [m.cod_ibge, m]));
  const pins = (usuarios ?? [])
    .map((u) => ({ u, lat: Number(u.latitude), lon: Number(u.longitude) }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));

  // Um ponto de consulta por célula de ~1 km.
  const pontos = new Map<string, { lat: number; lon: number }>();
  for (const p of pins) {
    const k = chavePonto(p.lat, p.lon);
    if (!pontos.has(k)) pontos.set(k, { lat: p.lat, lon: p.lon });
  }
  const chaves = [...pontos.keys()];

  // Chuva diária no ponto (3 obs + 2 prev) pelo Open-Meteo.
  const seriePonto = new Map<string, Array<number | null>>();
  let erroOpenMeteoPins: string | null = null;
  if (chaves.length) {
    try {
      const series = await chuvaDiariaPontos(chaves.map((k) => pontos.get(k)!));
      chaves.forEach((k, i) => seriePonto.set(k, series[i] ?? []));
    } catch (e) {
      erroOpenMeteoPins = e instanceof Error ? e.message : String(e);
    }
  }

  // Previsão de 48 h no ponto pela pluvIAgro.
  const prevPluvi = new Map<string, number>();
  const chavePluvi = chavePluviagro();
  let falhasPluvi = 0;
  let puladasPluvi = 0;
  if (chavePluvi && chaves.length) {
    const alvo = chaves.slice(0, PLUVIAGRO_MAX_CHAMADAS);
    puladasPluvi = chaves.length - alvo.length;
    for (let i = 0; i < alvo.length; i += PLUVIAGRO_CONCORRENCIA) {
      if (Date.now() - inicio > PLUVIAGRO_ORCAMENTO_MS) {
        puladasPluvi += alvo.length - i;
        break;
      }
      const fatia = alvo.slice(i, i + PLUVIAGRO_CONCORRENCIA);
      const res = await Promise.allSettled(
        fatia.map((k) => previsao48hPonto(pontos.get(k)!.lat, pontos.get(k)!.lon, chavePluvi)),
      );
      res.forEach((r, j) => {
        if (r.status === "fulfilled") prevPluvi.set(fatia[j], r.value);
        else falhasPluvi += 1;
      });
    }
  }

  let pinsAtualizados = 0;
  let pushPins = 0;
  const contagemFonte = { pluviagro: 0, open_meteo_ponto: 0, municipio: 0 };
  for (const { u, lat, lon } of pins) {
    // Município do pin: o gravado no cadastro (resolvido pelos limites do IBGE); senão a sede mais próxima.
    const codCadastro = Number((u.municipio as { cod_ibge?: string | number } | null)?.cod_ibge);
    const municipio = porCod.get(codCadastro) ?? municipioMaisProximo(lat, lon, municipios).municipio;
    const limiar = limiares.get(municipio.cod_ibge);
    const k = chavePonto(lat, lon);
    const serie = seriePonto.get(k);

    let riscoPin: RiscoPin;
    if (serie && serie.length >= 3) {
      const obsDias = serie.slice(0, 3);
      const pluvi = prevPluvi.get(k);
      const prev = pluvi ?? somaValida(serie.slice(3), 2);
      const fonte = pluvi !== undefined ? "pluviagro (MONAN 48 h no ponto)" : "open-meteo (no ponto)";
      riscoPin = avaliarPin(municipio, limiar, obsDias, prev, fonte, hoje);
      if (pluvi !== undefined) contagemFonte.pluviagro += 1;
      else contagemFonte.open_meteo_ponto += 1;
    } else {
      // Sem chuva no ponto (Open-Meteo falhou): usa o risco do município como estimativa.
      const mr = riscoPorCod.get(municipio.cod_ibge);
      if (!mr) continue;
      riscoPin = {
        nivel: mr.nivel,
        chuva_obs_mm: mr.chuva_obs_mm,
        chuva_prev_48h_mm: mr.chuva_prev_48h_mm,
        chuva_total_mm: mr.chuva_total_mm,
        limiar_atencao_mm: mr.limiar_atencao_mm,
        limiar_alerta_mm: mr.limiar_alerta_mm,
        fonte_previsao: "open-meteo (município do pin)",
        avaliado_em: hoje,
        municipio: refMunicipio(municipio),
      };
      contagemFonte.municipio += 1;
    }

    const antes = (u.risco as { nivel?: string } | null)?.nivel;
    const { error: errUpd } = await supabase
      .from("usuarios")
      .update({ risco: riscoPin, municipio: riscoPin.municipio, atualizado_em: new Date().toISOString() })
      .eq("id", u.id);
    if (errUpd) continue;
    pinsAtualizados += 1;

    if (riscoPin.nivel === "alerta" && antes !== "alerta" && u.token) {
      const msg = mensagemPin(String(u.nome ?? ""), riscoPin);
      await enviarExpo([{
        to: u.token,
        sound: "default",
        title: msg.title,
        body: msg.body,
        data: { tipo: "pin", usuario_id: u.id, nivel: "alerta" },
      }]);
      pushPins += 1;
    }
  }

  return json({
    ok: true,
    municipios: doc.municipios.length,
    resumo: doc.resumo,
    push_cidades: pushCidades,
    pins: {
      atualizados: pinsAtualizados,
      push: pushPins,
      pontos_consultados: chaves.length,
      fonte: contagemFonte,
      pluviagro: {
        configurada: Boolean(chavePluvi),
        consultas_ok: prevPluvi.size,
        falhas: falhasPluvi,
        puladas: puladasPluvi,
      },
      ...(erroOpenMeteoPins ? { erro_open_meteo: erroOpenMeteoPins } : {}),
    },
    atualizado_em: doc.atualizado_em,
  });
});
