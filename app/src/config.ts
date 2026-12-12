/**
 * Backend de produção: Supabase (projeto `desastres`).
 * Variáveis opcionais legadas (AWS) ainda funcionam como fallback:
 *   EXPO_PUBLIC_RISCO_URL / EXPO_PUBLIC_API_URL
 * A chave da pluvIAgro NÃO fica no app: tudo que é EXPO_PUBLIC_ vai embutido no bundle.
 * O app pede a previsão à Edge Function `clima`, que lê a chave dos secrets do Supabase.
 * Sem rodada no Supabase e sem URLs, o app usa o JSON de exemplo.
 */
export const RISCO_URL = process.env.EXPO_PUBLIC_RISCO_URL ?? '';
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';

/** Telefone da Defesa Civil, mostrado em todo alerta. */
export const TELEFONE_DEFESA_CIVIL = '199';
