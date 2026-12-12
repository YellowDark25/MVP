import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const PLUVI_BASE = Deno.env.get("PLUVIAGRO_URL") ?? "https://app.pluvi.online/api/v1";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type PontoIn = { id: number; lat: number; lon: number };
type PontoOut = {
  id: number;
  weather: unknown | null;
  nowcasting: unknown | null;
  erro?: string;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });
}

async function pluviGet(path: string, key: string): Promise<unknown> {
  const resp = await fetch(`${PLUVI_BASE}${path}`, {
    headers: { Accept: "application/json", "X-API-Key": key },
  });
  const corpo = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    const msg = typeof corpo === "object" && corpo && "message" in corpo
      ? String((corpo as { message?: string }).message)
      : `HTTP ${resp.status}`;
    throw new Error(msg);
  }
  return corpo;
}

async function consultarPonto(ponto: PontoIn, key: string): Promise<PontoOut> {
  try {
    const weatherEnv = await pluviGet(
      `/weather?lat=${ponto.lat}&lng=${ponto.lon}&days=2`,
      key,
    ) as { data?: unknown };
    let nowcasting: unknown | null = null;
    try {
      const nc = await pluviGet(
        `/nowcasting?lat=${ponto.lat}&lng=${ponto.lon}&hours=12`,
        key,
      ) as { data?: unknown };
      nowcasting = nc.data ?? null;
    } catch {
      nowcasting = null;
    }
    return { id: ponto.id, weather: weatherEnv.data ?? null, nowcasting };
  } catch (e) {
    return {
      id: ponto.id,
      weather: null,
      nowcasting: null,
      erro: e instanceof Error ? e.message : String(e),
    };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ erro: "use POST" }, 405);

  let body: { pontos?: PontoIn[] };
  try {
    body = await req.json();
  } catch {
    return json({ erro: "JSON inválido" }, 400);
  }

  // A chave vem só do secret do projeto. Nunca aceitar chave enviada pelo cliente:
  // isso obrigava o app a carregar a chave no bundle.
  const key = (Deno.env.get("PLUVIAGRO_API_KEY") ?? "").trim();
  if (!key) return json({ erro: "PLUVIAGRO_API_KEY ausente nos secrets da function" }, 500);

  const pontos = (Array.isArray(body.pontos) ? body.pontos : [])
    .filter((p) =>
      Number.isFinite(Number(p?.lat)) && Number.isFinite(Number(p?.lon)) &&
      Math.abs(Number(p.lat)) <= 90 && Math.abs(Number(p.lon)) <= 180
    )
    .slice(0, 80);
  if (!pontos.length) return json({ pontos: [] });

  const saida: PontoOut[] = [];
  const CONCORRENCIA = 5;
  for (let i = 0; i < pontos.length; i += CONCORRENCIA) {
    const fatia = pontos.slice(i, i + CONCORRENCIA);
    const lote = await Promise.all(fatia.map((p) => consultarPonto(p, key)));
    saida.push(...lote);
  }

  return json({ pontos: saida });
});
