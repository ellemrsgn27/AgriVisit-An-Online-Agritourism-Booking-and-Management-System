import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (import.meta.env.DEV && (!supabaseUrl || !supabaseAnonKey)) {
  const missing = [
    !supabaseUrl && 'VITE_SUPABASE_URL',
    !supabaseAnonKey && 'VITE_SUPABASE_ANON_KEY',
  ].filter(Boolean);

  throw new Error(
    `Missing Supabase environment variable(s): ${missing.join(', ')}. Check .env.local at the repository root.`
  );
}

export const supabase = createClient(supabaseUrl ?? '', supabaseAnonKey ?? '');

export async function checkSupabaseConnection() {
  const { data, error } = await supabase.from('categories').select('id').limit(1);

  if (error) {
    console.error('[Supabase] Connection check failed:', error.message, error);
    return { ok: false, error };
  }

  console.info('[Supabase] Connected cleanly. Categories check:', data);
  return { ok: true, data };
}
