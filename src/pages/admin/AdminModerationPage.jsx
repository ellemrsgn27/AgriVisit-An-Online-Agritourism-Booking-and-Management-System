import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminLayout from '../../components/AdminLayout.jsx';
import CustomSelect from '../../components/CustomSelect.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPeso } from '../../lib/catalog.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';
import {
  fetchAdminWorkspace,
  updateExperienceStatus,
  updateReviewStatus,
} from '../../lib/admin.js';

const BOOKING_COLUMNS = { gridTemplateColumns: '1fr 1.2fr 0.7fr 0.7fr' };

const BOOKING_STATUS_TONE = {
  confirmed: 'valid',
  checked_in: 'valid',
  completed: 'valid',
  pending: 'pending',
  cancelled: 'danger',
  declined: 'danger',
};

function formatDate(isoValue) {
  if (!isoValue) return '—';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-PH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(isoValue) {
  if (!isoValue) return '—';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-PH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function renderStarsText(rating) {
  const safe = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
  return `${'★'.repeat(safe)}${'☆'.repeat(5 - safe)}`;
}

export default function AdminModerationPage() {
  const { account } = useAuth();
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reviewFilter, setReviewFilter] = useState('all');
  const [selectedReviewId, setSelectedReviewId] = useState(null);
  const [updatingReviewId, setUpdatingReviewId] = useState(null);
  const [expFilter, setExpFilter] = useState('all');
  const [selectedExpId, setSelectedExpId] = useState(null);
  const [bookingStatusFilter, setBookingStatusFilter] = useState('all');
  const [updatingExpId, setUpdatingExpId] = useState(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: fetchError } = await fetchAdminWorkspace();
    if (fetchError) {
      setError(sanitizeErrorMessage(fetchError, 'We could not load moderation data right now.'));
      setLoading(false);
      return;
    }

    setWorkspace(data);
    setSelectedReviewId((current) => {
      if (current && (data.reviews || []).some((item) => item.id === current)) return current;
      return data.reviews?.[0]?.id || null;
    });
    setSelectedExpId((current) => {
      if (current && data.experiences.some((item) => item.id === current)) return current;
      return data.experiences[0]?.id || null;
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setError('');
      const { data, error: fetchError } = await fetchAdminWorkspace();
      if (!active) return;
      if (fetchError) {
        setError(sanitizeErrorMessage(fetchError, 'We could not load moderation data right now.'));
        setLoading(false);
        return;
      }

      setWorkspace(data);
      setSelectedReviewId(data.reviews?.[0]?.id || null);
      setSelectedExpId(data.experiences[0]?.id || null);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, []);

  const reviews = workspace?.reviews || [];
  const activityLogs = workspace?.activityLogs || [];
  const experiences = workspace?.experiences || [];
  const farms = workspace?.farms || [];
  const bookings = workspace?.bookings || [];
  const tickets = workspace?.tickets || [];

  const filteredReviews = useMemo(() => {
    if (reviewFilter === 'all') return reviews;
    return reviews.filter((review) => review.status === reviewFilter);
  }, [reviews, reviewFilter]);

  const selectedReview =
    filteredReviews.find((review) => review.id === selectedReviewId) ||
    filteredReviews[0] ||
    null;

  const publishedReviewsCount = reviews.filter((review) => review.status === 'published').length;
  const hiddenReviewsCount = reviews.filter((review) => review.status === 'hidden').length;

  const reviewActivityLogs = useMemo(
    () =>
      activityLogs
        .filter(
          (entry) =>
            entry.targetType === 'review' || String(entry.action || '').startsWith('review_')
        )
        .slice(0, 6),
    [activityLogs]
  );

  const filteredExperiences = useMemo(() => {
    if (expFilter === 'all') return experiences;
    return experiences.filter((exp) => exp.status === expFilter);
  }, [experiences, expFilter]);

  const selectedExp =
    filteredExperiences.find((exp) => exp.id === selectedExpId) ||
    filteredExperiences[0] ||
    null;

  const filteredBookings = useMemo(() => {
    if (bookingStatusFilter === 'all') return bookings;
    return bookings.filter((booking) => booking.status === bookingStatusFilter);
  }, [bookings, bookingStatusFilter]);

  const bookingById = useMemo(
    () => new Map(bookings.map((booking) => [booking.id, booking])),
    [bookings]
  );

  const publishedCount = experiences.filter((exp) => exp.status === 'published').length;
  const draftCount = experiences.filter((exp) => exp.status === 'draft').length;
  const usedTicketsCount = tickets.filter((ticket) => Boolean(ticket.usedAt)).length;
  const approvedFarmsCount = farms.filter((farm) => farm.status === 'approved').length;

  async function handleUpdateReviewStatus(review, nextStatus) {
    if (!review?.id || updatingReviewId) return;
    setUpdatingReviewId(review.id);
    setError('');
    setNotice('');

    const { error: updateError } = await updateReviewStatus(review.id, nextStatus, {
      adminId: account?.id || null,
      farmName: review.farmName,
      reviewerName: review.reviewerName,
    });

    if (updateError) {
      setError(sanitizeErrorMessage(updateError, 'Could not update review visibility.'));
      setUpdatingReviewId(null);
      return;
    }

    await loadWorkspace();
    setSelectedReviewId(review.id);
    setNotice(
      nextStatus === 'hidden'
        ? `Hid review from ${review.reviewerName} for ${review.farmName}.`
        : `Restored review from ${review.reviewerName} for ${review.farmName}.`
    );
    setUpdatingReviewId(null);
  }

  async function handleToggleExperienceStatus(experience, nextStatus) {
    if (updatingExpId) return;
    setUpdatingExpId(experience.id);
    setError('');
    setNotice('');

    const { error: updateError } = await updateExperienceStatus(experience.id, nextStatus);
    if (updateError) {
      setError(sanitizeErrorMessage(updateError, 'Could not update experience status.'));
      setUpdatingExpId(null);
      return;
    }

    await loadWorkspace();
    setNotice(
      nextStatus === 'published'
        ? `Published "${experience.name}" to public discovery.`
        : `Unpublished "${experience.name}" (moved to draft).`
    );
    setUpdatingExpId(null);
  }

  return (
    <AdminLayout title="Moderation and platform oversight" crumb="Administration / Moderation">
      <section className="admin-intro">
        <div className="admin-intro__copy">
          <p className="admin-eyebrow">Administration / Moderation &amp; oversight</p>
        </div>
        <div className="admin-actions">
          <button
            className="admin-button"
            type="button"
            disabled={loading}
            onClick={loadWorkspace}
          >
            <Icon name="history" />
            Refresh data
          </button>
        </div>
      </section>

      {error && (
        <div className="auth-alert auth-alert--error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="auth-alert auth-alert--success" role="status">
          <span>{notice}</span>
        </div>
      )}

      <section className="admin-metrics">
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Published experiences</span>
            <Icon name="star" />
          </p>
          <p className="admin-metric__value">{publishedCount}</p>
          <p className="admin-metric__note">{draftCount} saved as draft</p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Platform bookings</span>
            <Icon name="calendar" />
          </p>
          <p className="admin-metric__value">{bookings.length}</p>
          <p className="admin-metric__note">
            {bookings.filter((b) => b.status === 'pending').length} pending &middot;{' '}
            {bookings.filter((b) => b.status === 'confirmed').length} confirmed
          </p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Issued QR passes</span>
            <Icon name="ticket" />
          </p>
          <p className="admin-metric__value">{tickets.length}</p>
          <p className="admin-metric__note">{usedTicketsCount} checked in at gate</p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Approved farms</span>
            <Icon name="shield" />
          </p>
          <p className="admin-metric__value">{approvedFarmsCount}</p>
          <p className="admin-metric__note">Of {farms.length} registered farms</p>
        </article>
      </section>

      {loading ? (
        <p className="catalog-state" role="status">
          Loading customer reviews, platform listings, bookings, and tickets…
        </p>
      ) : (
        <>
          <section className="admin-grid" aria-labelledby="admin-reviews-heading">
            <div className="admin-panel">
              <div className="admin-panel__head">
                <h2 id="admin-reviews-heading" className="admin-panel__title">
                  Customer reviews
                </h2>
                <span className="admin-pill admin-pill--muted">
                  {filteredReviews.length} {filteredReviews.length === 1 ? 'review' : 'reviews'}
                </span>
              </div>

              <div className="admin-tabs">
                {[
                  { id: 'all', label: `All (${reviews.length})` },
                  { id: 'published', label: `Published (${publishedReviewsCount})` },
                  { id: 'hidden', label: `Hidden (${hiddenReviewsCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`admin-button admin-button--quiet${
                      reviewFilter === tab.id ? ' admin-button--primary' : ''
                    }`}
                    onClick={() => setReviewFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filteredReviews.length === 0 ? (
                <p className="admin-note">
                  {reviews.length === 0
                    ? 'No customer reviews have been submitted yet.'
                    : 'No customer reviews match this filter.'}
                </p>
              ) : (
                <div className="admin-list">
                  {filteredReviews.map((review) => (
                    <button
                      key={review.id}
                      type="button"
                      className="admin-review-card"
                      style={{
                        background:
                          review.id === selectedReview?.id
                            ? 'var(--color-surface-subtle)'
                            : 'var(--color-surface)',
                      }}
                      onClick={() => {
                        setSelectedReviewId(review.id);
                        setNotice('');
                        setError('');
                      }}
                    >
                      <div className="admin-review-card__top">
                        <span
                          className="admin-review-stars"
                          aria-label={`${review.rating} out of 5 stars`}
                        >
                          {renderStarsText(review.rating)}
                          <span className="admin-review-stars__score">
                            {review.rating} ★
                          </span>
                        </span>
                        <span
                          className={`admin-pill admin-pill--${
                            review.status === 'published' ? 'valid' : 'alert'
                          }`}
                        >
                          {review.status === 'published' ? 'Published' : 'Hidden'}
                        </span>
                      </div>

                      <strong style={{ display: 'block', marginTop: 8 }}>
                        {review.farmName}
                        {review.farmCity ? ` · ${review.farmCity}` : ''}
                      </strong>
                      <small style={{ display: 'block', marginTop: 2 }}>
                        {review.reviewerName}
                        {review.reviewerEmail ? ` (${review.reviewerEmail})` : ''} &middot;{' '}
                        {formatDate(review.createdAt)}
                      </small>
                      <p className="admin-review-excerpt">
                        {review.comment || 'No written comment provided.'}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-panel">
              {selectedReview ? (
                <>
                  <div className="admin-panel__head">
                    <h2 className="admin-panel__title">Review inspection</h2>
                    <span
                      className={`admin-pill admin-pill--${
                        selectedReview.status === 'published' ? 'valid' : 'alert'
                      }`}
                    >
                      {selectedReview.status === 'published' ? 'Published' : 'Hidden'}
                    </span>
                  </div>

                  <div className="admin-review-meta">
                    <span
                      className="admin-review-stars"
                      aria-label={`${selectedReview.rating} out of 5 stars`}
                    >
                      {renderStarsText(selectedReview.rating)}
                      <span className="admin-review-stars__score">
                        {selectedReview.rating} / 5 ★
                      </span>
                    </span>
                    <strong style={{ marginTop: 6 }}>{selectedReview.farmName}</strong>
                    <p className="admin-note">
                      Reviewer: {selectedReview.reviewerName}
                      {selectedReview.reviewerEmail ? ` · ${selectedReview.reviewerEmail}` : ''}
                    </p>
                    <p className="admin-note">
                      Submitted: {formatDateTime(selectedReview.createdAt)}
                      {selectedReview.bookingRef ? ` · Booking ${selectedReview.bookingRef}` : ''}
                    </p>
                    {selectedReview.experienceName && (
                      <p className="admin-note">
                        Experience: {selectedReview.experienceName}
                      </p>
                    )}
                    {selectedReview.moderatedAt && (
                      <p className="admin-note">
                        Last moderated: {formatDateTime(selectedReview.moderatedAt)}
                        {selectedReview.moderatorName
                          ? ` by ${selectedReview.moderatorName}`
                          : ''}
                      </p>
                    )}
                  </div>

                  <p className="admin-review-comment">
                    {selectedReview.comment || 'No written comment provided by this reviewer.'}
                  </p>

                  <div className="admin-actions">
                    {selectedReview.status !== 'hidden' ? (
                      <button
                        className="admin-button admin-button--destructive"
                        type="button"
                        disabled={updatingReviewId === selectedReview.id}
                        onClick={() => handleUpdateReviewStatus(selectedReview, 'hidden')}
                      >
                        {updatingReviewId === selectedReview.id ? 'Updating…' : 'Hide review'}
                      </button>
                    ) : (
                      <button
                        className="admin-button admin-button--primary"
                        type="button"
                        disabled={updatingReviewId === selectedReview.id}
                        onClick={() => handleUpdateReviewStatus(selectedReview, 'published')}
                      >
                        <Icon name="check" />
                        {updatingReviewId === selectedReview.id ? 'Updating…' : 'Restore review'}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p className="admin-note">Select a customer review to inspect or moderate it.</p>
              )}

              <div className="admin-subsection">
                <h3 className="admin-panel__title">Recent moderation log</h3>
                {reviewActivityLogs.length === 0 ? (
                  <p className="admin-note">
                    Hide or restore actions on customer reviews will appear here.
                  </p>
                ) : (
                  <div className="admin-list">
                    {reviewActivityLogs.map((entry) => (
                      <div key={entry.id} className="admin-list__row">
                        <div style={{ flex: 1 }}>
                          <strong>{entry.summary}</strong>
                          <small>
                            {entry.adminName} &middot; {formatDateTime(entry.createdAt)}
                          </small>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="admin-grid">
            <div className="admin-panel">
              <div className="admin-panel__head">
                <h2 className="admin-panel__title">Experience listings</h2>
                <span className="admin-pill admin-pill--muted">
                  {filteredExperiences.length} listings
                </span>
              </div>

              <div className="admin-tabs">
                {[
                  { id: 'all', label: `All (${experiences.length})` },
                  { id: 'published', label: `Published (${publishedCount})` },
                  { id: 'draft', label: `Draft (${draftCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`admin-button admin-button--quiet${
                      expFilter === tab.id ? ' admin-button--primary' : ''
                    }`}
                    onClick={() => setExpFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {filteredExperiences.length === 0 ? (
                <p className="admin-note">No experiences in this filter.</p>
              ) : (
                <div className="admin-list">
                  {filteredExperiences.map((exp) => (
                    <button
                      key={exp.id}
                      type="button"
                      className="admin-list__row"
                      style={{
                        border: '1px solid var(--color-border)',
                        borderRadius: 8,
                        padding: 14,
                        background:
                          exp.id === selectedExp?.id
                            ? 'var(--color-surface-subtle)'
                            : 'var(--color-surface)',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                      onClick={() => {
                        setSelectedExpId(exp.id);
                        setNotice('');
                        setError('');
                      }}
                    >
                      <div style={{ flex: 1 }}>
                        <strong>
                          {exp.name} &middot; {exp.farmName}
                        </strong>
                        <small>
                          {exp.categoryName} &middot; {exp.durationLabel} &middot; {exp.priceLabel}
                        </small>
                        <div style={{ marginTop: 8 }}>
                          <span
                            className={`admin-pill admin-pill--${
                              exp.status === 'published' ? 'valid' : 'pending'
                            }`}
                          >
                            {exp.status === 'published' ? 'Published' : 'Draft'}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-panel">
              {selectedExp ? (
                <>
                  <div className="admin-panel__head">
                    <h2 className="admin-panel__title">Experience inspection</h2>
                    <span
                      className={`admin-pill admin-pill--${
                        selectedExp.status === 'published' ? 'valid' : 'pending'
                      }`}
                    >
                      {selectedExp.status === 'published' ? 'Published' : 'Draft'}
                    </span>
                  </div>

                  <div>
                    <strong>{selectedExp.name}</strong>
                    <p className="admin-note">
                      {selectedExp.farmName}
                      {selectedExp.farmCity ? ` · ${selectedExp.farmCity}` : ''}
                    </p>
                    <p className="admin-note">
                      {selectedExp.categoryName} &middot; {selectedExp.durationLabel} &middot;{' '}
                      {selectedExp.priceLabel} / guest &middot; Max {selectedExp.maxGuests} guests
                    </p>
                  </div>

                  <p className="admin-note">
                    {selectedExp.description || 'No description provided for this experience.'}
                  </p>

                  <div className="admin-actions">
                    {selectedExp.status !== 'published' ? (
                      <button
                        className="admin-button admin-button--primary"
                        type="button"
                        disabled={updatingExpId === selectedExp.id}
                        onClick={() => handleToggleExperienceStatus(selectedExp, 'published')}
                      >
                        <Icon name="check" />
                        {updatingExpId === selectedExp.id ? 'Updating…' : 'Publish experience'}
                      </button>
                    ) : (
                      <button
                        className="admin-button admin-button--destructive"
                        type="button"
                        disabled={updatingExpId === selectedExp.id}
                        onClick={() => handleToggleExperienceStatus(selectedExp, 'draft')}
                      >
                        {updatingExpId === selectedExp.id ? 'Updating…' : 'Unpublish to draft'}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <p className="admin-note">Select an experience listing to inspect it.</p>
              )}
            </div>
          </section>

          <section className="admin-grid">
            <div className="admin-panel">
              <div className="admin-panel__head">
                <h2 className="admin-panel__title">All platform bookings</h2>
                <CustomSelect
                  variant="compact"
                  align="right"
                  ariaLabel="Filter bookings by status"
                  value={bookingStatusFilter}
                  onChange={(value) => setBookingStatusFilter(value)}
                  options={[
                    { value: 'all', label: `All (${bookings.length})` },
                    { value: 'pending', label: 'Pending' },
                    { value: 'confirmed', label: 'Confirmed' },
                    { value: 'completed', label: 'Completed' },
                    { value: 'cancelled', label: 'Cancelled' },
                    { value: 'declined', label: 'Declined' },
                  ]}
                />
              </div>

              {filteredBookings.length === 0 ? (
                <p className="admin-note">No bookings match this filter.</p>
              ) : (
                <div className="table-scroll">
                  <div className="admin-table">
                    <div className="admin-table__head" style={BOOKING_COLUMNS}>
                      <span>Reference</span>
                      <span>Guest &amp; farm</span>
                      <span>Status</span>
                      <span>Total</span>
                    </div>
                    {filteredBookings.slice(0, 12).map((booking) => (
                      <div key={booking.id} className="admin-table__row" style={BOOKING_COLUMNS}>
                        <div>
                          <strong>{booking.ref}</strong>
                          <p className="admin-note">{booking.slotDateLabel}</p>
                        </div>
                        <div>
                          <strong>{booking.guestName}</strong>
                          <p className="admin-note">{booking.farmName}</p>
                        </div>
                        <span
                          className={`admin-pill admin-pill--${
                            BOOKING_STATUS_TONE[booking.status] || 'muted'
                          }`}
                        >
                          {booking.status}
                        </span>
                        <span>{formatPeso(booking.total)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="admin-panel">
              <div className="admin-panel__head">
                <h2 className="admin-panel__title">Issued QR gate passes</h2>
                <span className="admin-pill admin-pill--muted">{tickets.length} passes</span>
              </div>

              {tickets.length === 0 ? (
                <p className="admin-note">No QR gate passes have been issued yet.</p>
              ) : (
                <div className="admin-list">
                  {tickets.slice(0, 10).map((ticket) => {
                    const booking = bookingById.get(ticket.bookingId);
                    return (
                      <div key={ticket.id} className="admin-list__row">
                        <span className="admin-icon-box">
                          <Icon name="ticket" />
                        </span>
                        <div style={{ flex: 1 }}>
                          <strong>{ticket.code}</strong>
                          <small>
                            {booking
                              ? `${booking.ref} · ${booking.guestName} · ${booking.farmName}`
                              : `Issued ${formatDate(ticket.issuedAt)}`}
                          </small>
                        </div>
                        <span
                          className={`admin-pill admin-pill--${
                            ticket.usedAt ? 'muted' : 'valid'
                          }`}
                        >
                          {ticket.usedAt ? 'Checked in' : 'Valid'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </AdminLayout>
  );
}
