import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import BrandLogo from '../../components/BrandLogo.jsx';
import PasswordInput from '../../components/PasswordInput.jsx';
import { formatAuthError, useAuth } from '../../context/AuthContext.jsx';
import '../../components/AdminLayout.css';
import './AdminSignIn.css';

export default function AdminSignInPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, account, loading, signIn, signOut } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(location.state?.notice || '');

  useEffect(() => {
    if (loading || !user || !account) return;
    if (account.role === 'admin' && account.status === 'active') {
      const target = location.state?.from?.pathname;
      navigate(target && target.startsWith('/admin') && target !== '/admin/sign-in' ? target : '/admin/overview', {
        replace: true,
      });
    }
  }, [loading, user, account, location.state, navigate]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    const { account: profile, error: signInError } = await signIn({ email, password });

    if (signInError) {
      setError(formatAuthError(signInError));
      setSubmitting(false);
      return;
    }

    if (!profile || profile.role !== 'admin' || profile.status !== 'active') {
      await signOut();
      setError('This account does not have active administrator access.');
      setSubmitting(false);
      return;
    }

    const target = location.state?.from?.pathname;
    navigate(target && target.startsWith('/admin') && target !== '/admin/sign-in' ? target : '/admin/overview', {
      replace: true,
    });
  }

  return (
    <div className="admin-signin">
      <header className="admin-signin__top">
        <NavLink className="admin-brand admin-brand--light" to="/" aria-label="AgriVisit home">
          <BrandLogo size="md" showTagline />
        </NavLink>
      </header>

      <div className="admin-signin__body">
        <aside className="admin-signin__photo">
          <img src="/images/admin/countryside.jpg" alt="" />
          <span className="admin-signin__badge">
            <Icon name="sprout" />
            Good days grow here
          </span>
          <div className="admin-signin__story">
            <p className="admin-signin__eyebrow">Real farms. Real connections.</p>
            <h1>A growing community, well cared for.</h1>
            <p>For the people who help every farm and every visitor find their place.</p>
          </div>
        </aside>

        <div className="admin-signin__form">
          <p className="admin-eyebrow">AgriVisit &middot; Administrator access</p>
          <h2>Keep the community growing well.</h2>
          <p className="admin-note">Sign in with an account that has already been granted administrator access.</p>

          <div className="admin-callout">
            <Icon name="info" />
            <div>
              <strong>Authorized administrators only</strong>
              <p>
                This sign-in does not create an administrator account. Access is assigned by an authorized
                administrator through Users &amp; roles.
              </p>
            </div>
          </div>

          {error && (
            <div className="auth-alert auth-alert--error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <form className="admin-signin__fields" onSubmit={handleSubmit}>
            <div className="admin-field">
              <label htmlFor="admin-email">Administrator email</label>
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                placeholder="you@agrivisit.ph"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={submitting}
                required
              />
            </div>
            <div className="admin-field">
              <label htmlFor="admin-password">Password</label>
              <PasswordInput
                id="admin-password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={submitting}
                required
              />
            </div>

            <button className="admin-button admin-button--primary" type="submit" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in to administrator console →'}
            </button>
          </form>

          <p className="admin-note">
            Administrative actions are recorded in the activity log. Sessions follow the administrator
            inactivity policy. Never use a shared account or share your password.
          </p>
          <p className="admin-note">Need administrative access? Contact an existing platform administrator.</p>
        </div>
      </div>

      <footer className="admin-signin__footer">
        <p>&copy; 2026 AgriVisit. Growing good things, together.</p>
        <div>
          <span>Privacy policy</span>
          <span>Terms of service</span>
        </div>
      </footer>
    </div>
  );
}
