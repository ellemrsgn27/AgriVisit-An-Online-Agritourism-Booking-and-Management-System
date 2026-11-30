import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';

const ACCOUNT_COLUMNS = 'id, first_name, last_name, email, phone, role, status, created_at';

const AuthContext = createContext({
  session: null,
  user: null,
  account: null,
  role: null,
  status: null,
  loading: true,
  signIn: async () => ({ data: null, account: null, error: null }),
  signUp: async () => ({ data: null, account: null, needsEmailConfirmation: false, error: null }),
  signOut: async () => ({ error: null }),
  refreshAccount: async () => null,
});

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function getDefaultRouteForAccount(account) {
  if (!account) return '/login';
  if (account.role === 'admin') return '/admin/overview';
  if (account.role === 'owner') {
    return account.status === 'active' ? '/owner/overview' : '/pending';
  }
  return '/bookings';
}

export function getAccountInitials(account, user) {
  const first = account?.first_name?.trim()?.[0] || '';
  const last = account?.last_name?.trim()?.[0] || '';
  if (first || last) return `${first}${last}`.toUpperCase();
  const emailChar = (account?.email || user?.email || 'AV').trim().slice(0, 2);
  return emailChar.toUpperCase();
}

export function formatAuthError(error) {
  const message = error?.message || 'Something went wrong. Please try again.';
  const normalized = message.toLowerCase();

  if (normalized.includes('invalid login credentials')) {
    return 'Incorrect email address or password. Please try again.';
  }
  if (normalized.includes('email not confirmed')) {
    return 'Please confirm your email address from your inbox before logging in.';
  }
  if (normalized.includes('user already registered')) {
    return 'An account with this email address already exists. Try logging in instead.';
  }
  if (normalized.includes('password should be at least')) {
    return 'Please choose a stronger password that meets the minimum length requirement.';
  }
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }

  return message;
}

async function fetchAccountWithRetry(userId, { retries = 4, delayMs = 250 } = {}) {
  if (!userId) return null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const { data, error } = await supabase
      .from('accounts')
      .select(ACCOUNT_COLUMNS)
      .eq('id', userId)
      .maybeSingle();

    if (data) return data;
    if (attempt < retries) {
      await delay(delayMs * (attempt + 1));
    } else if (error) {
      console.error('[Auth] Failed to load account profile:', error.message);
    }
  }

  return null;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [account, setAccount] = useState(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const fetchIdRef = useRef(0);

  const loadAccount = useCallback(async (userId, options) => {
    const requestId = ++fetchIdRef.current;

    if (!userId) {
      setAccount(null);
      setAccountLoading(false);
      return null;
    }

    setAccountLoading(true);
    const profile = await fetchAccountWithRetry(userId, options);

    if (fetchIdRef.current === requestId) {
      setAccount(profile);
      setAccountLoading(false);
    }

    return profile;
  }, []);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.error('[Auth] Session bootstrap failed:', error.message);
        }
        const initialSession = data?.session ?? null;
        setSession(initialSession);
        if (initialSession?.user?.id) {
          setAccountLoading(true);
        }
        setSessionReady(true);
      })
      .catch((err) => {
        if (!active) return;
        console.error('[Auth] Session bootstrap error:', err);
        setSessionReady(true);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      if (nextSession?.user?.id) {
        setAccountLoading(true);
      } else {
        fetchIdRef.current += 1;
        setAccount(null);
        setAccountLoading(false);
      }
      setSessionReady(true);
    });

    return () => {
      active = false;
      subscription?.subscription?.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!sessionReady) return;
    if (!userId) {
      setAccount(null);
      setAccountLoading(false);
      return;
    }

    loadAccount(userId, { retries: 4, delayMs: 250 });
  }, [sessionReady, userId, loadAccount]);

  const signIn = useCallback(
    async ({ email, password }) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        return { data: null, account: null, error };
      }

      const nextSession = data?.session ?? null;
      const nextUserId = data?.user?.id ?? nextSession?.user?.id ?? null;
      setSession(nextSession);

      const profile = nextUserId
        ? await loadAccount(nextUserId, { retries: 4, delayMs: 250 })
        : null;

      return { data, account: profile, error: null };
    },
    [loadAccount]
  );

  const signUp = useCallback(
    async ({ email, password, firstName, lastName, phone = '', role = 'tourist' }) => {
      const normalizedRole = role === 'owner' ? 'owner' : 'tourist';
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            phone: phone.trim() || null,
            role: normalizedRole,
          },
        },
      });

      if (error) {
        return { data: null, account: null, needsEmailConfirmation: false, error };
      }

      const nextSession = data?.session ?? null;
      const nextUserId = data?.user?.id ?? null;

      if (!nextSession || !nextUserId) {
        return { data, account: null, needsEmailConfirmation: true, error: null };
      }

      setSession(nextSession);
      const profile = await loadAccount(nextUserId, { retries: 6, delayMs: 300 });

      return { data, account: profile, needsEmailConfirmation: false, error: null };
    },
    [loadAccount]
  );

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    fetchIdRef.current += 1;
    setSession(null);
    setAccount(null);
    setAccountLoading(false);
    return { error };
  }, []);

  const refreshAccount = useCallback(async () => {
    if (!userId) return null;
    return loadAccount(userId, { retries: 2, delayMs: 200 });
  }, [userId, loadAccount]);

  const user = session?.user ?? null;
  const role = account?.role ?? null;
  const status = account?.status ?? null;
  const loading = !sessionReady || accountLoading;

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        account,
        role,
        status,
        loading,
        signIn,
        signUp,
        signOut,
        refreshAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
