import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { sanitizeErrorMessage, supabase } from '../lib/supabase.js';
import { ensureOwnerFarmSynced, isOwnerRegistrationActive } from '../lib/owner.js';

const ACCOUNT_COLUMNS = 'id, first_name, last_name, email, phone, role, status, created_at';

const AuthContext = createContext({
  session: null,
  user: null,
  account: null,
  role: null,
  status: null,
  loading: true,
  passwordRecovery: false,
  signIn: async () => ({ data: null, account: null, error: null }),
  signUp: async () => ({ data: null, account: null, needsEmailConfirmation: false, error: null }),
  signOut: async () => ({ error: null }),
  resetPassword: async () => ({ error: null }),
  updatePassword: async () => ({ data: null, error: null }),
  refreshAccount: async () => null,
});

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function normalizeAccountRole(role) {
  const value = String(role || '').trim().toLowerCase();
  if (value === 'farm_owner') return 'owner';
  return value || null;
}

export function getDefaultRouteForAccount(account) {
  if (!account) return '/login';
  const role = normalizeAccountRole(account.role);
  if (role === 'admin') return '/admin';
  if (role === 'owner') {
    return account.status === 'active' ? '/owner' : '/pending';
  }
  return '/';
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

  if (
    normalized.includes('invalid login credentials') ||
    normalized.includes('invalid credentials') ||
    normalized.includes('user not found') ||
    normalized.includes('invalid email') ||
    normalized.includes('wrong password')
  ) {
    return 'Invalid email or password.';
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
  if (normalized.includes('new password should be different') || normalized.includes('same password')) {
    return 'Please choose a new password that is different from your current password.';
  }
  if (normalized.includes('expired') || normalized.includes('otp_expired')) {
    return 'This password reset link has expired. Please request a new reset link.';
  }
  if (normalized.includes('auth session missing')) {
    return 'Your password reset session is missing or expired. Please request a new reset link.';
  }
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }

  return sanitizeErrorMessage(error, 'Something went wrong. Please try again.');
}

