import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { getAccountInitials, useAuth } from '../context/AuthContext.jsx';
import { fetchAdminNotificationSummary } from '../lib/admin.js';
import BrandLogo from './BrandLogo.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import NotificationBell from './NotificationBell.jsx';
import ProfileMenu from './ProfileMenu.jsx';
import { LayoutDashboard, ClipboardCheck, Users, Tags, ShieldCheck, BarChart3, Settings, Menu, X } from 'lucide-react';
import './AdminLayout.css';

const menu = [
  { to: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/approvals', label: 'Farm approvals', icon: ClipboardCheck },
  { to: '/admin/users', label: 'Users & roles', icon: Users },
  { to: '/admin/categories', label: 'Categories', icon: Tags },
  { to: '/admin/moderation', label: 'Reviews & moderation', icon: ShieldCheck },
  { to: '/admin/reports', label: 'System reports', icon: BarChart3 },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

export default function AdminLayout({ title, crumb, children }) {
  const { user, account, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [notifData, setNotifData] = useState({
    pendingFarms: [],
    pendingOwners: [],
    recentBookings: [],
  });
  const [notifLoading, setNotifLoading] = useState(true);

  const adminName = account
    ? `${account.first_name} ${account.last_name}`.trim() || account.email || 'Administrator'
    : 'Administrator';
  const adminEmail = account?.email || user?.email || '';
  const adminInitials = getAccountInitials(account, user);

  const adminProfileLinks = useMemo(
    () => [
      { to: '/admin/overview', label: 'Overview', icon: LayoutDashboard },
      { to: '/admin/approvals', label: 'Farm approvals', icon: ClipboardCheck },
      { to: '/admin/settings', label: 'Settings', icon: Settings },
    ],
    []
  );

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen]);

  useEffect(() => {
    let active = true;
    async function loadNotifications() {
      setNotifLoading(true);
      const { data } = await fetchAdminNotificationSummary();
      if (!active) return;
      if (data) {
        setNotifData(data);
      }
      setNotifLoading(false);
    }
    loadNotifications();
    return () => {
      active = false;
    };
  }, []);

  const notificationItems = useMemo(() => {
    const items = [];
    const pendingFarmsCount = notifData.pendingFarms.length;
    const pendingOwnersCount = notifData.pendingOwners.length;
    const recentBookingsCount = notifData.recentBookings.length;
    const pendingRecentBookingsCount = notifData.recentBookings.filter(
      (b) => b.status === 'pending'
    ).length;

    if (pendingFarmsCount > 0) {
      const latestFarm = notifData.pendingFarms[0];
      items.push({
        id: 'pending-farms',
        to: '/admin/approvals',
        tone: 'warning',
        title: `${pendingFarmsCount} ${pendingFarmsCount === 1 ? 'farm listing' : 'farm listings'} awaiting review`,
        description: latestFarm?.name
          ? `Latest submission: ${latestFarm.name}`
          : 'Open farm approvals to review documents and approve.',
        badge: pendingFarmsCount,
        count: pendingFarmsCount,
      });
    }

    if (pendingOwnersCount > 0) {
      const latestOwner = notifData.pendingOwners[0];
      const ownerLabel = latestOwner
        ? `${latestOwner.first_name || ''} ${latestOwner.last_name || ''}`.trim() || latestOwner.email
        : '';
      items.push({
        id: 'pending-owners',
        to: '/admin/users',
        tone: 'warning',
        title: `${pendingOwnersCount} pending owner ${pendingOwnersCount === 1 ? 'account' : 'accounts'}`,
        description: ownerLabel
          ? `Awaiting activation: ${ownerLabel}`
          : 'Review newly registered farm owner accounts.',
        badge: pendingOwnersCount,
        count: pendingOwnersCount,
      });
    }

    if (recentBookingsCount > 0) {
      const latestBooking = notifData.recentBookings[0];
      const guestName = latestBooking
        ? `${latestBooking.guest_first_name || ''} ${latestBooking.guest_last_name || ''}`.trim()
        : '';
      items.push({
        id: 'recent-bookings',
        to: '/admin/reports',
        tone: 'info',
        title: `${recentBookingsCount} recent platform ${recentBookingsCount === 1 ? 'booking' : 'bookings'}`,
        description: latestBooking?.ref
          ? `Latest: ${latestBooking.ref}${guestName ? ` · ${guestName}` : ''}`
          : 'View live booking activity and platform reports.',
        badge: recentBookingsCount,
        count: pendingRecentBookingsCount,
      });
    }

    return items;
  }, [notifData]);

  const unreadCount =
    notifData.pendingFarms.length +
    notifData.pendingOwners.length +
    notifData.recentBookings.filter((b) => b.status === 'pending').length;
  const notificationStorageKey = `agrivisit:notifications:seen:${user?.id || account?.id || 'guest'}:admin`;

  async function handleSignOut() {
    setDrawerOpen(false);
    await signOut();
    navigate('/admin/sign-in', { replace: true });
  }

  return (
    <div className="admin">
      <div
        className={`admin-drawer-backdrop${drawerOpen ? ' is-open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside
        id="admin-sidebar-drawer"
        className={`admin-sidebar${drawerOpen ? ' is-drawer-open' : ''}`}
      >
        <div className="admin-sidebar__head">
          <NavLink className="admin-brand" to="/" aria-label="AgriVisit home">
            <BrandLogo size="md" tone="light" showTagline />
          </NavLink>
          <button
            type="button"
            className="admin-sidebar__close"
            aria-label="Close admin menu"
            onClick={() => setDrawerOpen(false)}
          >
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="admin-identity">
          <p className="admin-identity__eyebrow">Admin console</p>
          <p className="admin-identity__name">AgriVisit platform</p>
          <p className="admin-identity__context">Platform operations</p>
        </div>

        <nav className="admin-nav" aria-label="Administrator console">
          {menu.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setDrawerOpen(false)}
              className={({ isActive }) =>
                `admin-nav__link${isActive ? ' is-active' : ''}`
              }
            >
              <item.icon className="admin-nav__icon" size={18} strokeWidth={1.8} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="admin-help">
          <p>
            {notifLoading
              ? 'Checking live review queue…'
              : unreadCount > 0
                ? `${unreadCount} pending ${unreadCount === 1 ? 'review' : 'reviews'} in queue`
                : 'All review queues clear'}
          </p>
          <NavLink to="/admin/approvals" onClick={() => setDrawerOpen(false)}>
            Open review queue ↗
          </NavLink>
          <NavLink className="admin-help__site" to="/" onClick={() => setDrawerOpen(false)}>
            View public website ↗
          </NavLink>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar__lead">
            <button
              type="button"
              className="admin-topbar__menu"
              aria-label="Open admin menu"
              aria-expanded={drawerOpen}
              aria-controls="admin-sidebar-drawer"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={20} strokeWidth={2} aria-hidden="true" />
            </button>
            <span className="admin-topbar__crumb">{crumb || title}</span>
          </div>
          <div className="admin-topbar__account">
            <NavLink className="admin-topbar__site" to="/">View website ↗</NavLink>
            <ThemeToggle />
            <NotificationBell
              title="Admin notifications"
              subtitle="Live platform queue & bookings"
              items={notificationItems}
              totalCount={unreadCount}
              loading={notifLoading}
              storageKey={notificationStorageKey}
              emptyTitle="Queue is clear"
              emptyText="No pending farm approvals, owner accounts, or new bookings right now."
              footerLink={{ to: '/admin/approvals', label: 'Open farm approvals →' }}
            />
            <ProfileMenu
              variant="admin"
              showName
              initials={adminInitials}
              name={adminName}
              email={adminEmail}
              roleLabel="Administrator"
              links={adminProfileLinks}
              onSignOut={handleSignOut}
            />
          </div>
        </header>

        <main className="admin-content">
          <h1 className="admin-page-title">{title}</h1>
          {children}
        </main>
      </div>
    </div>
  );
}
