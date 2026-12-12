import { createClient } from '@supabase/supabase-js';

const URL_PROJETO = 'https://umihazszvcdfzyibpkyt.supabase.co';
/** Chave pública do projeto (publishable). Pode ir no app. A chave secreta não. */
const CHAVE_PUBLICA = 'sb_publishable_kdsX0WeFrbjUXe4ojv2Waw_HrkAIb7v';

export const supabasePronto = !CHAVE_PUBLICA.startsWith('COLE_');

export const supabase = createClient(URL_PROJETO, CHAVE_PUBLICA, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});
