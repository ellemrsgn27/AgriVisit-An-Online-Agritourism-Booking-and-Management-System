import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import BrandLogo from '../components/BrandLogo.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import { formatAuthError, useAuth } from '../context/AuthContext.jsx';
import { supabase } from '../lib/supabase.js';

function readRecoveryUrlState() {
  if (typeof window === 'undefined') {
    return { urlError: '', hasRecoveryParams: false };
  }

  const searchParams = new URLSearchParams(window.location.search);
  const rawHash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  const hashParams = new URLSearchParams(rawHash);

  const rawError = searchParams.get('error') || hashParams.get('error');
  const rawErrorCode = searchParams.get('error_code') || hashParams.get('error_code');
  const rawErrorDesc =
    searchParams.get('error_description') || hashParams.get('error_description');

  const hasError = Boolean(rawError || rawErrorCode || rawErrorDesc);
  const urlError = hasError
    ? formatAuthError({
        message: rawErrorDesc || rawErrorCode || rawError || 'This password reset link has expired.',
      })
    : '';

  const hasRecoveryParams =
    Boolean(searchParams.get('code')) ||
    Boolean(hashParams.get('access_token')) ||
    searchParams.get('type') === 'recovery' ||
    hashParams.get('type') === 'recovery';

  return { urlError, hasRecoveryParams };
}

