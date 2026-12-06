import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { getAccountInitials, useAuth } from '../context/AuthContext.jsx';
import { fetchOwnerWorkspace } from '../lib/owner.js';
import { computeRatingSummary, fetchFarmReviews } from '../lib/reviews.js';
import { fetchFarmVerificationMetadata, listSubmittedFarmDocuments } from '../lib/storage.js';
import AviOwnerDrawer, { AviEmblem } from './AviOwnerDrawer.jsx';
import BrandLogo from './BrandLogo.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import NotificationBell from './NotificationBell.jsx';
import ProfileMenu from './ProfileMenu.jsx';
import {
  AlertTriangle,
  Clock,
  LayoutDashboard,
  Sprout,
  Compass,
  CalendarCheck,
  QrCode,
  Star,
  BarChart3,
  MapPin,
  Menu,
  ShieldAlert,
  X,
} from 'lucide-react';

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
  if (status === 'documents_missing') return { label: 'Documents missing', className: 'booking-status booking-status--pending' };
  if (status === 'visit_due') return { label: 'Visit due', className: 'booking-status booking-status--pending' };
  if (status === 'rejected') return { label: 'Needs update', className: 'booking-status booking-status--cancelled' };
  if (status === 'suspended') return { label: 'Suspended', className: 'booking-status booking-status--cancelled' };
  return { label: 'Setup pending', className: 'booking-status booking-status--pending' };
}

function buildVerificationBanner(farm, docCount, docsChecked) {
  if (!farm || farm.status === 'approved') return null;

  const farmName = farm.name || 'Your farm';
  const note = String(farm.rejectionNote || '').trim();
  const status = farm.status || 'pending';

  if (status === 'documents_missing' || (status === 'pending' && docsChecked && docCount === 0)) {
    return {
      tone: 'warning',
      Icon: AlertTriangle,
      eyebrow: status === 'documents_missing' ? 'Action required · Documents requested' : 'Action required · Verification',
      title: 'Verification documents required before your farm can go live',
      body: `Upload your business permit and valid owner ID so an administrator can approve ${farmName} for public bookings.`,
      note,
      ctaLabel: 'Upload documents →',
      ctaTo: '/owner/farm-profile#verification',
    };
  }

  if (status === 'visit_due') {
    return {
      tone: 'amber',
      Icon: MapPin,
      eyebrow: 'Site inspection · Visit due',
      title: 'On-site verification visit scheduled for your farm',
      body: `An administrator has requested an on-site verification visit for ${farmName} before publishing it to the Explore catalog.`,
      note,
      ctaLabel: 'View farm profile →',
      ctaTo: '/owner/farm-profile#verification',
    };
  }

  if (status === 'rejected' || status === 'suspended') {
    const isSuspended = status === 'suspended';
    return {
      tone: 'danger',
      Icon: ShieldAlert,
      eyebrow: isSuspended ? 'Listing suspended' : 'Updates requested',
      title: isSuspended
        ? 'Your farm listing is currently suspended'
        : 'Your farm listing needs updates before approval',
      body: isSuspended
        ? `${farmName} is currently hidden from public discovery and cannot accept new bookings until an administrator reinstates it.`
        : `${farmName} was not approved yet and stays hidden from public discovery. Review the administrator note and update your details.`,
      note,
      ctaLabel: 'Update profile & documents →',
      ctaTo: '/owner/farm-profile#verification',
    };
  }

  return {
    tone: 'amber',
    Icon: Clock,
    eyebrow: 'Pending administrator review',
    title: 'Your farm listing is under administrator review',
    body: `${farmName} is currently hidden from the public Explore catalog until an administrator verifies your business permit and owner ID. You can still configure your farm profile and experiences while waiting.`,
    note,
    ctaLabel: 'Review submitted documents →',
    ctaTo: '/owner/farm-profile#verification',
  };
}

