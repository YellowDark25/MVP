/**
 * Aviso de risco de uma cidade (atenção ou alerta) para o pop-up e a notificação do app.
 *   POST {"cod_ibge": 4309209}            aviso real (só se a cidade estiver em atenção/alerta)
 *   POST {"cod_ibge": 4309209, "simulado": true}   alerta de demonstração com números inventados
 * - Números da rodada ativa + histórico do Atlas + chance histórica da região.
 * - O Gemini (secret GEMINI_API_KEY) escreve só título, mensagem e resumo; as orientações de
 *   proteção são fixas (orientacoes.ts). Sem chave ou se falhar: texto por regras.
 * - Cache por rodada e cidade.
 */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

import historico from "./historico.json" with { type: "json" };
import { montarAviso, promptAviso, textoPorRegras, validarTexto, type Historico, type MunicipioDoc, type Texto } from "./montar.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const MODELO = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";
const cache = new Map<string, unknown>();

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });
}

async function textoGemini(chave: string, sistema: string, usuario: string): Promise<Texto> {
  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      contents: [{ role: "user", parts: [{ text: usuario }] }],
      generationConfig: { responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(30_000),
  });
  const corpo = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}`);
  const texto = (corpo?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("").trim();
  const t = validarTexto(JSON.parse(texto.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "")));
  if (!t) throw new Error("Gemini fora do formato");
  return t;
}

function simularAlerta(m: MunicipioDoc): MunicipioDoc {
  const alerta = m.limiar_alerta_mm ?? 120;
  const obs = Math.round(alerta * 0.35);
  const prev = Math.round(alerta * 0.95);
  return { ...m, chuva_obs_mm: obs, chuva_prev_48h_mm: prev, chuva_total_mm: obs + prev, nivel: "alerta" };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ erro: "use POST" }, 405);

  let cod: number;
  let simulado = false;
  try {
    const corpo = await req.json();
    cod = Number(corpo?.cod_ibge);
    simulado = corpo?.simulado === true;
  } catch {
    return json({ erro: "JSON inválido" }, 400);
  }
  if (!Number.isInteger(cod) || cod < 1000000 || cod > 5399999) return json({ erro: "cod_ibge inválido" }, 400);

  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !service) return json({ erro: "SUPABASE_URL / SERVICE_ROLE ausentes" }, 500);
  const supabase = createClient(url, service, { auth: { persistSession: false } });

  const { data: rodada, error } = await supabase
    .from("risco_rodadas").select("id, atualizado_em, documento").eq("ativa", true).maybeSingle();
  if (error) return json({ erro: error.message }, 500);
  const municipios = (rodada?.documento as { municipios?: MunicipioDoc[] } | null)?.municipios ?? [];
  const real = municipios.find((x) => x.cod_ibge === cod);
  if (!real) return json({ erro: "cidade fora da rodada atual" }, 404);
  // Demonstração: mesma cidade e mesmos limites, com chuva inventada ~30% acima do limite de alerta.
  const m: MunicipioDoc = simulado ? simularAlerta(real) : real;
  if (m.nivel !== "alerta" && m.nivel !== "atencao") return json({ cod_ibge: cod, nivel: m.nivel });

  const chaveCache = `${rodada!.id}:${cod}:${MODELO}`;
  if (!simulado && cache.has(chaveCache)) return json(cache.get(chaveCache));

  const { dados, chance, orientacoes, historico: h, tipos } = montarAviso(m, historico as unknown as Historico);
  let texto: Texto;
  let fonte: "gemini" | "regras" = "regras";
  const chave = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
  if (chave) {
    try {
      const p = promptAviso(dados, simulado);
      texto = await textoGemini(chave, p.sistema, p.usuario);
      fonte = "gemini";
    } catch {
      texto = textoPorRegras(dados);
    }
  } else {
    texto = textoPorRegras(dados);
  }
  if (simulado) texto = { ...texto, resumo: `${texto.resumo} (Simulação para demonstração: os números não são reais.)` };

  const aviso = {
    cod_ibge: m.cod_ibge,
    nome: m.nome,
    uf: m.uf,
    nivel: m.nivel,
    rodada_atualizada_em: rodada!.atualizado_em,
    ...texto,
    chance,
    numeros: {
      chuva_obs_mm: m.chuva_obs_mm,
      chuva_prev_48h_mm: m.chuva_prev_48h_mm,
      chuva_total_mm: m.chuva_total_mm,
      limiar_atencao_mm: m.limiar_atencao_mm,
      limiar_alerta_mm: m.limiar_alerta_mm,
    },
    historico: h ? { total: h.total, ultimos_10_anos: h.ultimos_10_anos, ultimo: h.ultimo, tipos: tipos.slice(0, 3) } : null,
    ...orientacoes,
    fonte,
    simulado,
  };
  if (fonte === "gemini" && !simulado) cache.set(chaveCache, aviso);
  return json(aviso);
});
