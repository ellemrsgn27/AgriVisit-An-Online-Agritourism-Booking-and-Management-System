import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { formatPeso } from '../lib/catalog.js';
import {
  buildCalendarDataUri,
  cancelTouristBooking,
  fetchTouristBookings,
} from '../lib/bookings.js';
import { fetchTouristReviews, submitTouristReview } from '../lib/reviews.js';

const TABS = [
  { id: 'all', label: 'All bookings' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'past', label: 'Past visits' },
  { id: 'cancelled', label: 'Cancelled' },
];

function ticketPayload(booking) {
  return JSON.stringify({
    code: booking.ticket?.code || booking.ref,
    ref: booking.ref,
    bookingId: booking.id,
    guests: booking.guests,
    paymentMethod: booking.paymentMethodLabel,
    total: booking.total,
  });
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
  const [selectedId, setSelectedId] = useState(newBookingId);
  const [confirmationRef, setConfirmationRef] = useState(newBookingRef);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewNotice, setReviewNotice] = useState('');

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

    if (bookingsRes.error) {
      setError('We could not load your bookings right now. Please try again.');
      setBookings([]);
      setLoading(false);
      return;
    }

    setBookings(bookingsRes.data);
    setReviewsByBookingId(reviewsRes.data || {});
    setSelectedId((current) => {
      if (current && bookingsRes.data.some((item) => item.id === current)) return current;
      if (newBookingId && bookingsRes.data.some((item) => item.id === newBookingId)) {
        return newBookingId;
      }
      return bookingsRes.data[0]?.id || null;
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

      setBookings(bookingsRes.data);
      setReviewsByBookingId(reviewsRes.data || {});
      setSelectedId((current) => {
        if (current && bookingsRes.data.some((item) => item.id === current)) return current;
        if (newBookingId && bookingsRes.data.some((item) => item.id === newBookingId)) {
          return newBookingId;
        }
        return bookingsRes.data[0]?.id || null;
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
  const completedCount = bookings.filter((booking) => booking.status === 'completed').length;
  const supportedBookings = bookings.filter(
    (booking) => booking.status !== 'cancelled' && booking.status !== 'declined'
  );
  const supportedFarmCount = new Set(supportedBookings.map((booking) => booking.farmId)).size;
  const supportedTotal = supportedBookings.reduce((sum, booking) => sum + (booking.total || 0), 0);
  const supportedGuests = supportedBookings.reduce(
    (sum, booking) => sum + Math.max(1, Number(booking.guests) || 1),
    0
  );
  const activeVisitCount = completedCount + upcomingCount;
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

  async function handleCancelBooking(bookingId) {
    if (!user?.id || cancellingId) return;
    setActionError('');
    setCancellingId(bookingId);

    const { error: cancelError } = await cancelTouristBooking({
      bookingId,
      touristId: user.id,
      reason: 'Cancelled by guest',
    });

    if (cancelError) {
      setActionError(cancelError.message || 'Could not cancel this booking. Please try again.');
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
    if (!user?.id || !selected || selected.status !== 'completed' || submittingReview) return;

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

    if (submitError) {
      setReviewError(submitError.message || 'Could not submit your review. Please try again.');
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

        <section className="farm-impact" aria-labelledby="farm-impact-title">
          <div className="farm-impact__heading">
            <h2 id="farm-impact-title">Your farm impact</h2>
            <button
              className="farm-impact__view"
              type="button"
              onClick={() => setImpactOpen(true)}
            >
              View impact breakdown
            </button>
          </div>
          <div className="farm-impact__grid">
            <article className="farm-impact__card">
              <h3>Farms supported</h3>
              <strong className="farm-impact__hero">
                {supportedFarmCount}{' '}
                <span className="farm-impact__unit">
                  {supportedFarmCount === 1 ? 'farm' : 'farms'}
                </span>
              </strong>
              <p>{formatPeso(supportedTotal)} across active &amp; past bookings</p>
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
            </article>
            <article className="farm-impact__card farm-impact__card--tier">
              <h3>Steward tier</h3>
              <div className="farm-impact__tier-row">
                <strong className="farm-impact__hero">Level 2</strong>
                <span className="farm-impact__tier-badge">Harvester</span>
              </div>
              <div
                className="farm-impact__progress"
                role="progressbar"
                aria-label="Progress to Farm Steward perk"
                aria-valuemin="0"
                aria-valuemax="3"
                aria-valuenow={Math.min(3, completedCount + 1)}
              >
                <span style={{ '--progress-scale': Math.min(1, (completedCount + 1) / 3) }} />
              </div>
              <p>
                {upcomingCount
                  ? '1 more visit to unlock Farm Steward'
                  : 'Book a visit to unlock Farm Steward'}
              </p>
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
                      Across {activeVisitCount} {activeVisitCount === 1 ? 'visit' : 'visits'} ({completedCount} completed · {upcomingCount} upcoming) via direct farm-gate sourcing instead of retail supply chains.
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
                      92% direct to {supportedFarmCount || 0} partner {supportedFarmCount === 1 ? 'farm' : 'farms'} for organic soil care, heirloom seedlings, and local livelihoods.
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
                      Zero-waste harvest baskets replace ~{reusablePacksCount} single-use packs and skip cold-chain freight.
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
                <h3>Earned &amp; next-tier badges</h3>
                <div className="impact-dialog__badges">
                  <span>First Harvest</span>
                  <span>Orchard Supporter</span>
                  <span className="impact-dialog__badge--locked">
                    🔒 Farm Steward · Complimentary seasonal harvest basket + priority weekend slots
                  </span>
                </div>
                <Link
                  className="button button--primary impact-dialog__cta"
                  to="/discovery"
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
            <Link className="button button--primary" to="/discovery">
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
                    <img className="booking-list-card__photo" src={booking.photo} alt="" />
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
                    {booking.canCancel && (
                      <button
                        type="button"
                        className="booking-card-action booking-card-action--danger"
                        disabled={cancellingId === booking.id}
                        onClick={() => handleCancelBooking(booking.id)}
                      >
                        {cancellingId === booking.id ? 'Cancelling…' : 'Cancel booking'}
                      </button>
                    )}
                    {booking.status === 'completed' &&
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
                    {(booking.status === 'completed' ||
                      booking.status === 'cancelled' ||
                      booking.status === 'declined') && (
                      <Link
                        className="booking-card-action"
                        to={booking.farmId ? `/farm/${booking.farmId}` : '/discovery'}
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
                    <p className="booking-inspector__eyebrow">Your farm day pass</p>
                    <h2 className="booking-inspector__title">{selected.farmName}</h2>
                    <p className="booking-inspector__experience">{selected.experienceName}</p>
                    <QRCodeSVG
                      className="booking-inspector__qr"
                      value={ticketPayload(selected)}
                      size={190}
                      level="M"
                      includeMargin
                      aria-label={`QR ticket ${selected.ticket.code} for booking ${selected.ref}`}
                    />
                    <p className="booking-pass__reference">{selected.ticket.code}</p>
                    <p className="booking-inspector__id">Booking ref: {selected.ref}</p>
                    <p className="booking-inspector__group">
                      {selected.guestLabel} · {selected.paymentMethodLabel} · {selected.totalLabel}
                    </p>
                    <span className="booking-pass__status">
                      {selected.ticket.usedAt ? 'Checked in' : 'Valid · Not checked in'}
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
                        download={`${selected.ref.toLowerCase()}.ics`}
                      >
                        Add to calendar
                      </a>
                      {selected.farmId && (
                        <Link to={`/farm/${selected.farmId}`}>View farm details</Link>
                      )}
                      {selected.canCancel && !selected.ticket.usedAt && (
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
                      {selected.canCancel && selected.cancelFreeUntilLabel && (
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
                        {selected.canCancel && (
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

                    {selected.status === 'completed' && (
                      <>
                        <div className="booking-inspector__next-step">
                          <strong>Visit completed</strong>
                          <p>Thank you for supporting {selected.farmName}.</p>
                          <Link
                            className="booking-card-action"
                            to={selected.farmId ? `/farm/${selected.farmId}` : '/discovery'}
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
                          to={selected.farmId ? `/farm/${selected.farmId}` : '/discovery'}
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
