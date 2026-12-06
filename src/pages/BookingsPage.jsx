import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy } from 'lucide-react';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { formatPeso } from '../lib/catalog.js';
import {
  buildCalendarDataUri,
  buildQrPassPayload,
  cancelTouristBooking,
  fetchTouristBookings,
  isCompletedBookingStatus,
} from '../lib/bookings.js';
import { sanitizeErrorMessage } from '../lib/supabase.js';
import { fetchTouristReviews, submitTouristReview } from '../lib/reviews.js';
import { FALLBACK_EXPERIENCE_PHOTO, handleImageFallbackError } from '../lib/media.js';

const TABS = [
  { id: 'all', label: 'All bookings' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'past', label: 'Past visits' },
  { id: 'cancelled', label: 'Cancelled' },
];

const STEWARD_TIERS = [
  {
    id: 'seedling',
    level: 1,
    name: 'Seedling',
    minVisits: 0,
    thresholdLabel: '0–1 visits',
    perk: '5% repeat visit credit on your next farm booking',
  },
  {
    id: 'harvester',
    level: 2,
    name: 'Harvester',
    minVisits: 2,
    thresholdLabel: '2–3 visits',
    perk: 'Priority weekend slot access + 5% repeat visit credit',
  },
  {
    id: 'steward',
    level: 3,
    name: 'Farm Steward',
    minVisits: 4,
    thresholdLabel: '4–6 visits',
    perk: 'Complimentary seasonal harvest basket + priority weekend slots',
  },
  {
    id: 'patron',
    level: 4,
    name: 'Agri Patron',
    minVisits: 7,
    thresholdLabel: '7+ visits',
    perk: 'VIP farm-to-table tasting invite + seasonal harvest basket',
  },
];

function getStewardTierState(visitCount) {
  let currentIndex = 0;
  for (let i = 0; i < STEWARD_TIERS.length; i += 1) {
    if (visitCount >= STEWARD_TIERS[i].minVisits) {
      currentIndex = i;
    }
  }
  const currentTier = STEWARD_TIERS[currentIndex];
  const nextTier = STEWARD_TIERS[currentIndex + 1] || null;
  const visitsRemaining = nextTier ? Math.max(0, nextTier.minVisits - visitCount) : 0;
  const span = nextTier ? Math.max(1, nextTier.minVisits - currentTier.minVisits) : 1;
  const progressFraction = nextTier
    ? Math.min(1, Math.max(0.12, (visitCount - currentTier.minVisits) / span))
    : 1;

  return { currentTier, nextTier, visitsRemaining, progressFraction };
}

