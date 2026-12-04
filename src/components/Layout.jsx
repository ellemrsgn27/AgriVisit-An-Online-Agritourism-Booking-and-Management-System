import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import AiTripPlanner from './AiTripPlanner';
import {
  getAccountInitials,
  getDefaultRouteForAccount,
  useAuth,
} from '../context/AuthContext.jsx';
import BrandLogo from './BrandLogo.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import '../layout.css';

export default function Layout({ children }) {
  const [open, setOpen] = useState(false);
  const { user, account, role, status, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open]);

  const initials = getAccountInitials(account, user);
  const portalTarget = getDefaultRouteForAccount(account);
  const avatarTarget = role === 'tourist' ? '/bookings' : portalTarget;
  const isAdmin = Boolean(user && account?.role === 'admin');
  const ownerPortalLabel =
    role === 'owner'
      ? status === 'active'
        ? 'Owner workspace'
        : 'Approval pending'
      : null;

  async function handleSignOut() {
    setOpen(false);
    await signOut();
    navigate('/login');
  }

  return (
    <>
      <header className="site-header">
        <div className="site-header__inner">
          <Link className="brand" to="/" aria-label="AgriVisit home">
            <BrandLogo size="md" />
          </Link>

          <nav
            className={`primary-navigation${open ? ' is-open' : ''}`}
            aria-label="Primary"
            id="primary-navigation"
          >
            <NavLink className="primary-navigation__link" to="/" end onClick={() => setOpen(false)}>
              Home
            </NavLink>
            <NavLink
              className="primary-navigation__link"
              to="/discovery"
              onClick={() => setOpen(false)}
            >
              Explore farms
            </NavLink>
            <NavLink
              className="primary-navigation__link"
              to="/experiences"
              onClick={() => setOpen(false)}
            >
              Experiences
            </NavLink>
            <NavLink className="primary-navigation__link" to="/story" onClick={() => setOpen(false)}>
              Our story
            </NavLink>
            <NavLink className="primary-navigation__link" to="/bookings" onClick={() => setOpen(false)}>
              My bookings
            </NavLink>

            <div className="account-actions">
              {user ? (
                <>
                  {isAdmin ? (
                    <Link className="account-actions__admin-pill" to="/admin" onClick={() => setOpen(false)}>
                      Admin console
                    </Link>
                  ) : ownerPortalLabel ? (
                    <Link className="account-actions__host" to={portalTarget} onClick={() => setOpen(false)}>
                      {ownerPortalLabel}
                    </Link>
                  ) : (
                    <Link className="account-actions__host" to="/register/owner" onClick={() => setOpen(false)}>
                      Register your farm
                    </Link>
                  )}
                  <span className="account-actions__divider" aria-hidden="true"></span>
                  <button className="account-actions__link" type="button" onClick={handleSignOut}>
                    Log out
                  </button>
                  {account && (
                    <Link
                      className="visitor-avatar"
                      to={avatarTarget}
                      aria-label={`${account.first_name} ${account.last_name}`.trim() || 'Account'}
                      onClick={() => setOpen(false)}
                    >
                      {initials}
                    </Link>
                  )}
                </>
              ) : (
                <>
                  <Link className="account-actions__host" to="/register/owner" onClick={() => setOpen(false)}>
                    Register your farm
                  </Link>
                  <span className="account-actions__divider" aria-hidden="true"></span>
                  <Link className="account-actions__link" to="/login" onClick={() => setOpen(false)}>
                    Log in
                  </Link>
                </>
              )}
            </div>
          </nav>

          <div className="site-header__utilities">
            <ThemeToggle />

            <button
              className="nav-toggle"
              type="button"
              aria-expanded={open}
              aria-controls="primary-navigation"
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X size={21} strokeWidth={2.1} aria-hidden="true" /> : <Menu size={21} strokeWidth={2.1} aria-hidden="true" />}
            </button>
          </div>
        </div>
        {open && (
          <div
            className="nav-backdrop"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
        )}
      </header>

      <main id="main">{children}</main>

      <footer className="service-footer">
        <div className="service-footer__inner">
          <div className="service-footer__brand">
            <Link className="brand" to="/" aria-label="AgriVisit home">
              <BrandLogo size="sm" showTagline />
            </Link>
            <p className="service-footer__copy">
              &copy; {new Date().getFullYear()} AgriVisit &middot; Verified Philippine farm stays &amp; tours.
            </p>
          </div>
          <nav className="service-footer__links" aria-label="Footer">
            <Link to="/discovery">Explore farms</Link>
            <Link to="/experiences">Experiences</Link>
            <Link to="/story">Our story</Link>
            <Link to="/register/owner">Register your farm</Link>
          </nav>
        </div>
      </footer>

      <AiTripPlanner />
    </>
  );
}