async function fetchAccountWithRetry(userId, { retries = 4, delayMs = 250 } = {}) {
  if (!userId) return null;

  try {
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
  } catch (err) {
    console.error('[Auth] Failed to fetch account profile:', err);
  }

  return null;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [account, setAccount] = useState(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [accountLoading, setAccountLoading] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const fetchIdRef = useRef(0);
  const activeUserIdRef = useRef(null);
  const accountRef = useRef(null);
  const sessionUserRef = useRef(null);
  const initialHydrationDoneRef = useRef(false);
  const skipFarmSyncUntilRef = useRef(0);

  const loadAccount = useCallback(
    async (
      userId,
      { retries = 4, delayMs = 250, silent = false, sessionUser = null, skipFarmSync = false } = {}
    ) => {
      const requestId = ++fetchIdRef.current;

      if (!userId) {
        accountRef.current = null;
        setAccount(null);
        setAccountLoading(false);
        return null;
      }

      const needsAccountHydration = accountRef.current?.id !== userId;
      const shouldShowLoading = !silent || needsAccountHydration;
      if (shouldShowLoading) {
        setAccountLoading(true);
      }

      try {
        const profile = await fetchAccountWithRetry(userId, { retries, delayMs });

        if (fetchIdRef.current === requestId) {
          if (profile || accountRef.current?.id !== userId) {
            accountRef.current = profile;
            setAccount(profile);
          }
        }

        if (
          profile?.role === 'owner' &&
          !skipFarmSync &&
          !isOwnerRegistrationActive() &&
          Date.now() > skipFarmSyncUntilRef.current
        ) {
          const authUser = sessionUser || sessionUserRef.current;
          if (authUser?.id === userId) {
            ensureOwnerFarmSynced(authUser, profile).catch(() => {});
          }
        }

        return profile;
      } catch (err) {
        console.error('[Auth] Unexpected error loading account profile:', err);
        return null;
      } finally {
        if (!silent) {
          initialHydrationDoneRef.current = true;
        }
        if (fetchIdRef.current === requestId) {
          setAccountLoading(false);
        }
      }
    },
    []
  );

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
        const initialUserId = initialSession?.user?.id ?? null;
        activeUserIdRef.current = initialUserId;
        sessionUserRef.current = initialSession?.user ?? null;
        setSession(initialSession);
        if (initialUserId && accountRef.current?.id !== initialUserId) {
          setAccountLoading(true);
        } else {
          initialHydrationDoneRef.current = true;
          setAccountLoading(false);
        }
        setSessionReady(true);
      })
      .catch((err) => {
        if (!active) return;
        console.error('[Auth] Session bootstrap error:', err);
        initialHydrationDoneRef.current = true;
        setAccountLoading(false);
        setSessionReady(true);
      });

    const { data: subscription } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setPasswordRecovery(false);
      }
      const nextUserId = nextSession?.user?.id ?? null;
      const previousUserId = activeUserIdRef.current;
      activeUserIdRef.current = nextUserId;
      sessionUserRef.current = nextSession?.user ?? null;
      setSession(nextSession ?? null);

      if (!nextUserId) {
        fetchIdRef.current += 1;
        accountRef.current = null;
        setAccount(null);
        setAccountLoading(false);
        setPasswordRecovery(false);
        initialHydrationDoneRef.current = true;
        setSessionReady(true);
        return;
      }

      if (event === 'TOKEN_REFRESHED' || nextUserId === previousUserId) {
        setSessionReady(true);
        loadAccount(nextUserId, {
          retries: 2,
          delayMs: 200,
          silent: true,
          sessionUser: nextSession?.user ?? null,
        });
        return;
      }

      if (accountRef.current?.id !== nextUserId) {
        setAccountLoading(true);
      }
      setSessionReady(true);
    });

    return () => {
      active = false;
      subscription?.subscription?.unsubscribe();
    };
  }, [loadAccount]);

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!sessionReady) return;
    if (!userId) {
      accountRef.current = null;
      setAccount(null);
      setAccountLoading(false);
      return;
    }

    const isDifferentAccount = accountRef.current?.id !== userId;
    loadAccount(userId, {
      retries: 4,
      delayMs: 250,
      silent: initialHydrationDoneRef.current && !isDifferentAccount,
      sessionUser: session?.user ?? null,
    });
  }, [sessionReady, userId, session?.user, loadAccount]);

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
      activeUserIdRef.current = nextUserId;
      sessionUserRef.current = nextSession?.user ?? data?.user ?? null;
      setSession(nextSession);

      const profile = nextUserId
        ? await loadAccount(nextUserId, {
            retries: 4,
            delayMs: 250,
            silent: true,
            sessionUser: nextSession?.user ?? data?.user ?? null,
          })
        : null;

      return { data, account: profile, error: null };
    },
    [loadAccount]
  );

  const signUp = useCallback(
    async ({
      email,
      password,
      firstName,
      lastName,
      phone = '',
      role = 'tourist',
      metadata = {},
      skipFarmSync = false,
    }) => {
      const normalizedRole = role === 'owner' ? 'owner' : 'tourist';
      if (skipFarmSync && normalizedRole === 'owner') {
        skipFarmSyncUntilRef.current = Date.now() + 20000;
      }

      const cleanMetadata = {};
      if (metadata && typeof metadata === 'object') {
        Object.entries(metadata).forEach(([key, value]) => {
          if (value !== undefined && value !== null && String(value).trim() !== '') {
            cleanMetadata[key] = typeof value === 'string' ? value.trim() : value;
          }
        });
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            ...cleanMetadata,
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

      activeUserIdRef.current = nextUserId;
      sessionUserRef.current = nextSession?.user ?? data?.user ?? null;
      setSession(nextSession);
      const profile = await loadAccount(nextUserId, {
        retries: 6,
        delayMs: 300,
        silent: true,
        sessionUser: nextSession?.user ?? data?.user ?? null,
        skipFarmSync,
      });

      return { data, account: profile, needsEmailConfirmation: false, error: null };
    },
    [loadAccount]
  );

  const resetPassword = useCallback(async (email) => {
    const cleanEmail = String(email || '').trim();
    if (!cleanEmail) {
      return { error: new Error('Please enter your email address.') };
    }
    const redirectTo =
      typeof window !== 'undefined' ? `${window.location.origin}/reset-password` : undefined;
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo,
    });
    return { error };
  }, []);

  const updatePassword = useCallback(async (newPassword) => {
    const { data, error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (!error) {
      setPasswordRecovery(false);
    }
    return { data, error };
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    fetchIdRef.current += 1;
    activeUserIdRef.current = null;
    accountRef.current = null;
    setSession(null);
    setAccount(null);
    setAccountLoading(false);
    setPasswordRecovery(false);
    return { error };
  }, []);

  const refreshAccount = useCallback(async () => {
    if (!userId) return null;
    return loadAccount(userId, { retries: 2, delayMs: 200, silent: true });
  }, [userId, loadAccount]);

  const user = session?.user ?? null;
  const role = normalizeAccountRole(account?.role);
  const status = account?.status ?? null;
  const loading =
    !sessionReady ||
    (!initialHydrationDoneRef.current && accountLoading) ||
    Boolean(userId && account?.id !== userId && accountLoading);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        account,
        role,
        status,
        loading,
        passwordRecovery,
        signIn,
        signUp,
        signOut,
        resetPassword,
        updatePassword,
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