function StewardEmblem({ variant = 'seedling', size = 34 }) {
  const configs = {
    seedling: {
      outer: '#2d7a4f',
      inner: '#eaf7ef',
      stroke: '#1c5e3a',
      accent: '#2d7a4f',
    },
    harvester: {
      outer: '#d96b27',
      inner: '#fff2e6',
      stroke: '#9f440e',
      accent: '#c85817',
    },
    steward: {
      outer: '#173828',
      inner: '#e5f2ea',
      stroke: '#c9942a',
      accent: '#173828',
    },
    patron: {
      outer: '#b88318',
      inner: '#fef8e4',
      stroke: '#8a5e08',
      accent: '#9c6c0c',
    },
    'first-harvest': {
      outer: '#2d7a4f',
      inner: '#edf8f1',
      stroke: '#1e5b39',
      accent: '#236b43',
    },
    'orchard-supporter': {
      outer: '#c96222',
      inner: '#fef1e7',
      stroke: '#913f0d',
      accent: '#b84f14',
    },
  };

  const palette = configs[variant] || configs.seedling;

  return (
    <svg
      className={`steward-emblem steward-emblem--${variant}`}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M20 3L33.5 7.8V19.2C33.5 27.3 27.9 33.9 20 37C12.1 33.9 6.5 27.3 6.5 19.2V7.8L20 3Z"
        fill={palette.inner}
        stroke={palette.outer}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
      <path
        d="M20 6.5L30.2 10.2V19C30.2 25.4 25.9 30.6 20 33.2C14.1 30.6 9.8 25.4 9.8 19V10.2L20 6.5Z"
        stroke={palette.stroke}
        strokeOpacity="0.32"
        strokeWidth="1.2"
      />
      {variant === 'seedling' && (
        <>
          <path d="M20 27.5V17.5" stroke={palette.accent} strokeWidth="2.1" strokeLinecap="round" />
          <path
            d="M20 19.2C20 15.6 17.2 13.4 13.8 13.4C13.8 16.9 16.3 19.2 20 19.2Z"
            fill={palette.accent}
          />
          <path
            d="M20 21C20 17.8 22.6 15.8 26 15.8C26 19 23.6 21 20 21Z"
            fill={palette.accent}
            fillOpacity="0.72"
          />
        </>
      )}
      {variant === 'harvester' && (
        <>
          <circle cx="20" cy="16.5" r="4.2" fill={palette.accent} />
          <path
            d="M20 9.8V11.2M26.2 16.5H27.6M12.4 16.5H13.8M24.4 12.1L25.4 11.1M14.6 11.1L15.6 12.1"
            stroke={palette.accent}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M13 24.8C15.8 22.8 24.2 22.8 27 24.8M15.2 27.6C17.4 26.2 22.6 26.2 24.8 27.6"
            stroke={palette.stroke}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
      {variant === 'steward' && (
        <>
          <path
            d="M14.2 24.2C12.8 21.4 13.2 17.6 15.6 15.2M25.8 24.2C27.2 21.4 26.8 17.6 24.4 15.2"
            stroke={palette.stroke}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M20 13L22 17.2L26.5 17.8L23.2 21L24 25.5L20 23.3L16 25.5L16.8 21L13.5 17.8L18 17.2L20 13Z"
            fill={palette.accent}
          />
        </>
      )}
      {variant === 'patron' && (
        <>
          <path
            d="M13 23.5L14.8 15.8L20 19.6L25.2 15.8L27 23.5H13Z"
            fill={palette.outer}
            stroke={palette.stroke}
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="14.5" cy="14" r="1.4" fill={palette.stroke} />
          <circle cx="20" cy="12.5" r="1.6" fill={palette.stroke} />
          <circle cx="25.5" cy="14" r="1.4" fill={palette.stroke} />
          <path d="M14 26.4H26" stroke={palette.stroke} strokeWidth="2" strokeLinecap="round" />
        </>
      )}
      {variant === 'first-harvest' && (
        <>
          <path d="M13.5 19.5H26.5L25.3 26.5H14.7L13.5 19.5Z" fill={palette.accent} />
          <path
            d="M16.5 19.5L18.4 14.2M23.5 19.5L21.6 14.2M12.5 19.5H27.5"
            stroke={palette.stroke}
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </>
      )}
      {variant === 'orchard-supporter' && (
        <>
          <path
            d="M20 27.2C20 27.2 13.5 23.1 13.5 18.2C13.5 15.8 15.4 14 17.7 14C19 14 19.7 14.6 20 15.3C20.3 14.6 21 14 22.3 14C24.6 14 26.5 15.8 26.5 18.2C26.5 23.1 20 27.2 20 27.2Z"
            fill={palette.accent}
          />
          <path d="M18 19.6L19.5 21.1L22.6 17.8" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

function ticketPayload(booking) {
  return buildQrPassPayload(booking.ticket?.code || booking.ref);
}

function canCancelBooking(booking) {
  if (!booking || !booking.canCancel) return false;
  if (['checked_in', 'completed', 'cancelled', 'declined'].includes(booking.status)) {
    return false;
  }
  if (booking.checkedInAt || booking.ticket?.usedAt) {
    return false;
  }
  return true;
}

export default function BookingsPage() {
  const { user } = useAuth();
  const location = useLocation();
  const newBookingId = location.state?.newBookingId || null;
  const newBookingRef = location.state?.newBookingRef || null;

  const [bookings, setBookings] = useState([]);
  const [reviewsByBookingId, setReviewsByBookingId] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [cancellingId, setCancellingId] = useState(null);
  const [tab, setTab] = useState('all');
  const [impactOpen, setImpactOpen] = useState(false);
  const [impactMobileOpen, setImpactMobileOpen] = useState(false);
  const [tiersGuideOpen, setTiersGuideOpen] = useState(true);
  const [selectedId, setSelectedId] = useState(newBookingId);
  const [confirmationRef, setConfirmationRef] = useState(newBookingRef);
  const [copiedTicketId, setCopiedTicketId] = useState(null);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewNotice, setReviewNotice] = useState('');

  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadBookings = useCallback(async () => {
    if (!user?.id) {
      setBookings([]);
      setReviewsByBookingId({});
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    const [bookingsRes, reviewsRes] = await Promise.all([
      fetchTouristBookings(user.id),
      fetchTouristReviews(user.id),
    ]);

    if (!isMountedRef.current) return;

    if (bookingsRes.error) {
      setError('We could not load your bookings right now. Please try again.');
      setBookings([]);
      setLoading(false);
      return;
    }

    const safeBookings = Array.isArray(bookingsRes.data) ? bookingsRes.data : [];
    setBookings(safeBookings);
    setReviewsByBookingId(reviewsRes.data || {});
    setSelectedId((current) => {
      if (current && safeBookings.some((item) => item.id === current)) return current;
      if (newBookingId && safeBookings.some((item) => item.id === newBookingId)) {
        return newBookingId;
      }
      return safeBookings[0]?.id || null;
    });
    setLoading(false);
  }, [user?.id, newBookingId]);

  useEffect(() => {
    let active = true;

    async function run() {
      if (!user?.id) {
        setBookings([]);
        setReviewsByBookingId({});
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');

      const [bookingsRes, reviewsRes] = await Promise.all([
        fetchTouristBookings(user.id),
        fetchTouristReviews(user.id),
      ]);
      if (!active) return;

      if (bookingsRes.error) {
        setError('We could not load your bookings right now. Please try again.');
        setBookings([]);
        setLoading(false);
        return;
      }

      const safeBookings = Array.isArray(bookingsRes.data) ? bookingsRes.data : [];
      setBookings(safeBookings);
      setReviewsByBookingId(reviewsRes.data || {});
      setSelectedId((current) => {
        if (current && safeBookings.some((item) => item.id === current)) return current;
        if (newBookingId && safeBookings.some((item) => item.id === newBookingId)) {
          return newBookingId;
        }
        return safeBookings[0]?.id || null;
      });
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [user?.id, newBookingId]);

  const visible = bookings.filter((booking) => tab === 'all' || booking.tabGroup === tab);
  const selected = visible.find((booking) => booking.id === selectedId) || visible[0] || null;
  const selectedReview = selected ? reviewsByBookingId[selected.id] || null : null;

  useEffect(() => {
    setReviewRating(5);
    setReviewComment('');
    setReviewError('');
    setReviewNotice('');
  }, [selected?.id]);

  useEffect(() => {
    if (!impactOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setImpactOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [impactOpen]);

  const upcomingCount = bookings.filter((booking) => booking.tabGroup === 'upcoming').length;
  const completedCount = bookings.filter((booking) => isCompletedBookingStatus(booking.status)).length;
  const activeVisitCount = completedCount + upcomingCount;
  const supportedBookings = bookings.filter(
    (booking) => booking.status !== 'cancelled' && booking.status !== 'declined'
  );
  const supportedFarmCount = new Set(supportedBookings.map((booking) => booking.farmId)).size;
  const supportedTotal = supportedBookings.reduce((sum, booking) => sum + (booking.total || 0), 0);
  const supportedGuests = supportedBookings.reduce(
    (sum, booking) => sum + Math.max(1, Number(booking.guests) || 1),
    0
  );
  const carbonSavedKg = supportedBookings.reduce(
    (sum, booking) => sum + 4.5 * Math.max(1, Number(booking.guests) || 1),
    0
  );
  const carbonNumberLabel = Number.isInteger(carbonSavedKg)
    ? String(carbonSavedKg)
    : carbonSavedKg.toFixed(1);
  const carbonSavedLabel = `${carbonNumberLabel} kg CO₂e`;
  const directFarmerSupport = Math.round(supportedTotal * 0.92);
  const foodMilesAvoidedKm = supportedBookings.length * 42;
  const reusablePacksCount = supportedGuests * 3;
  const tierVisitCount = completedCount;
  const { currentTier, nextTier, visitsRemaining, progressFraction } =
    getStewardTierState(tierVisitCount);

  async function handleCopyTicketCode(booking) {
    const codeText = booking?.ticket?.code || booking?.ref || '';
    if (!codeText) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(codeText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = codeText;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedTicketId(booking.id);
      window.setTimeout(() => {
        if (isMountedRef.current) {
          setCopiedTicketId((current) => (current === booking.id ? null : current));
        }
      }, 2000);
    } catch {
      // Clipboard blocked; leave code selectable in place
    }
  }

  async function handleCancelBooking(bookingId) {
    if (!user?.id || cancellingId) return;
    const targetBooking = bookings.find((booking) => booking.id === bookingId);
    if (!canCancelBooking(targetBooking)) {
      setActionError('This booking can no longer be cancelled.');
      return;
    }

    setActionError('');
    setCancellingId(bookingId);

    const { error: cancelError } = await cancelTouristBooking({
      bookingId,
      touristId: user.id,
      reason: 'Cancelled by guest',
    });

    if (!isMountedRef.current) return;

    if (cancelError) {
      setActionError(
        sanitizeErrorMessage(cancelError, 'Could not cancel this booking. Please try again.')
      );
      setCancellingId(null);
      return;
    }

    setBookings((list) =>
      list.map((booking) =>
        booking.id === bookingId
          ? {
              ...booking,
              status: 'cancelled',
              tabGroup: 'cancelled',
              statusClass: 'cancelled',
              statusLabel: 'Cancelled',
              canCancel: false,
              hasQrPass: false,
              cancellationReason: 'Cancelled by guest',
            }
          : booking
      )
    );
    setCancellingId(null);
  }

  async function handleSubmitReview(event) {
    event.preventDefault();
    if (!user?.id || !selected || !isCompletedBookingStatus(selected.status) || submittingReview) {
      return;
    }

    setReviewError('');
    setReviewNotice('');
    setSubmittingReview(true);

    const { data, error: submitError } = await submitTouristReview({
      bookingId: selected.id,
      farmId: selected.farmId,
      touristId: user.id,
      rating: reviewRating,
      comment: reviewComment,
    });

    if (!isMountedRef.current) return;

    if (submitError) {
      setReviewError(
        sanitizeErrorMessage(submitError, 'Could not submit your review. Please try again.')
      );
      setSubmittingReview(false);
      return;
    }

    setReviewsByBookingId((current) => ({
      ...current,
      [selected.id]: data,
    }));
    setReviewComment('');
    setReviewNotice('Thank you! Your verified review has been published.');
    setSubmittingReview(false);
  }

  return (
    <Layout>
      <div className="page-shell bookings-page">
        <section className="page-introduction page-introduction--split bookings-page__header">
          <div className="page-introduction__copy">
            <h1 className="page-introduction__heading">My bookings</h1>
          </div>
          <span className="bookings-summary-badge">
            {upcomingCount} upcoming · {completedCount} completed
          </span>
        </section>

        {confirmationRef && (
          <div className="auth-alert auth-alert--success" role="status">
            <strong>Booking submitted ({confirmationRef})</strong>
            <span>
              Your request has been sent to the farm host. Your digital QR gate pass will appear
              here once confirmed.
            </span>
            <div className="auth-alert__actions">
              <button
                className="auth-alert__action"
                type="button"
                onClick={() => setConfirmationRef(null)}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="auth-alert auth-alert--error" role="alert">
            <span>{error}</span>
            <div className="auth-alert__actions">
              <button className="auth-alert__action" type="button" onClick={loadBookings}>
                Try again
              </button>
            </div>
          </div>
        )}

        {actionError && (
          <div className="auth-alert auth-alert--error" role="alert">
            <span>{actionError}</span>
          </div>
        )}

        <section
          className={`farm-impact${impactMobileOpen ? ' is-mobile-expanded' : ''}`}
          aria-labelledby="farm-impact-title"
        >
          <div className="farm-impact__mobile-bar">
            <div className="farm-impact__mobile-summary">
              <div className="farm-impact__mobile-title-row">
                <span className="farm-impact__mobile-eyebrow">Your farm impact</span>
                <span className={`farm-impact__mobile-tier farm-impact__tier-badge--${currentTier.id}`}>
                  Level {currentTier.level} {currentTier.name}
                </span>
              </div>
              <p className="farm-impact__mobile-stats">
                {activeVisitCount} {activeVisitCount === 1 ? 'visit' : 'visits'} ·{' '}
                {formatPeso(supportedTotal)}
              </p>
            </div>
            <div className="farm-impact__mobile-actions">
              <button
                type="button"
                className="farm-impact__mobile-link"
                onClick={() => setImpactOpen(true)}
              >
                Tier guide
              </button>
              <button
                type="button"
                className="farm-impact__mobile-toggle"
                aria-expanded={impactMobileOpen}
                aria-controls="farm-impact-grid"
                onClick={() => setImpactMobileOpen((current) => !current)}
              >
                {impactMobileOpen ? 'Hide ▴' : 'Details ▾'}
              </button>
            </div>
          </div>

          <div className="farm-impact__heading">
            <div>
              <h2 id="farm-impact-title">Your farm impact</h2>
              <p className="farm-impact__subtitle">
                Every confirmed farm visit funds local growers directly and counts toward Steward perks.
              </p>
            </div>
            <button
              className="farm-impact__view"
              type="button"
              onClick={() => setImpactOpen(true)}
            >
              View impact &amp; tier guide
            </button>
          </div>
          <div id="farm-impact-grid" className="farm-impact__grid">
            <article className="farm-impact__card">
              <h3>Farms supported</h3>
              <strong className="farm-impact__hero">
                {supportedFarmCount}{' '}
                <span className="farm-impact__unit">
                  {supportedFarmCount === 1 ? 'farm' : 'farms'}
                </span>
              </strong>
              <p>{formatPeso(supportedTotal)} across active &amp; past bookings</p>
              <span className="farm-impact__micro">
                92% ({formatPeso(directFarmerSupport)}) goes directly to partner farms
              </span>
            </article>
            <article className="farm-impact__card">
              <h3>Visit progress</h3>
              <strong className="farm-impact__hero">
                {activeVisitCount}{' '}
                <span className="farm-impact__unit">
                  {activeVisitCount === 1 ? 'visit' : 'visits'}
                </span>
              </strong>
              <p>
                {completedCount} completed · {upcomingCount} upcoming
              </p>
              <span className="farm-impact__micro">
                Each confirmed booking counts toward your next Steward tier
              </span>
            </article>
            <article className="farm-impact__card">
              <h3>Harvest &amp; eco impact</h3>
              <strong className="farm-impact__hero">
                {carbonNumberLabel}{' '}
                <span className="farm-impact__unit farm-impact__unit--eco">kg CO₂e</span>
              </strong>
              <p>
                {completedCount * 8} kg produce · {completedCount} zero-waste{' '}
                {completedCount === 1 ? 'tour' : 'tours'} completed
              </p>
              <span className="farm-impact__micro">
                Compared to conventional retail supply chains (4.5 kg/guest)
              </span>
            </article>
            <article className="farm-impact__card farm-impact__card--tier">
              <div className="farm-impact__tier-head">
                <h3>Steward tier</h3>
                <button
                  type="button"
                  className="farm-impact__tier-link"
                  onClick={() => {
                    setTiersGuideOpen(true);
                    setImpactOpen(true);
                  }}
                >
                  Tiers &amp; perks →
                </button>
              </div>
              <div className="farm-impact__tier-row">
                <StewardEmblem variant={currentTier.id} size={36} />
                <div className="farm-impact__tier-copy">
                  <strong className="farm-impact__hero">Level {currentTier.level}</strong>
                  <span className={`farm-impact__tier-badge farm-impact__tier-badge--${currentTier.id}`}>
                    {currentTier.name}
                  </span>
                </div>
              </div>
              <div
                className="farm-impact__progress"
                role="progressbar"
                aria-label={
                  nextTier
                    ? `Progress to Level ${nextTier.level} ${nextTier.name}`
                    : 'Highest Steward tier unlocked'
                }
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={Math.round(progressFraction * 100)}
              >
                <span style={{ '--progress-scale': progressFraction }} />
              </div>
              <p>
                {nextTier
                  ? `${visitsRemaining} more ${visitsRemaining === 1 ? 'visit' : 'visits'} to unlock ${nextTier.name}`
                  : 'Top Agri Patron tier unlocked'}
              </p>
              <span className="farm-impact__micro">
                Active perk: {currentTier.perk}
              </span>
            </article>
          </div>
        </section>

        <div className="booking-tabs" role="tablist" aria-label="Booking status">
          {TABS.map((item) => {
            const count =
              item.id === 'all'
                ? bookings.length
                : bookings.filter((booking) => booking.tabGroup === item.id).length;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={tab === item.id}
                className={`booking-tabs__tab${tab === item.id ? ' is-active' : ''}`}
                onClick={() => setTab(item.id)}
              >
                {item.label} <span className="booking-tabs__count">{count}</span>
              </button>
            );
          })}
        </div>

        {impactOpen &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="impact-dialog__backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setImpactOpen(false);
              }}
            >
              <section
                className="impact-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="impact-dialog-title"
              >
                <button
                  className="impact-dialog__close"
                  type="button"
                  aria-label="Close impact breakdown"
                  onClick={() => setImpactOpen(false)}
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </svg>
                </button>
                <p className="impact-dialog__eyebrow">Your farm impact</p>
                <h2 id="impact-dialog-title">Impact &amp; rewards breakdown</h2>

                <div className="impact-dialog__metrics" aria-label="Environmental and farmer support metrics">
                  <article className="impact-metric-card impact-metric-card--sage">
                    <div className="impact-metric-card__head">
                      <span className="impact-metric-card__icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="9" />
                          <path d="M8.5 14.5c0-3.2 2.4-5.5 6.8-5.7-.2 4.3-2.5 6.6-6.8 5.7Z" />
                          <path d="M8.5 14.5 7 17" />
                        </svg>
                      </span>
                      <span className="impact-metric-card__label">CO₂e saved</span>
                    </div>
                    <strong className="impact-metric-card__value">{carbonSavedLabel}</strong>
                    <p className="impact-metric-card__note">
                      Calculated at 4.5 kg CO₂e per guest across {activeVisitCount}{' '}
                      {activeVisitCount === 1 ? 'visit' : 'visits'} compared to conventional retail supply chains.
                    </p>
                  </article>

                  <article className="impact-metric-card impact-metric-card--terracotta">
                    <div className="impact-metric-card__head">
                      <span className="impact-metric-card__icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 20.2s-7-4.5-8.5-9.2A4.8 4.8 0 0 1 12 6.8a4.8 4.8 0 0 1 8.5 4.2c-1.5 4.7-8.5 9.2-8.5 9.2Z" />
                          <path d="M9.5 11.6 11.4 13.5 14.8 9.9" />
                        </svg>
                      </span>
                      <span className="impact-metric-card__label">Direct grower support</span>
                    </div>
                    <strong className="impact-metric-card__value">{formatPeso(directFarmerSupport)}</strong>
                    <p className="impact-metric-card__note">
                      92% of {formatPeso(supportedTotal)} goes directly to {supportedFarmCount || 0} partner{' '}
                      {supportedFarmCount === 1 ? 'farm' : 'farms'} for organic soil care and livelihoods.
                    </p>
                  </article>

                  <article className="impact-metric-card impact-metric-card--sage">
                    <div className="impact-metric-card__head">
                      <span className="impact-metric-card__icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M5 10h14l-1.3 8.2a1.8 1.8 0 0 1-1.8 1.5H8.1a1.8 1.8 0 0 1-1.8-1.5L5 10Z" />
                          <path d="M8.5 10 10.6 5.2M15.5 10 13.4 5.2M3.5 10h17" />
                          <path d="M9.5 14.2h5" />
                        </svg>
                      </span>
                      <span className="impact-metric-card__label">Food miles avoided</span>
                    </div>
                    <strong className="impact-metric-card__value">{foodMilesAvoidedKm} km saved</strong>
                    <p className="impact-metric-card__note">
                      Farm-gate harvest baskets replace ~{reusablePacksCount} single-use packs and skip cold-chain freight.
                    </p>
                  </article>
                </div>

                <h3>Farm contributions</h3>
                {supportedBookings.length > 0 ? (
                  <ul className="impact-dialog__farms">
                    {supportedBookings.map((booking) => (
                      <li key={booking.id}>
                        <span>
                          {booking.farmName} · {booking.totalLabel}
                        </span>
                        <strong>{booking.statusLabel}</strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="impact-dialog__empty">Your upcoming and completed farm bookings will appear here.</p>
                )}

                <h3>Earned emblems &amp; milestones</h3>
                <div className="impact-badge-grid">
                  <div className={`impact-badge-card${tierVisitCount >= 1 ? ' is-earned' : ' is-locked'}`}>
                    <StewardEmblem variant="first-harvest" size={38} />
                    <div>
                      <strong>First Harvest</strong>
                      <span>{tierVisitCount >= 1 ? 'Earned on your first booking' : 'Book your first farm visit'}</span>
                    </div>
                  </div>
                  <div className={`impact-badge-card${supportedFarmCount >= 1 ? ' is-earned' : ' is-locked'}`}>
                    <StewardEmblem variant="orchard-supporter" size={38} />
                    <div>
                      <strong>Orchard Supporter</strong>
                      <span>
                        {supportedFarmCount >= 1
                          ? `${formatPeso(directFarmerSupport)} direct to growers`
                          : 'Support your first partner farm'}
                      </span>
                    </div>
                  </div>
                  <div className="impact-badge-card is-current">
                    <StewardEmblem variant={currentTier.id} size={38} />
                    <div>
                      <strong>
                        Level {currentTier.level} · {currentTier.name}
                      </strong>
                      <span>Current Steward rank ({tierVisitCount} {tierVisitCount === 1 ? 'visit' : 'visits'})</span>
                    </div>
                  </div>
                </div>

                <div className="steward-roadmap">
                  <button
                    type="button"
                    className="steward-roadmap__toggle"
                    aria-expanded={tiersGuideOpen}
                    onClick={() => setTiersGuideOpen((open) => !open)}
                  >
                    <div>
                      <strong>Steward Tiers &amp; Perks Guide</strong>
                      <span>How visits unlock all 4 AgriVisit reward levels</span>
                    </div>
                    <span className={`steward-roadmap__chevron${tiersGuideOpen ? ' is-open' : ''}`} aria-hidden="true">
                      <Icon name="chevron" />
                    </span>
                  </button>

                  {tiersGuideOpen && (
                    <ol className="steward-roadmap__list">
                      {STEWARD_TIERS.map((tier) => {
                        const isCurrent = tier.id === currentTier.id;
                        const isUnlocked = tierVisitCount >= tier.minVisits;
                        const stateLabel = isCurrent
                          ? 'Current tier'
                          : isUnlocked
                            ? 'Unlocked'
                            : `Unlock at ${tier.minVisits} visits`;

                        return (
                          <li
                            key={tier.id}
                            className={`steward-tier-row${isCurrent ? ' is-current' : isUnlocked ? ' is-unlocked' : ' is-locked'}`}
                          >
                            <StewardEmblem variant={tier.id} size={42} />
                            <div className="steward-tier-row__body">
                              <div className="steward-tier-row__top">
                                <strong>
                                  Level {tier.level}: {tier.name}
                                </strong>
                                <span className="steward-tier-row__threshold">{tier.thresholdLabel}</span>
                              </div>
                              <p className="steward-tier-row__perk">{tier.perk}</p>
                            </div>
                            <span className="steward-tier-row__status">{stateLabel}</span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>

                <Link
                  className="button button--primary impact-dialog__cta"
                  to="/"
                  onClick={() => setImpactOpen(false)}
                >
                  Book another farm to level up
                </Link>
              </section>
            </div>,
            document.body
          )}

        {loading ? (
          <p className="catalog-state" role="status">
            Loading your bookings and digital gate passes…
          </p>
        ) : bookings.length === 0 && !error ? (
          <div className="catalog-empty">
            <p>You haven&rsquo;t booked a farm visit yet. Explore verified farms to reserve your first slot.</p>
            <Link className="button button--primary" to="/">
              Explore verified farms
            </Link>
          </div>
        ) : (
          <div className="bookings-master-detail">
            <section className="bookings-list-column" aria-label="Bookings list">
              {visible.length === 0 && (
                <p className="booking-list__empty">No bookings in this tab yet.</p>
              )}
              {visible.map((booking) => (
                <article
                  key={booking.id}
                  className={`booking-list-card${selected?.id === booking.id ? ' is-selected' : ''}`}
                >
                  <button
                    className="booking-list-card__select"
                    type="button"
                    onClick={() => setSelectedId(booking.id)}
                    aria-pressed={selected?.id === booking.id}
                  >
                    <img
                      className="booking-list-card__photo"
                      src={booking.photo}
                      alt=""
                      onError={(event) => handleImageFallbackError(event, FALLBACK_EXPERIENCE_PHOTO)}
                    />
                    <span className="booking-list-card__content">
                      <span className="booking-list-card__top">
                        <span className={`booking-status booking-status--${booking.statusClass}`}>
                          {booking.statusLabel}
                        </span>
                        <span className="booking-list-card__id">{booking.ref}</span>
                      </span>
                      <strong className="booking-list-card__title">
                        {booking.farmName} · {booking.experienceName}
                      </strong>
                      <span className="booking-list-card__summary">{booking.detailSummary}</span>
                      <span className="booking-list-card__payment">{booking.paymentSummary}</span>
                    </span>
                  </button>
                  <div className="booking-list-card__actions">
                    {booking.hasQrPass && (
                      <button
                        type="button"
                        className="booking-card-action"
                        onClick={() => setSelectedId(booking.id)}
                      >
                        View pass
                      </button>
                    )}
                    {canCancelBooking(booking) && (
                      <button
                        type="button"
                        className="booking-card-action booking-card-action--danger"
                        disabled={cancellingId === booking.id}
                        onClick={() => handleCancelBooking(booking.id)}
                      >
                        {cancellingId === booking.id ? 'Cancelling…' : 'Cancel booking'}
                      </button>
                    )}
                    {isCompletedBookingStatus(booking.status) &&
                      (reviewsByBookingId[booking.id] ? (
                        <button
                          type="button"
                          className="booking-card-action"
                          onClick={() => setSelectedId(booking.id)}
                        >
                          ★ {reviewsByBookingId[booking.id].rating}/5 reviewed
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="booking-card-action"
                          onClick={() => setSelectedId(booking.id)}
                        >
                          Rate visit
                        </button>
                      ))}
                    {(isCompletedBookingStatus(booking.status) ||
                      booking.status === 'cancelled' ||
                      booking.status === 'declined') && (
                      <Link
                        className="booking-card-action"
                        to={booking.farmId ? `/farm/${booking.farmId}` : '/'}
                      >
                        Book again
                      </Link>
                    )}
                  </div>
                </article>
              ))}
            </section>

            {selected && (
              <aside key={selected.id} className="booking-inspector" aria-live="polite">
                {selected.hasQrPass ? (
                  <>
                    <div className="booking-pass__head">
                      <p className="booking-inspector__eyebrow">Your farm day pass</p>
                      <span className="booking-pass__badge">AGV-PASS</span>
                    </div>
                    <h2 className="booking-inspector__title">{selected.farmName}</h2>
                    <p className="booking-inspector__experience">{selected.experienceName}</p>
                    <div className="booking-pass__qr-frame">
                      <QRCodeSVG
                        className="booking-inspector__qr"
                        value={ticketPayload(selected)}
                        size={175}
                        level="M"
                        bgColor="#ffffff"
                        fgColor="#111d17"
                        includeMargin
                        aria-label={`QR ticket ${selected.ticket?.code || selected.ref || ''} for booking ${selected.ref || ''}`}
                      />
                    </div>
                    <div className="booking-pass__code-row">
                      <code className="booking-pass__reference">
                        {selected.ticket?.code || selected.ref}
                      </code>
                      <button
                        type="button"
                        className={`booking-pass__copy${copiedTicketId === selected.id ? ' is-copied' : ''}`}
                        onClick={() => handleCopyTicketCode(selected)}
                        aria-label="Copy ticket pass code"
                      >
                        {copiedTicketId === selected.id ? (
                          <>
                            <Check size={14} strokeWidth={2.5} aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy size={14} strokeWidth={2} aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="booking-inspector__id">Booking ref: {selected.ref}</p>
                    <p className="booking-inspector__group">
                      {selected.guestLabel} · {selected.paymentMethodLabel} · {selected.totalLabel}
                    </p>
                    <span className="booking-pass__status">
                      {selected.ticket?.usedAt ? 'Checked in' : 'Valid · Not checked in'}
                    </span>
                    <p className="booking-entry__arrival">
                      Arrive by {selected.arrivalTimeLabel} at the main gate
                      {selected.farmCity ? ` (${selected.farmCity})` : ''}. Wear closed shoes and
                      bring a hat and water. One QR ticket admits your full group of{' '}
                      {selected.guests}.
                    </p>
                    <div className="booking-inspector__quick-links">
                      <a
                        href={buildCalendarDataUri(selected)}
                        download={`${(selected.ref || 'booking').toLowerCase()}.ics`}
                      >
                        Add to calendar
                      </a>
                      {selected.farmId && (
                        <Link to={`/farm/${selected.farmId}`}>View farm details</Link>
                      )}
                      {canCancelBooking(selected) && (
                        <button
                          type="button"
                          className="booking-card-action booking-card-action--danger"
                          disabled={cancellingId === selected.id}
                          onClick={() => handleCancelBooking(selected.id)}
                        >
                          {cancellingId === selected.id ? 'Cancelling…' : 'Cancel booking'}
                        </button>
                      )}
                    </div>
                    <button
                      className="booking-pass__download"
                      type="button"
                      onClick={() => window.print()}
                    >
                      Download e-ticket
                    </button>
                  </>
                ) : (
                  <>
                    <p className="booking-inspector__eyebrow">Booking details</p>
                    <span className={`booking-status booking-status--${selected.statusClass}`}>
                      {selected.statusLabel}
                    </span>
                    <h2 className="booking-inspector__title">{selected.farmName}</h2>
                    <p className="booking-inspector__experience">{selected.experienceName}</p>
                    <p className="booking-inspector__id">{selected.ref}</p>
                    <dl className="booking-inspector__breakdown">
                      <div>
                        <dt>Visit</dt>
                        <dd>{selected.detailSummary}</dd>
                      </div>
                      <div>
                        <dt>Guests</dt>
                        <dd>{selected.guestLabel}</dd>
                      </div>
                      <div>
                        <dt>Payment</dt>
                        <dd>{selected.paymentSummary}</dd>
                      </div>
                      {canCancelBooking(selected) && selected.cancelFreeUntilLabel && (
                        <div>
                          <dt>Free cancellation</dt>
                          <dd>Until {selected.cancelFreeUntilLabel}</dd>
                        </div>
                      )}
                    </dl>

                    {(selected.status === 'pending' ||
                      (selected.status === 'confirmed' && !selected.ticket)) && (
                      <div className="booking-inspector__next-step">
                        <strong>Awaiting host confirmation — QR pass issued once confirmed</strong>
                        <p>
                          Your digital Farm Day Pass will appear here automatically as soon as the
                          host confirms your session.
                        </p>
                        {canCancelBooking(selected) && (
                          <button
                            type="button"
                            className="booking-card-action booking-card-action--danger"
                            disabled={cancellingId === selected.id}
                            onClick={() => handleCancelBooking(selected.id)}
                          >
                            {cancellingId === selected.id ? 'Cancelling…' : 'Cancel booking'}
                          </button>
                        )}
                      </div>
                    )}

                    {isCompletedBookingStatus(selected.status) && (
                      <>
                        <div className="booking-inspector__next-step">
                          <strong>Visit completed</strong>
                          <p>Thank you for supporting {selected.farmName}.</p>
                          <Link
                            className="booking-card-action"
                            to={selected.farmId ? `/farm/${selected.farmId}` : '/'}
                          >
                            Book again
                          </Link>
                        </div>

                        <div className="review-card">
                          {selectedReview ? (
                            <>
                              <h3 className="review-card__heading">Your verified review</h3>
                              <div
                                className="review-card__rating"
                                aria-label={`Rated ${selectedReview.rating} out of 5 stars`}
                              >
                                {[1, 2, 3, 4, 5].map((starValue) => (
                                  <span
                                    key={starValue}
                                    className={`review-card__star${
                                      starValue <= selectedReview.rating ? ' is-filled' : ''
                                    }`}
                                  >
                                    <Icon name="star" />
                                  </span>
                                ))}
                              </div>
                              {selectedReview.comment ? (
                                <p className="review-entry__text">{selectedReview.comment}</p>
                              ) : (
                                <p className="review-card__description">
                                  Rated {selectedReview.rating} out of 5 stars.
                                </p>
                              )}
                              <p className="review-card__note is-success">
                                Published {selectedReview.dateLabel || 'on your visit'}
                              </p>
                            </>
                          ) : (
                            <>
                              <h3 className="review-card__heading">Rate your farm visit</h3>
                              <p className="review-card__description">
                                Share how your experience went at {selected.farmName}. Only verified
                                completed visits can be reviewed.
                              </p>
                              <form className="review-card__form" onSubmit={handleSubmitReview}>
                                <div
                                  className="review-card__rating"
                                  role="radiogroup"
                                  aria-label="Star rating"
                                >
                                  {[1, 2, 3, 4, 5].map((starValue) => (
                                    <button
                                      key={starValue}
                                      type="button"
                                      role="radio"
                                      aria-checked={reviewRating === starValue}
                                      aria-label={`${starValue} ${starValue === 1 ? 'star' : 'stars'}`}
                                      className={`review-card__star${
                                        starValue <= reviewRating ? ' is-filled' : ''
                                      }`}
                                      onClick={() => setReviewRating(starValue)}
                                      disabled={submittingReview}
                                    >
                                      <Icon name="star" />
                                    </button>
                                  ))}
                                </div>

                                <label className="review-card__label" htmlFor="booking-review-comment">
                                  Your review (optional)
                                </label>
                                <textarea
                                  id="booking-review-comment"
                                  className="review-card__textarea"
                                  placeholder="What did you enjoy most about the farm, host, or harvest?"
                                  maxLength={1000}
                                  value={reviewComment}
                                  onChange={(event) => setReviewComment(event.target.value)}
                                  disabled={submittingReview}
                                />

                                {reviewError && (
                                  <p className="review-card__note is-error" role="alert">
                                    {reviewError}
                                  </p>
                                )}
                                {reviewNotice && (
                                  <p className="review-card__note is-success" role="status">
                                    {reviewNotice}
                                  </p>
                                )}

                                <div className="review-card__footer">
                                  <span className="review-card__note">
                                    {reviewRating} of 5 stars selected
                                  </span>
                                  <button
                                    type="submit"
                                    className="button button--primary"
                                    disabled={submittingReview}
                                  >
                                    {submittingReview ? 'Submitting…' : 'Submit review'}
                                  </button>
                                </div>
                              </form>
                            </>
                          )}
                        </div>
                      </>
                    )}

                    {(selected.status === 'cancelled' || selected.status === 'declined') && (
                      <div className="booking-inspector__next-step">
                        <strong>
                          {selected.status === 'declined' ? 'Booking declined' : 'Booking cancelled'}
                        </strong>
                        {selected.cancellationReason && <p>{selected.cancellationReason}</p>}
                        <p>{selected.paymentSummary}</p>
                        <Link
                          className="booking-card-action"
                          to={selected.farmId ? `/farm/${selected.farmId}` : '/'}
                        >
                          Book again
                        </Link>
                      </div>
                    )}
                  </>
                )}
              </aside>
            )}
          </div>
        )}
      </div>
    </Layout>
  );
}
