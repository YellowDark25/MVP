/**
 * Boletim do dia: resumo em linguagem simples da rodada de risco atual, por estado, cruzando as
 * cidades em atenção/alerta com o histórico de desastres do Atlas (Sedec/MIDR).
 *
 * - Com o secret GEMINI_API_KEY: o texto é escrito pelo Gemini (modelo em GEMINI_MODEL), usando só os
 *   números enviados no pedido.
 * - Sem a chave, ou se o Gemini falhar: o mesmo boletim é montado por regras, para o app nunca ficar vazio.
 * - Cache por rodada: o boletim só é refeito quando muda a rodada ativa.
 */
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

import historico from "./historico.json" with { type: "json" };
import { boletimPorRegras, montarDados, promptGemini, validarBoletim, type Boletim, type Doc } from "./montar.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};
const MODELO = Deno.env.get("GEMINI_MODEL") ?? "gemini-3.5-flash-lite";

type Resposta = {
  boletim: Boletim;
  fonte: "gemini" | "regras";
  modelo: string | null;
  gerado_em: string;
  rodada: { atualizado_em: string; referencia: string | null };
  aviso?: string;
};
const cache = new Map<string, Resposta>();

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

async function chamarGemini(chave: string, sistema: string, usuario: string): Promise<Boletim> {
  const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistema }] },
      contents: [{ role: "user", parts: [{ text: usuario }] }],
      generationConfig: { responseMimeType: "application/json" },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  const corpo = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}: ${JSON.stringify(corpo).slice(0, 200)}`);
  const texto = (corpo?.candidates?.[0]?.content?.parts ?? [])
    .map((p: { text?: string }) => p.text ?? "")
    .join("")
    .trim();
  const limpo = texto.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  const boletim = validarBoletim(JSON.parse(limpo));
  if (!boletim) throw new Error("Gemini devolveu um boletim fora do formato");
  return boletim;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !service) return json({ erro: "SUPABASE_URL / SERVICE_ROLE ausentes" }, 500);
  const supabase = createClient(url, service, { auth: { persistSession: false } });

  const { data: rodada, error } = await supabase
    .from("risco_rodadas")
    .select("id, atualizado_em, referencia, documento")
    .eq("ativa", true)
    .maybeSingle();
  if (error) return json({ erro: error.message }, 500);
  if (!rodada?.documento) return json({ erro: "sem rodada de risco ativa" }, 404);

  const chaveCache = `${rodada.id}:${MODELO}`;
  const pronto = cache.get(chaveCache);
  if (pronto) return json(pronto);

  const dados = montarDados(rodada.documento as Doc, historico as never);
  const base = {
    gerado_em: new Date().toISOString(),
    rodada: { atualizado_em: rodada.atualizado_em as string, referencia: (rodada.referencia as string | null) ?? null },
  };

  let resposta: Resposta;
  const chave = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
  if (chave) {
    try {
      const { sistema, usuario } = promptGemini(dados);
      resposta = { ...base, boletim: await chamarGemini(chave, sistema, usuario), fonte: "gemini", modelo: MODELO };
    } catch (e) {
      // Não guarda no cache: na próxima abertura tenta o Gemini de novo.
      return json({
        ...base,
        boletim: boletimPorRegras(dados),
        fonte: "regras",
        modelo: null,
        aviso: e instanceof Error ? e.message : String(e),
      });
    }
  } else {
    resposta = { ...base, boletim: boletimPorRegras(dados), fonte: "regras", modelo: null };
  }
  cache.set(chaveCache, resposta);
  return json(resposta);
});
