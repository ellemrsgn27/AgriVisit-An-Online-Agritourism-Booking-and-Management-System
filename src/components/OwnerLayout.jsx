import { useEffect, useMemo, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useTheme } from '../context/ThemeContext.jsx';
import { getAccountInitials, useAuth } from '../context/AuthContext.jsx';
import { fetchOwnerWorkspace } from '../lib/owner.js';
import { computeRatingSummary, fetchFarmReviews } from '../lib/reviews.js';
import AviOwnerDrawer, { AviEmblem } from './AviOwnerDrawer.jsx';
import BrandLogo from './BrandLogo.jsx';
import { LayoutDashboard, Sprout, Compass, CalendarCheck, QrCode, Star, BarChart3, Sun, Moon, LogOut } from 'lucide-react';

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

function formatFarmBadge(status) {
  if (status === 'approved') return { label: 'Farm approved', className: 'booking-status booking-status--valid' };
  if (status === 'pending') return { label: 'Under review', className: 'booking-status booking-status--pending' };
  if (status === 'rejected') return { label: 'Needs update', className: 'booking-status booking-status--cancelled' };
  return { label: 'Setup pending', className: 'booking-status booking-status--pending' };
}

export default function OwnerLayout({ title, children }) {
  const { theme, toggleTheme } = useTheme();
  const { user, account, signOut } = useAuth();
  const navigate = useNavigate();
  const [aviOpen, setAviOpen] = useState(false);
  const [workspace, setWorkspace] = useState(null);
  const [reviewData, setReviewData] = useState({ reviews: [], ratingSummary: null });

  const ownerName = account
    ? `${account.first_name} ${account.last_name}`.trim()
    : 'Farm owner';
  const ownerInitials = getAccountInitials(account, user);

  useEffect(() => {
    let active = true;
    async function loadLiveContext() {
      if (!account?.id) {
        setWorkspace(null);
        setReviewData({ reviews: [], ratingSummary: null });
        return;
      }
      const { data } = await fetchOwnerWorkspace(account.id);
      if (!active || !data) return;
      setWorkspace(data);

      if (data.farm?.id) {
        const { data: revData } = await fetchFarmReviews(data.farm.id);
        if (!active || !revData) return;
        const reviews = revData.reviews || [];
        setReviewData({
          reviews,
          ratingSummary: computeRatingSummary(reviews),
        });
      } else {
        setReviewData({ reviews: [], ratingSummary: null });
      }
    }
    loadLiveContext();
    return () => {
      active = false;
    };
  }, [account?.id]);

  const liveFarm = workspace?.farm || null;
  const farmBadge = formatFarmBadge(liveFarm?.status);
  const aviFarmContext = useMemo(
    () => ({
      ...(liveFarm || {}),
      ownerId: account?.id || liveFarm?.ownerId || null,
      owner: ownerName,
      experiences: workspace?.experiences || [],
      bookings: workspace?.bookings || [],
      openingDays: workspace?.openingDays || [],
      categories: workspace?.categories || [],
      reviews: reviewData.reviews || [],
      ratingSummary: reviewData.ratingSummary || null,
    }),
    [liveFarm, account?.id, ownerName, workspace, reviewData],
  );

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
        <NavLink className="brand brand--console" to="/" aria-label="AgriVisit home">
          <BrandLogo size="md" showTagline />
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
          <div className="console-account__profile">
            <span className="console-account__avatar">{ownerInitials}</span>
            <div className="console-account__meta">
              <p className="console-account__name">{ownerName}</p>
              <p className="console-account__role">
                {liveFarm?.city ? `Farm owner · ${liveFarm.city}` : 'Farm owner'}
              </p>
            </div>
          </div>
          <button className="console-account__exit" type="button" onClick={handleSignOut}>
            <LogOut size={15} strokeWidth={1.8} aria-hidden="true" />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <div className="console-main">
        <header className="console-topbar">
          <p className="console-topbar__crumb">
            <span>{title}</span>
            {liveFarm?.name ? ` · ${liveFarm.name}` : ''}
          </p>
          <div className="console-topbar__actions">
            <span className={farmBadge.className}>{farmBadge.label}</span>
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

      <AviOwnerDrawer open={aviOpen} onClose={() => setAviOpen(false)} farmContext={aviFarmContext} />
    </section>
  );
}
