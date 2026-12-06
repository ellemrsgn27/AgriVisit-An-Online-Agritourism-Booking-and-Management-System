import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  Compass,
  Info,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Settings,
  Sprout,
  X,
} from 'lucide-react';
import AiTripPlanner from './AiTripPlanner';
import {
  getAccountInitials,
  getDefaultRouteForAccount,
  normalizeAccountRole,
  useAuth,
} from '../context/AuthContext.jsx';
import { BOOKINGS_UPDATED_EVENT, fetchTouristBookings } from '../lib/bookings.js';
import BrandLogo from './BrandLogo.jsx';
import NotificationBell from './NotificationBell.jsx';
import ProfileMenu from './ProfileMenu.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import '../layout.css';

export default function Layout({ children }) {
  const [open, setOpen] = useState(false);
  const [mobileAccountOpen, setMobileAccountOpen] = useState(false);
  const [bookingRows, setBookingRows] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const { user, account, role, status, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
    setMobileAccountOpen(false);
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
  const normalizedRole = normalizeAccountRole(role || account?.role || 'tourist');
  const isAdmin = Boolean(user && normalizedRole === 'admin');
  const isOwner = Boolean(user && normalizedRole === 'owner');
  const showBookingsNav = !user || normalizedRole === 'tourist';

  useEffect(() => {
    let active = true;
    async function loadUserNotifications() {
      if (!user?.id || normalizedRole !== 'tourist') {
        setBookingRows([]);
        setNotifLoading(false);
        return;
      }
      setNotifLoading(true);
      const { data } = await fetchTouristBookings(user.id);
      if (!active) return;
      setBookingRows(Array.isArray(data) ? data : []);
      setNotifLoading(false);
    }
    loadUserNotifications();
    const handleBookingsUpdated = () => {
      loadUserNotifications();
    };
    window.addEventListener(BOOKINGS_UPDATED_EVENT, handleBookingsUpdated);
    return () => {
      active = false;
      window.removeEventListener(BOOKINGS_UPDATED_EVENT, handleBookingsUpdated);
    };
  }, [user?.id, normalizedRole]);

  const ownerPortalLabel =
    isOwner
      ? status === 'active'
        ? 'Owner workspace'
        : 'Approval pending'
      : null;

  const touristNotifications = useMemo(() => {
    const items = [];
    const confirmedWithPass = bookingRows.filter(
      (booking) => booking.status === 'confirmed' && booking.hasQrPass && !booking.ticket?.usedAt
    );
    const pendingBookings = bookingRows.filter((booking) => booking.status === 'pending');
    const declinedBookings = bookingRows.filter((booking) => booking.status === 'declined');

    confirmedWithPass.slice(0, 3).forEach((booking) => {
      items.push({
        id: `qr-ready-${booking.id}`,
        readKey: `qr-ready-${booking.id}-${booking.ticket?.code || booking.ref}`,
        to: '/bookings',
        tone: 'success',
        title: `QR pass ready · ${booking.farmName}`,
        description: `${booking.experienceName} · ${booking.detailSummary}`,
        meta: `Ticket ${booking.ticket?.code || booking.ref}`,
        badge: 'QR ready',
      });
    });

    pendingBookings.slice(0, 3).forEach((booking) => {
      items.push({
        id: `booking-pending-${booking.id}`,
        readKey: `booking-pending-${booking.id}`,
        to: '/bookings',
        tone: 'warning',
        title: `Awaiting host · ${booking.farmName}`,
        description: `${booking.experienceName} · ${booking.detailSummary}`,
        meta: `Ref ${booking.ref}`,
        badge: 'Pending',
      });
    });

    declinedBookings.slice(0, 2).forEach((booking) => {
      items.push({
        id: `booking-declined-${booking.id}`,
        readKey: `booking-declined-${booking.id}`,
        to: '/bookings',
        tone: 'warning',
        title: `Booking declined · ${booking.farmName}`,
        description:
          booking.cancellationReason || `${booking.experienceName} could not be confirmed.`,
        meta: `Ref ${booking.ref}`,
        badge: 'Update',
      });
    });

    return {
      items,
      unreadCount: items.length,
    };
  }, [bookingRows]);

  const notificationStorageKey = `agrivisit:notifications:seen:${user?.id || 'guest'}:${normalizedRole}`;

  const fullName = account
    ? `${account.first_name || ''} ${account.last_name || ''}`.trim()
    : '';
  const roleLabel =
    normalizedRole === 'admin'
      ? 'Administrator'
      : normalizedRole === 'owner'
        ? 'Farm owner'
        : 'Tourist';
  const accountDisplayName = fullName || account?.email || user?.email || 'AgriVisit member';
  const accountEmail = account?.email || user?.email || '';

  const profileMenuLinks = useMemo(() => {
    if (isAdmin) {
      return [
        { to: '/admin/overview', label: 'Admin console', icon: LayoutDashboard },
        { to: '/admin/settings', label: 'Settings', icon: Settings },
        { to: '/', label: 'Explore farms', icon: Compass },
      ];
    }
    if (isOwner) {
      return status === 'active'
        ? [
            { to: '/owner/overview', label: 'Owner workspace', icon: LayoutDashboard },
            { to: '/owner/farm-profile', label: 'Farm profile', icon: Sprout },
            { to: '/', label: 'Explore farms', icon: Compass },
          ]
        : [
            { to: '/pending', label: 'Approval status', icon: LayoutDashboard },
            { to: '/', label: 'Explore farms', icon: Compass },
          ];
    }
    return [
      { to: '/bookings', label: 'My bookings', icon: CalendarCheck },
      { to: '/', label: 'Explore farms', icon: Compass },
      { to: '/experiences', label: 'Experiences', icon: Sprout },
    ];
  }, [isAdmin, isOwner, status]);

  const mobileNavLinks = useMemo(() => {
    const items = [
      { to: '/', label: 'Explore farms', end: true, icon: Compass },
      { to: '/experiences', label: 'Experiences', icon: Sprout },
      { to: '/about', label: 'About', icon: Info },
      { to: '/story', label: 'Our story', icon: BookOpen },
    ];
    if (showBookingsNav) {
      items.push({ to: '/bookings', label: 'My bookings', icon: CalendarCheck });
    }
    return items;
  }, [showBookingsNav]);

  const drawerPrimaryCta = isAdmin
    ? { to: '/admin', label: 'Admin console' }
    : ownerPortalLabel
      ? { to: portalTarget, label: ownerPortalLabel }
      : { to: '/register/owner', label: 'Register your farm' };

  async function handleSignOut() {
    setOpen(false);
    setMobileAccountOpen(false);
    await signOut();
    navigate('/', { replace: true });
  }

  return (
    <>
      <header className="site-header">
        <div className="site-header__inner">
          <Link className="brand" to="/" aria-label="AgriVisit home">
            <BrandLogo size="md" />
          </Link>

          <nav className="primary-navigation" aria-label="Primary" id="primary-navigation">
            <NavLink className="primary-navigation__link" to="/" end>
              Explore farms
            </NavLink>
            <NavLink className="primary-navigation__link" to="/experiences">
              Experiences
            </NavLink>
            <NavLink className="primary-navigation__link" to="/about">
              About
            </NavLink>
            <NavLink className="primary-navigation__link" to="/story">
              Our story
            </NavLink>
            {showBookingsNav && (
              <NavLink className="primary-navigation__link" to="/bookings">
                My bookings
              </NavLink>
            )}

            <div className="account-actions">
              {user ? (
                <>
                  {isAdmin ? (
                    <Link className="account-actions__admin-pill" to="/admin">
                      Admin console
                    </Link>
                  ) : ownerPortalLabel ? (
                    <Link className="account-actions__host" to={portalTarget}>
                      {ownerPortalLabel}
                    </Link>
                  ) : (
                    <Link className="account-actions__host" to="/register/owner">
                      Register your farm
                    </Link>
                  )}
                  <span className="account-actions__divider" aria-hidden="true"></span>
                  <ProfileMenu
                    variant="public"
                    initials={initials}
                    name={accountDisplayName}
                    email={accountEmail}
                    roleLabel={roleLabel}
                    links={profileMenuLinks}
                    onSignOut={handleSignOut}
                  />
                </>
              ) : (
                <>
                  <Link className="account-actions__host" to="/register/owner">
                    Register your farm
                  </Link>
                  <span className="account-actions__divider" aria-hidden="true"></span>
                  <Link className="account-actions__link" to="/login">
                    Log in
                  </Link>
                </>
              )}
            </div>
          </nav>

          <div className="site-header__utilities">
            {!user && (
              <Link className="header-mobile-login" to="/login">
                Log in
              </Link>
            )}
            {user && normalizedRole === 'tourist' && (
              <NotificationBell
                title="Booking updates"
                subtitle="QR gate passes & reservations"
                items={touristNotifications.items}
                totalCount={touristNotifications.unreadCount}
                loading={notifLoading}
                storageKey={notificationStorageKey}
                emptyTitle="No booking updates"
                emptyText="Confirmed QR gate passes and host responses will appear here."
                footerLink={{ to: '/bookings', label: 'View my bookings →' }}
              />
            )}
            <ThemeToggle />

            <button
              className="nav-toggle"
              type="button"
              aria-expanded={open}
              aria-controls="mobile-nav-drawer"
              aria-label={open ? 'Close menu' : 'Open menu'}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X size={20} strokeWidth={2.1} aria-hidden="true" /> : <Menu size={20} strokeWidth={2.1} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      {open && (
        <div
          className="mobile-nav-backdrop"
          onClick={() => setOpen(false)}
          role="presentation"
        >
          <div
            id="mobile-nav-drawer"
            className="mobile-nav-card"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mobile-nav-card__head">
              <Link
                className="brand"
                to="/"
                aria-label="AgriVisit home"
                onClick={() => setOpen(false)}
              >
                <BrandLogo size="sm" />
              </Link>
              <div className="mobile-nav-card__controls">
                <ThemeToggle />
                <button
                  type="button"
                  className="mobile-nav-card__close"
                  aria-label="Close menu"
                  onClick={() => setOpen(false)}
                >
                  <X size={18} strokeWidth={2.2} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="mobile-nav-card__account mobile-nav-card__account--menu">
              {user ? (
                <div className="mobile-account-dropdown">
                  <button
                    type="button"
                    className={`mobile-account-dropdown__trigger${mobileAccountOpen ? ' is-open' : ''}`}
                    aria-expanded={mobileAccountOpen}
                    onClick={() => setMobileAccountOpen((value) => !value)}
                  >
                    <span className="mobile-nav-card__avatar">{initials}</span>
                    <span className="mobile-nav-card__profile-meta">
                      <span className="mobile-nav-card__profile-name">{accountDisplayName}</span>
                      <span className="mobile-nav-card__profile-sub">
                        {accountEmail ? `${roleLabel} · ${accountEmail}` : roleLabel}
                      </span>
                    </span>
                    <ChevronDown
                      size={16}
                      strokeWidth={2}
                      className="mobile-account-dropdown__chevron"
                      aria-hidden="true"
                    />
                  </button>

                  {mobileAccountOpen && (
                    <div className="mobile-account-dropdown__panel" role="menu">
                      {profileMenuLinks.map((item) => {
                        const ItemIcon = item.icon;
                        return (
                          <Link
                            key={item.to}
                            to={item.to}
                            role="menuitem"
                            className="mobile-account-dropdown__item"
                            onClick={() => {
                              setMobileAccountOpen(false);
                              setOpen(false);
                            }}
                          >
                            {ItemIcon && <ItemIcon size={15} strokeWidth={1.9} aria-hidden="true" />}
                            <span>{item.label}</span>
                          </Link>
                        );
                      })}
                      <div className="profile-menu__divider" role="separator" />
                      <button
                        type="button"
                        role="menuitem"
                        className="mobile-account-dropdown__item mobile-account-dropdown__item--logout"
                        onClick={handleSignOut}
                      >
                        <LogOut size={15} strokeWidth={2} aria-hidden="true" />
                        <span>Log out</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mobile-nav-card__guest-row">
                  <span className="mobile-nav-card__guest-label">Manage your farm trips</span>
                  <Link
                    className="mobile-nav-card__auth-btn mobile-nav-card__auth-btn--login"
                    to="/login"
                    onClick={() => setOpen(false)}
                  >
                    <LogIn size={14} strokeWidth={2.1} aria-hidden="true" />
                    <span>Log in</span>
                  </Link>
                </div>
              )}
            </div>

            <nav className="mobile-nav-card__nav" aria-label="Mobile navigation links">
              {mobileNavLinks.map((item) => {
                const RowIcon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) =>
                      `mobile-nav-card__link${isActive ? ' is-active' : ''}`
                    }
                  >
                    <span className="mobile-nav-card__link-lead">
                      <RowIcon size={17} strokeWidth={1.85} aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    <ChevronRight
                      size={16}
                      strokeWidth={1.9}
                      className="mobile-nav-card__chevron"
                      aria-hidden="true"
                    />
                  </NavLink>
                );
              })}
            </nav>

            <div className="mobile-nav-card__footer">
              <Link
                className="mobile-nav-card__cta"
                to={drawerPrimaryCta.to}
                onClick={() => setOpen(false)}
              >
                <span>{drawerPrimaryCta.label}</span>
                <ArrowUpRight size={16} strokeWidth={2.2} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      )}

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
            <Link to="/">Explore farms</Link>
            <Link to="/experiences">Experiences</Link>
            <Link to="/about">About &amp; How It Works</Link>
            <Link to="/story">Our story</Link>
            <Link to="/register/owner">List your farm</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/privacy">Privacy</Link>
          </nav>
        </div>
      </footer>

      <AiTripPlanner />
    </>
  );
}