export default function ResetPasswordPage() {
  const navigate = useNavigate();
  const { passwordRecovery, updatePassword, signOut } = useAuth();

  const [viewState, setViewState] = useState('checking'); // 'checking' | 'ready' | 'invalid' | 'success'
  const [invalidMessage, setInvalidMessage] = useState(
    'This password reset link is invalid or has expired. Please request a new reset link.'
  );
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const viewStateRef = useRef('checking');
  const redirectTimerRef = useRef(null);

  const updateViewState = (nextState) => {
    viewStateRef.current = nextState;
    setViewState(nextState);
  };

  useEffect(() => {
    if (passwordRecovery && viewStateRef.current !== 'success') {
      updateViewState('ready');
    }
  }, [passwordRecovery]);

  useEffect(() => {
    let active = true;
    let fallbackTimer = null;
    const { urlError, hasRecoveryParams } = readRecoveryUrlState();

    if (urlError) {
      setInvalidMessage(urlError);
      updateViewState('invalid');
      return () => {
        active = false;
      };
    }

    if (passwordRecovery) {
      updateViewState('ready');
      return () => {
        active = false;
      };
    }

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active || viewStateRef.current === 'success') return;
      if (event === 'PASSWORD_RECOVERY') {
        updateViewState('ready');
      } else if (event === 'SIGNED_IN' && hasRecoveryParams && session?.user) {
        updateViewState('ready');
      }
    });

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active || viewStateRef.current === 'success') return;
        const activeSession = data?.session ?? null;

        if (activeSession?.user && hasRecoveryParams) {
          updateViewState('ready');
          return;
        }

        if (hasRecoveryParams) {
          fallbackTimer = window.setTimeout(async () => {
            if (!active || viewStateRef.current !== 'checking') return;
            const { data: retryData } = await supabase.auth.getSession();
            if (!active || viewStateRef.current !== 'checking') return;
            if (retryData?.session?.user) {
              updateViewState('ready');
            } else {
              updateViewState('invalid');
            }
          }, 1500);
          return;
        }

        fallbackTimer = window.setTimeout(() => {
          if (!active || viewStateRef.current !== 'checking') return;
          updateViewState('invalid');
        }, 250);
      })
      .catch(() => {
        if (!active || viewStateRef.current === 'success') return;
        updateViewState('invalid');
      });

    return () => {
      active = false;
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
      listener?.subscription?.unsubscribe();
    };
  }, [passwordRecovery]);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match. Please re-enter them.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: updateError } = await updatePassword(newPassword);
      if (updateError) {
        setError(formatAuthError(updateError));
        return;
      }

      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', '/reset-password');
      }

      updateViewState('success');
      await signOut().catch(() => {});

      redirectTimerRef.current = window.setTimeout(() => {
        navigate('/login', {
          replace: true,
          state: {
            notice: 'Your password has been updated. Log in with your new password.',
            noticeTone: 'success',
          },
        });
      }, 1600);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Layout>
      <div className="auth-shell auth-shell--login">
        <div className="auth-split auth-split--login">
          <aside className="auth-story auth-story--login">
            <img
              className="auth-story__photo"
              src="/images/story/farm-landscape.jpg"
              alt=""
              aria-hidden="true"
            />
            <div className="auth-story__content">
              <p className="auth-story__eyebrow">Account recovery · AgriVisit</p>
              <h2 className="auth-story__heading">
                Secure your account &amp; get back to the harvest.
              </h2>
              <p className="auth-story__text">
                Update your password to continue booking local farms or managing your grower listing.
              </p>
            </div>
          </aside>

          <section className="auth-form-panel">
            <BrandLogo size="sm" showTagline className="auth-brand" />

            {viewState === 'checking' && (
              <>
                <h1 className="auth-form-panel__heading">Verifying reset link…</h1>
                <p className="auth-form-panel__text">
                  Checking your password recovery session. This only takes a moment.
                </p>
              </>
            )}

            {viewState === 'invalid' && (
              <>
                <h1 className="auth-form-panel__heading">Reset link expired.</h1>
                <p className="auth-form-panel__text">
                  We could not verify a valid password recovery session from this link.
                </p>

                <div className="auth-alert auth-alert--warning" role="alert">
                  <strong>Reset link unavailable</strong>
                  <span>{invalidMessage}</span>
                </div>

                <div className="auth-recovery-actions">
                  <Link
                    className="button button--primary"
                    to="/login"
                    state={{ openForgotPassword: true }}
                  >
                    Request a new reset link
                  </Link>
                  <Link className="auth-recovery-back" to="/login">
                    ← Back to sign in
                  </Link>
                </div>
              </>
            )}

            {viewState === 'success' && (
              <>
                <h1 className="auth-form-panel__heading">Password updated.</h1>
                <p className="auth-form-panel__text">
                  Your new password is saved. Taking you back to sign in…
                </p>

                <div className="auth-alert auth-alert--success" role="status">
                  <strong>Success</strong>
                  <span>
                    Your password has been updated. Log in with your new password to continue.
                  </span>
                </div>

                <Link
                  className="button button--primary"
                  to="/login"
                  replace
                  state={{
                    notice: 'Your password has been updated. Log in with your new password.',
                    noticeTone: 'success',
                  }}
                >
                  Continue to sign in →
                </Link>
              </>
            )}

            {viewState === 'ready' && (
              <>
                <h1 className="auth-form-panel__heading">Set a new password.</h1>
                <p className="auth-form-panel__text">
                  Enter a new password of at least 6 characters for your AgriVisit account.
                </p>

                {error && (
                  <div className="auth-alert auth-alert--error" role="alert">
                    <span>{error}</span>
                  </div>
                )}

                <form className="auth-form" onSubmit={handleSubmit}>
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="reset-new-password">
                      New password
                    </label>
                    <PasswordInput
                      id="reset-new-password"
                      autoComplete="new-password"
                      minLength={6}
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      disabled={submitting}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="reset-confirm-password">
                      Confirm new password
                    </label>
                    <PasswordInput
                      id="reset-confirm-password"
                      autoComplete="new-password"
                      minLength={6}
                      value={confirmPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      disabled={submitting}
                      required
                    />
                  </div>
                  <button className="button button--primary" type="submit" disabled={submitting}>
                    {submitting ? 'Updating password…' : 'Update password'}
                  </button>
                </form>

                <p className="auth-hint">
                  Remembered your password? <Link to="/login">Back to sign in</Link>
                </p>
              </>
            )}
          </section>
        </div>
      </div>
    </Layout>
  );
}