export default function OwnerLayout({ title, children }) {
  const { user, account, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [aviOpen, setAviOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [workspace, setWorkspace] = useState(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [reviewData, setReviewData] = useState({ reviews: [], ratingSummary: null });
  const [docCount, setDocCount] = useState(0);
  const [docsChecked, setDocsChecked] = useState(false);

  const ownerName = account
    ? `${account.first_name} ${account.last_name}`.trim()
    : 'Farm owner';
  const ownerInitials = getAccountInitials(account, user);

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

  const refreshVerificationDocCount = useCallback(
    async (farmRow, ownerId) => {
      if (!farmRow?.id && !ownerId) {
        setDocCount(0);
        setDocsChecked(false);
        return;
      }
      const storedDocuments = farmRow?.id
        ? await fetchFarmVerificationMetadata(farmRow.id)
        : [];
      const { data: docs } = await listSubmittedFarmDocuments({
        ownerId,
        farmId: farmRow?.id,
        storedDocuments,
      });
      setDocCount(Array.isArray(docs) ? docs.length : 0);
      setDocsChecked(true);
    },
    []
  );

  useEffect(() => {
    let active = true;
    async function loadLiveContext() {
      if (!account?.id) {
        setWorkspace(null);
        setReviewData({ reviews: [], ratingSummary: null });
        setDocCount(0);
        setDocsChecked(false);
        setWorkspaceLoading(false);
        return;
      }
      setWorkspaceLoading(true);
      const { data } = await fetchOwnerWorkspace(account.id);
      if (!active) return;
      if (!data) {
        setWorkspaceLoading(false);
        return;
      }
      setWorkspace(data);
      setWorkspaceLoading(false);

      if (data.farm && data.farm.status !== 'approved') {
        refreshVerificationDocCount(data.farm, account.id).catch(() => {});
      } else {
        setDocCount(0);
        setDocsChecked(false);
      }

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
  }, [account?.id, refreshVerificationDocCount]);

  useEffect(() => {
    const farmRow = workspace?.farm || null;
    if (!account?.id || !farmRow || farmRow.status === 'approved') return undefined;

    const handleDocsUpdated = () => {
      refreshVerificationDocCount(farmRow, account.id).catch(() => {});
    };

    window.addEventListener('agrivisit:farm-docs-updated', handleDocsUpdated);
    return () => {
      window.removeEventListener('agrivisit:farm-docs-updated', handleDocsUpdated);
    };
  }, [account?.id, workspace?.farm, refreshVerificationDocCount]);

  const liveFarm = workspace?.farm || null;
  const farmBadge = formatFarmBadge(liveFarm?.status);
  const verificationBanner = useMemo(
    () => buildVerificationBanner(liveFarm, docCount, docsChecked),
    [liveFarm, docCount, docsChecked]
  );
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

  const ownerNotifications = useMemo(() => {
    const bookings = workspace?.bookings || [];
    const pendingBookings = bookings.filter((b) => b.status === 'pending');
    const confirmedBookings = bookings.filter((b) => b.status === 'confirmed');
    const items = [];

    pendingBookings.slice(0, 3).forEach((booking) => {
      items.push({
        id: `pending-${booking.id}`,
        to: '/owner/bookings',
        tone: 'warning',
        title: `New booking · ${booking.guestName}`,
        description: `${booking.experienceName} (${booking.guests} ${booking.guests === 1 ? 'guest' : 'guests'})`,
        meta: `${booking.slotDateLabel}${booking.slotTimeLabel ? ` · ${booking.slotTimeLabel}` : ''} · ${booking.ref}`,
        badge: 'Reply',
      });
    });

    if (pendingBookings.length > 3) {
      items.push({
        id: 'pending-more',
        to: '/owner/bookings',
        tone: 'warning',
        title: `${pendingBookings.length - 3} more bookings awaiting reply`,
        description: 'Open Bookings to confirm or decline guest requests.',
        badge: `+${pendingBookings.length - 3}`,
        count: pendingBookings.length - 3,
      });
    }

    if (confirmedBookings.length > 0) {
      const nextConfirmed = confirmedBookings[0];
      items.push({
        id: 'confirmed-checkins',
        to: '/owner/qr-checkin',
        tone: 'success',
        title: `${confirmedBookings.length} upcoming ${confirmedBookings.length === 1 ? 'check-in' : 'check-ins'} ready`,
        description: `${nextConfirmed.guestName} · ${nextConfirmed.experienceName}`,
        meta: `${nextConfirmed.slotDateLabel}${nextConfirmed.slotTimeLabel ? ` · ${nextConfirmed.slotTimeLabel}` : ''}`,
        badge: confirmedBookings.length,
        count: confirmedBookings.length,
      });
    }

    return {
      items,
      unreadCount: pendingBookings.length + confirmedBookings.length,
    };
  }, [workspace?.bookings]);

  const ownerNotificationKey = `agrivisit:notifications:seen:${user?.id || account?.id || 'guest'}:owner`;
  const ownerEmail = account?.email || user?.email || '';
  const ownerProfileLinks = useMemo(
    () => [
      { to: '/owner/overview', label: 'Overview', icon: LayoutDashboard },
      { to: '/owner/farm-profile', label: 'Farm profile', icon: Sprout },
      { to: '/owner/experiences', label: 'Experiences', icon: Compass },
      { to: '/owner/qr-checkin', label: 'QR check-in', icon: QrCode },
    ],
    []
  );

  async function handleSignOut() {
    setDrawerOpen(false);
    await signOut();
    navigate('/', { replace: true });
  }

  useEffect(() => {
    document.body.classList.add('is-console');
    return () => document.body.classList.remove('is-console');
  }, []);

  return (
    <section className="console" aria-label="Farm owner workspace">
      <div
        className={`drawer-backdrop${drawerOpen ? ' is-open' : ''}`}
        onClick={() => setDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside
        id="owner-sidebar-drawer"
        className={`console-sidebar${drawerOpen ? ' is-drawer-open' : ''}`}
      >
        <div className="console-sidebar__head">
          <NavLink className="brand brand--console" to="/" aria-label="AgriVisit home">
            <BrandLogo size="md" showTagline />
          </NavLink>
          <button
            type="button"
            className="console-sidebar__close"
            aria-label="Close workspace menu"
            onClick={() => setDrawerOpen(false)}
          >
            <X size={18} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <nav className="console-navigation" aria-label="Owner workspace">
          {menu.map((group) => (
            <div key={group.group}>
              <p className="console-navigation__group">{group.group}</p>
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setDrawerOpen(false)}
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
          <Link
            to="/owner/farm-profile"
            className="console-account__profile"
            onClick={() => setDrawerOpen(false)}
          >
            <span className="console-account__avatar">{ownerInitials}</span>
            <div className="console-account__meta">
              <p className="console-account__name">{ownerName}</p>
              <p className="console-account__role">
                {liveFarm?.city ? `Farm owner · ${liveFarm.city}` : 'Farm owner'}
              </p>
            </div>
          </Link>
        </div>
      </aside>

      <div className="console-main">
        <header className="console-topbar">
          <div className="console-topbar__lead">
            <button
              type="button"
              className="console-topbar__menu"
              aria-label="Open workspace menu"
              aria-expanded={drawerOpen}
              aria-controls="owner-sidebar-drawer"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={20} strokeWidth={2} aria-hidden="true" />
            </button>
            <p className="console-topbar__crumb">
              <span>{title}</span>
              {liveFarm?.name ? ` · ${liveFarm.name}` : ''}
            </p>
          </div>
          <div className="console-topbar__actions">
            <span className={`${farmBadge.className} console-topbar__status`}>
              {farmBadge.label}
            </span>
            <div className="console-topbar__tools">
              <button
                className="avi-trigger"
                type="button"
                aria-expanded={aviOpen}
                onClick={() => setAviOpen(true)}
              >
                <AviEmblem className="avi-sparkle-icon" size={17} />
                Ask AVI
              </button>
              <NotificationBell
                title="Farm notifications"
                subtitle="Incoming bookings & check-ins"
                items={ownerNotifications.items}
                totalCount={ownerNotifications.unreadCount}
                loading={workspaceLoading}
                storageKey={ownerNotificationKey}
                emptyTitle="No pending visits"
                emptyText="New booking requests and upcoming guest check-ins will appear here."
                footerLink={{ to: '/owner/bookings', label: 'View all bookings →' }}
              />
              <ThemeToggle />
              <ProfileMenu
                variant="owner"
                initials={ownerInitials}
                name={ownerName}
                email={ownerEmail}
                roleLabel="Farm owner"
                links={ownerProfileLinks}
                onSignOut={handleSignOut}
              />
            </div>
          </div>
        </header>

        <div className="console-panel is-active">
          {verificationBanner && (
            <section
              className={`owner-status-banner owner-status-banner--${verificationBanner.tone}`}
              role="status"
              aria-live="polite"
            >
              <div className="owner-status-banner__lead">
                <span className="owner-status-banner__icon" aria-hidden="true">
                  <verificationBanner.Icon size={20} strokeWidth={2} />
                </span>
                <div className="owner-status-banner__content">
                  <p className="owner-status-banner__eyebrow">{verificationBanner.eyebrow}</p>
                  <h2 className="owner-status-banner__title">{verificationBanner.title}</h2>
                  <p className="owner-status-banner__body">{verificationBanner.body}</p>
                  {verificationBanner.note && (
                    <p className="owner-status-banner__note">
                      <strong>Administrator note:</strong> {verificationBanner.note}
                    </p>
                  )}
                </div>
              </div>
              <Link className="owner-status-banner__cta" to={verificationBanner.ctaTo}>
                {verificationBanner.ctaLabel}
              </Link>
            </section>
          )}
          {children}
        </div>
      </div>

      <AviOwnerDrawer open={aviOpen} onClose={() => setAviOpen(false)} farmContext={aviFarmContext} />
    </section>
  );
}
