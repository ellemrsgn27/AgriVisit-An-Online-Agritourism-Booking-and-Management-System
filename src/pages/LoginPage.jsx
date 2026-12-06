import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import BrandLogo from '../components/BrandLogo.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import {
  formatAuthError,
  getDefaultRouteForAccount,
  normalizeAccountRole,
  useAuth,
} from '../context/AuthContext.jsx';

function parseSafeRedirectTarget(location) {
  const from = location?.state?.from;
  if (from?.pathname && from.pathname !== '/login' && !from.pathname.startsWith('/register')) {
    return {
      pathname: from.pathname,
      search: from.search || '',
      state: from.state,
    };
  }

  const params = new URLSearchParams(location?.search || '');
  const rawRedirect = params.get('redirect') || '';
  if (rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')) {
    try {
      const parsed = new URL(rawRedirect, 'https://agrivisit.local');
      if (parsed.pathname !== '/login' && !parsed.pathname.startsWith('/register')) {
        return {
          pathname: parsed.pathname,
          search: parsed.search || '',
          state: undefined,
        };
      }
    } catch {
      // Ignore malformed redirect parameter
    }
  }

  return null;
}

export default function LoginPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, account, loading, passwordRecovery, signIn, signOut, resetPassword } = useAuth();

  const returnTarget = useMemo(() => parseSafeRedirectTarget(location), [location]);

  const [mode, setMode] = useState(location.state?.openForgotPassword ? 'forgot' : 'login');
  const [role, setRole] = useState(() =>
    location.state?.preferredRole === 'owner' || returnTarget?.pathname?.startsWith('/owner')
      ? 'owner'
      : 'tourist'
  );
  const [email, setEmail] = useState(location.state?.email || '');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(location.state?.notice || '');
  const [noticeTone, setNoticeTone] = useState(location.state?.noticeTone || 'warning');
  const [resetSending, setResetSending] = useState(false);
  const [resetError, setResetError] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');
  const roleGuardActiveRef = useRef(false);

  const accountRole = normalizeAccountRole(account?.role);

  const isPendingOwner =
    !submitting &&
    !loading &&
    Boolean(user) &&
    accountRole === 'owner' &&
    account?.status === 'pending';

  useEffect(() => {
    if (location.state?.openForgotPassword) {
      setMode('forgot');
      setResetError('');
      setResetSuccess('');
    }
    if (location.state?.notice) {
      setNotice(location.state.notice);
      setNoticeTone(location.state?.noticeTone || 'warning');
    }
    if (location.state?.email) {
      setEmail(location.state.email);
    }
  }, [location.state]);

  useEffect(() => {
    if (mode === 'forgot' || passwordRecovery) return;
    if (loading || submitting || roleGuardActiveRef.current || !user || !account) return;
    if (accountRole === 'owner' && account.status === 'pending') return;
    if (account.status !== 'active') return;

    if (returnTarget) {
      const fromPath = returnTarget.pathname;
      const canReturn =
        (accountRole === 'tourist' &&
          !fromPath.startsWith('/admin') &&
          !fromPath.startsWith('/owner')) ||
        (accountRole === 'owner' && fromPath.startsWith('/owner')) ||
        (accountRole === 'admin' && fromPath.startsWith('/admin') && fromPath !== '/admin/sign-in');
      if (canReturn) {
        navigate(`${fromPath}${returnTarget.search || ''}`, {
          replace: true,
          state: returnTarget.state,
        });
        return;
      }
    }

    navigate(getDefaultRouteForAccount(account), { replace: true });
  }, [
    mode,
    passwordRecovery,
    loading,
    submitting,
    user,
    account,
    accountRole,
    returnTarget,
    navigate,
  ]);

  function handleRoleSelect(nextRole) {
    setRole(nextRole);
    setError('');
  }

  function handleOpenForgotMode() {
    setError('');
    setNotice('');
    setResetError('');
    setResetSuccess('');
    setMode('forgot');
  }

  function handleBackToLogin() {
    setResetError('');
    setResetSuccess('');
    setMode('login');
  }

  async function handleResetSubmit(event) {
    event.preventDefault();
    setResetError('');
    setResetSuccess('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setResetError('Please enter your email address.');
      return;
    }

    setResetSending(true);
    try {
      const { error: requestError } = await resetPassword(trimmedEmail);
      if (requestError) {
        setResetError(formatAuthError(requestError));
        return;
      }
      setResetSuccess(
        'If an account exists for that email address, a password reset link has been sent. Check your inbox and spam folder.'
      );
    } finally {
      setResetSending(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    roleGuardActiveRef.current = true;
    setSubmitting(true);

    const { account: profile, error: signInError } = await signIn({ email, password });

    if (signInError) {
      roleGuardActiveRef.current = false;
      const formatted = formatAuthError(signInError);
      const lower = String(signInError?.message || '').toLowerCase();
      setError(
        lower.includes('rate limit') || lower.includes('too many requests')
          ? formatted
          : 'Invalid email or password.'
      );
      setSubmitting(false);
      return;
    }

    if (!profile) {
      await signOut();
      roleGuardActiveRef.current = false;
      setError('Invalid email or password.');
      setSubmitting(false);
      return;
    }

    const actualRole = normalizeAccountRole(profile.role);
    const expectedRole = role === 'owner' ? 'owner' : 'tourist';

    if (actualRole !== expectedRole) {
      await signOut();
      roleGuardActiveRef.current = false;
      setError('Invalid email or password.');
      setSubmitting(false);
      return;
    }

    if (profile.status === 'suspended') {
      await signOut();
      roleGuardActiveRef.current = false;
      setError('This account has been suspended. Please contact an administrator.');
      setSubmitting(false);
      return;
    }

    if (actualRole === 'owner' && profile.status === 'pending') {
      roleGuardActiveRef.current = false;
      setNoticeTone('warning');
      setNotice(
        'Your farm owner account is pending administrator approval. Access to the owner workspace unlocks once approved.'
      );
      setSubmitting(false);
      return;
    }

    if (profile.status !== 'active') {
      await signOut();
      roleGuardActiveRef.current = false;
      setError('Invalid email or password.');
      setSubmitting(false);
      return;
    }

    if (returnTarget) {
      const fromPath = returnTarget.pathname;
      const canReturn =
        (actualRole === 'tourist' &&
          !fromPath.startsWith('/admin') &&
          !fromPath.startsWith('/owner')) ||
        (actualRole === 'owner' && fromPath.startsWith('/owner'));
      if (canReturn) {
        roleGuardActiveRef.current = false;
        navigate(`${fromPath}${returnTarget.search || ''}`, {
          replace: true,
          state: returnTarget.state,
        });
        return;
      }
    }

    roleGuardActiveRef.current = false;
    navigate(getDefaultRouteForAccount(profile), { replace: true });
  }

  async function handleSignOut() {
    setError('');
    setNotice('');
    roleGuardActiveRef.current = false;
    await signOut();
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
              <p className="auth-story__eyebrow">Real farms · Real connections</p>
              <h2 className="auth-story__heading">
                Discover &amp; manage local farm visits.
              </h2>
              <p className="auth-story__text">
                Connect directly with verified farms and manage your bookings in one place.
              </p>
            </div>
          </aside>

          <section className="auth-form-panel">
            <BrandLogo size="sm" showTagline className="auth-brand" />

            {mode === 'forgot' ? (
              <>
                <button
                  type="button"
                  className="auth-recovery-back"
                  onClick={handleBackToLogin}
                  disabled={resetSending}
                >
                  ← Back to sign in
                </button>
                <h1 className="auth-form-panel__heading">Reset your password.</h1>
                <p className="auth-form-panel__text">
                  Enter your account email address and we will send you a link to set a new password.
                </p>

                {resetSuccess && (
                  <div className="auth-alert auth-alert--success" role="status">
                    <span>{resetSuccess}</span>
                  </div>
                )}

                {resetError && (
                  <div className="auth-alert auth-alert--error" role="alert">
                    <span>{resetError}</span>
                  </div>
                )}

                <form className="auth-form" onSubmit={handleResetSubmit}>
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="reset-email">
                      Email address
                    </label>
                    <input
                      id="reset-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      disabled={resetSending}
                      required
                    />
                  </div>
                  <button className="button button--primary" type="submit" disabled={resetSending}>
                    {resetSending ? 'Sending reset link…' : 'Send reset link'}
                  </button>
                </form>
              </>
            ) : (
              <>
                <h1 className="auth-form-panel__heading">Welcome back.</h1>
                <p className="auth-form-panel__text">Log in to pick up where you left off.</p>

                <div className="auth-role-switch" role="tablist" aria-label="Log in as">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={role === 'tourist'}
                    className={`auth-role-switch__option${role === 'tourist' ? ' is-active' : ''}`}
                    onClick={() => handleRoleSelect('tourist')}
                  >
                    <Icon name="sprout" /> Tourist
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={role === 'owner'}
                    className={`auth-role-switch__option${role === 'owner' ? ' is-active' : ''}`}
                    onClick={() => handleRoleSelect('owner')}
                  >
                    <Icon name="leaf-check" /> Farm owner
                  </button>
                </div>

                {isPendingOwner && (
                  <div className="auth-alert auth-alert--warning" role="status">
                    <strong>Approval pending</strong>
                    <span>
                      Signed in as {account.first_name} {account.last_name} ({account.email}). Your farm owner
                      account is awaiting administrator approval before you can open the owner workspace.
                    </span>
                    <div className="auth-alert__actions">
                      <Link className="auth-alert__action" to="/pending">
                        View approval status →
                      </Link>
                      <Link className="auth-alert__action" to="/">
                        Explore farms
                      </Link>
                      <button className="auth-alert__action" type="button" onClick={handleSignOut}>
                        Log out
                      </button>
                    </div>
                  </div>
                )}

                {!isPendingOwner && notice && (
                  <div
                    className={`auth-alert ${
                      noticeTone === 'success' ? 'auth-alert--success' : 'auth-alert--warning'
                    }`}
                    role="status"
                  >
                    <span>{notice}</span>
                  </div>
                )}

                {error && (
                  <div className="auth-alert auth-alert--error" role="alert">
                    <span>{error}</span>
                  </div>
                )}

                <form className="auth-form" onSubmit={handleSubmit}>
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="login-email">
                      Email address
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      disabled={submitting}
                      required
                    />
                  </div>
                  <div className="form-field">
                    <div className="auth-field__label-row">
                      <label className="form-field__label" htmlFor="login-password">
                        Password
                      </label>
                      <button
                        type="button"
                        className="auth-forgot-link"
                        onClick={handleOpenForgotMode}
                        disabled={submitting}
                      >
                        Forgot password?
                      </button>
                    </div>
                    <PasswordInput
                      id="login-password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      disabled={submitting}
                      required
                    />
                  </div>
                  <button className="button button--primary" type="submit" disabled={submitting}>
                    {submitting
                      ? 'Logging in…'
                      : role === 'tourist'
                        ? 'Log in as tourist'
                        : 'Log in as farm owner'}
                  </button>
                </form>

                <p className="auth-hint">
                  New to AgriVisit? <Link to="/register/tourist">Create an account</Link>
                </p>
                <p className="auth-hint">
                  Want to host? <Link to="/register/owner">Register your farm →</Link>
                </p>
              </>
            )}
          </section>
        </div>
      </div>
    </Layout>
  );
}
