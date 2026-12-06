import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import BrandLogo from '../components/BrandLogo.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import { formatAuthError, useAuth } from '../context/AuthContext.jsx';
import '../register.css';

export default function TouristRegisterPage() {
  const navigate = useNavigate();
  const { signUp } = useAuth();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmationMessage, setConfirmationMessage] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (!agreed) return;
    setError('');
    setConfirmationMessage('');

    if (password.length < 12) {
      setError('Password must be at least 12 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match. Please re-enter your password.');
      return;
    }

    setSubmitting(true);
    const { needsEmailConfirmation, error: signUpError } = await signUp({
      firstName,
      lastName,
      email,
      phone,
      password,
      role: 'tourist',
    });

    if (signUpError) {
      setError(formatAuthError(signUpError));
      setSubmitting(false);
      return;
    }

    if (needsEmailConfirmation) {
      setConfirmationMessage(
        `Account created for ${email.trim()}. Check your inbox to confirm your email address, then log in.`
      );
      setSubmitting(false);
      return;
    }

    navigate('/bookings', { replace: true });
  }

  return (
    <Layout>
      <div className="reg-shell">
        <div className="reg-split">
          <aside className="reg-story">
            <img
              className="reg-story__photo"
              src="/images/story/farm-landscape.jpg"
              alt=""
              aria-hidden="true"
            />
            <span className="reg-badge">Good days grow here</span>
            <div className="reg-story__body">
              <p className="reg-story__eyebrow">Real farms · Real connections</p>
              <h2 className="reg-story__heading">
                Discover &amp; manage local farm visits.
              </h2>
              <p className="reg-story__text">
                Connect directly with verified farms and manage your bookings in one place.
              </p>
            </div>
          </aside>

          <section className="reg-panel">
            <BrandLogo size="sm" showTagline className="auth-brand" />
            <p className="reg-panel__eyebrow">Tourist registration</p>
            <h1 className="reg-panel__heading">Create a tourist account</h1>
            <p className="reg-panel__text">
              Book farm visits and manage your QR day passes.
            </p>

            <div className="reg-role-cards">
              <button type="button" className="reg-role-card is-selected" aria-pressed="true">
                Tourist · Selected
              </button>
              <Link className="reg-role-card" to="/register/owner">
                Farm owner →
              </Link>
            </div>

            {error && (
              <div className="auth-alert auth-alert--error" role="alert">
                <span>{error}</span>
              </div>
            )}

            {confirmationMessage && (
              <div className="auth-alert auth-alert--success" role="status">
                <strong>Check your email</strong>
                <span>{confirmationMessage}</span>
                <div className="auth-alert__actions">
                  <Link className="auth-alert__action" to="/login">
                    Go to log in →
                  </Link>
                </div>
              </div>
            )}

            <form className="reg-form" onSubmit={handleSubmit}>
              <div className="reg-row">
                <div className="reg-field">
                  <label htmlFor="reg-first">First name</label>
                  <input
                    id="reg-first"
                    type="text"
                    placeholder="Your first name"
                    autoComplete="given-name"
                    value={firstName}
                    onChange={(event) => setFirstName(event.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
                <div className="reg-field">
                  <label htmlFor="reg-last">Last name</label>
                  <input
                    id="reg-last"
                    type="text"
                    placeholder="Your last name"
                    autoComplete="family-name"
                    value={lastName}
                    onChange={(event) => setLastName(event.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>

              <div className="reg-field">
                <label htmlFor="reg-email">Email address</label>
                <input
                  id="reg-email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={submitting}
                  required
                />
              </div>

              <div className="reg-field">
                <label htmlFor="reg-phone">Mobile number (optional)</label>
                <input
                  id="reg-phone"
                  type="tel"
                  placeholder="+63"
                  autoComplete="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  disabled={submitting}
                />
              </div>

              <div className="reg-field">
                <label htmlFor="reg-password">Password</label>
                <PasswordInput
                  id="reg-password"
                  placeholder="Create a password"
                  autoComplete="new-password"
                  minLength={12}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={submitting}
                  required
                />
                <p className="reg-hint">Use at least 12 characters. Never share your password.</p>
              </div>

              <div className="reg-field">
                <label htmlFor="reg-confirm">Confirm password</label>
                <PasswordInput
                  id="reg-confirm"
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  minLength={12}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  disabled={submitting}
                  required
                />
              </div>

              <label className="reg-check">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(event) => setAgreed(event.target.checked)}
                  disabled={submitting}
                  required
                />
                <span>
                  I agree to the <Link to="/terms">Terms of service</Link> and <Link to="/privacy">Privacy policy</Link>.
                </span>
              </label>

              <button className="reg-button reg-button--primary" type="submit" disabled={submitting}>
                {submitting ? 'Creating account…' : 'Create tourist account →'}
              </button>
              <Link className="reg-button reg-button--ghost" to="/login">
                Already registered? Log in
              </Link>
            </form>
          </section>
        </div>
      </div>
    </Layout>
  );
}
