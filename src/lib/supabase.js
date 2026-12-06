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

const INTERNAL_ERROR_PATTERNS = [
  /relation\s+"[^"]+"/i,
  /column\s+"[^"]+"/i,
  /schema\s+"[^"]+"/i,
  /schema\s+cache/i,
  /violates\s+(?:check|foreign key|unique|not-null)\s+constraint/i,
  /duplicate\s+key\s+value/i,
  /row-level\s+security/i,
  /\brls\b/i,
  /\bpgrst\d*\b/i,
  /\bsqlstate\b/i,
  /\bpostgres(?:ql)?\b/i,
  /\bjwt\b/i,
  /permission\s+denied\s+for/i,
  /invalid\s+input\s+syntax\s+for\s+type/i,
  /\[(?:storage|db)\.[a-z_]+/i,
  /\bpublic\.[a-z_]+\b/i,
  /\bstorage\.objects\b/i,
  /\bsupabase\/\d+_[a-z0-9_]+\.sql\b/i,
  /\bfarm-(?:photos|documents)\b/i,
  /\bexperience-photos\b/i,
  /bucket\s+not\s+found/i,
  /could\s+not\s+find\s+the\s+function/i,
];

export function sanitizeErrorMessage(
  error,
  fallback = 'Something went wrong. Please try again.'
) {
  if (!error) return fallback;

  console.error('[AgriVisit]', error);

  const raw =
    typeof error === 'string'
      ? error.trim()
      : String(error?.message || '').trim();

  if (!raw) return fallback;

  const lower = raw.toLowerCase();
  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    return 'Unable to reach AgriVisit right now. Check your connection and try again.';
  }

  if (
    error?.code &&
    /^(?:22|23|42|PGRST)/i.test(String(error.code))
  ) {
    return fallback;
  }

  if (INTERNAL_ERROR_PATTERNS.some((pattern) => pattern.test(raw))) {
    return fallback;
  }

  if (raw.length > 220) {
    return fallback;
  }

  return raw;
}

