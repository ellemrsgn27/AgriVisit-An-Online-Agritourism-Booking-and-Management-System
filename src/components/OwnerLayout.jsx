import { useEffect, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { farm } from '../services/agriData.js';
import { useTheme } from '../context/ThemeContext.jsx';
import { getAccountInitials, useAuth } from '../context/AuthContext.jsx';
import AviOwnerDrawer, { AviEmblem } from './AviOwnerDrawer.jsx';
import { LayoutDashboard, Sprout, Compass, CalendarCheck, QrCode, Star, BarChart3, Sun, Moon } from 'lucide-react';

const navIcons = {
  Overview: LayoutDashboard,
  'Farm profile': Sprout,
  Experiences: Compass,
  Bookings: CalendarCheck,
  'QR check-in': QrCode,
  Reviews: Star,
  'Revenue dashboard': BarChart3,
};

const menu = [
  { group: 'Farm', items: [
    { to: '/owner/overview', label: 'Overview' },
    { to: '/owner/farm-profile', label: 'Farm profile' },
    { to: '/owner/experiences', label: 'Experiences' },
  ] },
  { group: 'Visits', items: [
    { to: '/owner/bookings', label: 'Bookings' },
    { to: '/owner/qr-checkin', label: 'QR check-in' },
    { to: '/owner/reviews', label: 'Reviews' },
  ] },
  { group: 'Business', items: [
    { to: '/owner/revenue', label: 'Revenue dashboard' },
  ] },
];

export default function OwnerLayout({ title, children }) {
  const { theme, toggleTheme } = useTheme();
  const { user, account, signOut } = useAuth();
  const navigate = useNavigate();
  const [aviOpen, setAviOpen] = useState(false);

  const ownerName = account
    ? `${account.first_name} ${account.last_name}`.trim()
    : farm.owner;
  const ownerInitials = getAccountInitials(account, user);

  async function handleSignOut() {
    await signOut();
    navigate('/login', { replace: true });
  }

  useEffect(() => {
    document.body.classList.add('is-console');
    return () => document.body.classList.remove('is-console');
  }, []);

  return (
    <section className="console" aria-label="Farm owner workspace">
      <aside className="console-sidebar">
        <NavLink className="brand brand--console" to="/">
          <span className="brand__wordmark">AgriVisit</span>
        </NavLink>

        <nav className="console-navigation" aria-label="Owner workspace">
          {menu.map((group) => (
            <div key={group.group}>
              <p className="console-navigation__group">{group.group}</p>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `console-navigation__link${isActive ? ' is-active' : ''}`
                  }
                >
                  {(() => { const NavIcon = navIcons[item.label]; return <NavIcon className="owner-nav-icon" size={18} strokeWidth={1.8} aria-hidden="true" />; })()}
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>

        <div className="console-account">
          <span className="console-account__avatar">{ownerInitials}</span>
          <div>
            <p className="console-account__name">{ownerName}</p>
            <p className="console-account__role">Farm owner &middot; Lipa</p>
          </div>
          <button className="console-account__exit" type="button" onClick={handleSignOut}>
            Log out
          </button>
        </div>
      </aside>

      <div className="console-main">
        <header className="console-topbar">
          <p className="console-topbar__crumb">
            <span>{title}</span> &middot; {farm.name}
          </p>
          <div className="console-topbar__actions">
            <span className="booking-status booking-status--valid">{farm.status}</span>
            <button
              className="avi-trigger"
              type="button"
              aria-expanded={aviOpen}
              onClick={() => setAviOpen(true)}
            >
              <AviEmblem className="avi-sparkle-icon" size={17} />
              Ask AVI
            </button>
            <button
              className="theme-toggle"
              type="button"
              aria-label="Toggle dark mode"
              aria-pressed={theme === 'dark'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? (
                <Sun size={18} strokeWidth={1.8} aria-hidden="true" />
              ) : (
                <Moon size={18} strokeWidth={1.8} aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        <div className="console-panel is-active">{children}</div>
      </div>

      <AviOwnerDrawer open={aviOpen} onClose={() => setAviOpen(false)} farmContext={farm} />
    </section>
  );
}
