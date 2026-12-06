import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import Icon from '../../components/Icon.jsx';
import { buildSixMonthSeries, MonthlyBarChart } from '../../components/AnalyticsCharts.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPeso } from '../../lib/catalog.js';
import { fetchOwnerWorkspace } from '../../lib/owner.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';

const BOOKING_STATUS_LABEL = {
  confirmed: 'Not checked in',
  checked_in: 'Checked in',
  completed: 'Checked in',
  pending: 'Pending',
  cancelled: 'Cancelled',
  declined: 'Declined',
};

const FARM_STATUS_LABEL = {
  approved: 'Approved · Live on catalog',
  pending: 'Pending verification',
  documents_missing: 'Documents missing',
  visit_due: 'Site visit due',
  suspended: 'Suspended',
};

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function getTodayIso() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function OwnerOverviewPage() {
  const { account } = useAuth();
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!account?.id) return;
    setLoading(true);
    setError('');
    const { data, error: fetchError } = await fetchOwnerWorkspace(account.id);
    if (!isMountedRef.current) return;
    if (fetchError) {
      setError(
        sanitizeErrorMessage(fetchError, 'We could not load your owner workspace right now.')
      );
      setLoading(false);
      return;
    }
    setWorkspace(data);
    setLoading(false);
  }, [account?.id]);

  useEffect(() => {
    let active = true;

    async function run() {
      if (!account?.id) return;
      setLoading(true);
      setError('');
      const { data, error: fetchError } = await fetchOwnerWorkspace(account.id);
      if (!active) return;
      if (fetchError) {
        setError(
          sanitizeErrorMessage(fetchError, 'We could not load your owner workspace right now.')
        );
        setLoading(false);
        return;
      }
      setWorkspace(data);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [account?.id]);

  const farm = workspace?.farm || null;
  const experiences = workspace?.experiences || [];
  const slots = workspace?.slots || [];
  const bookings = workspace?.bookings || [];

  const todayIso = getTodayIso();
  const activeBookings = bookings.filter(
    (booking) => booking.status !== 'cancelled' && booking.status !== 'declined'
  );
  const todaysBookings = activeBookings.filter((booking) => booking.slotDate === todayIso);
  const todaysGuests = todaysBookings.reduce((sum, booking) => sum + booking.guests, 0);
  const upcomingBookings = bookings.filter(
    (booking) => booking.status === 'pending' || booking.status === 'confirmed'
  );
  const pendingCount = bookings.filter((booking) => booking.status === 'pending').length;
  const completedCount = bookings.filter(
    (booking) => booking.status === 'completed' || booking.status === 'checked_in'
  ).length;

  const grossRevenue = bookings
    .filter(
      (booking) =>
        booking.status === 'confirmed' ||
        booking.status === 'checked_in' ||
        booking.status === 'completed'
    )
    .reduce((sum, booking) => sum + booking.total, 0);
  const paidRevenue = bookings
    .filter((booking) => booking.payment?.status === 'paid')
    .reduce((sum, booking) => sum + booking.payment.amount, 0);

  const monthlyRevenueSeries = useMemo(
    () =>
      buildSixMonthSeries(
        bookings.filter(
          (booking) =>
            booking.status === 'confirmed' ||
            booking.status === 'checked_in' ||
            booking.status === 'completed'
        ),
        {
          getDate: (booking) => booking.slotDate || booking.createdAt,
          getAmount: (booking) => booking.total,
        }
      ),
    [bookings]
  );

  const publishedExperiences = experiences.filter((exp) => exp.status === 'published');
  const draftExperiences = experiences.filter((exp) => exp.status === 'draft');
  const openSlotsLeft = slots
    .filter((slot) => slot.isOpen)
    .reduce((sum, slot) => sum + slot.slotsLeft, 0);
  const lowSlots = slots.filter(
    (slot) => slot.isOpen && slot.slotsLeft > 0 && slot.slotsLeft <= 3
  );

  const arrivalsList = (todaysBookings.length > 0 ? todaysBookings : upcomingBookings)
    .slice()
    .sort((a, b) => {
      const dateCmp = String(a.slotDate || '').localeCompare(String(b.slotDate || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(a.slotStartsAt || '').localeCompare(String(b.slotStartsAt || ''));
    })
    .slice(0, 5);

  const farmStatusTone =
    farm?.status === 'approved'
      ? 'valid'
      : farm?.status === 'suspended'
        ? 'cancelled'
        : 'pending';

  return (
    <OwnerLayout title="Overview">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">
            {getGreeting()}, {account?.first_name || 'Host'}.
          </h1>
          {farm && (
            <p className="console-card__text">
              {farm.name} &middot; {farm.city} &middot;{' '}
              <span className={`booking-status booking-status--${farmStatusTone}`}>
                {FARM_STATUS_LABEL[farm.status] || farm.status}
              </span>
            </p>
          )}
        </div>
        {farm ? (
          <Link className="button button--primary" to="/owner/qr-checkin">
            Open check-in <Icon name="scan" className="button__icon" />
          </Link>
        ) : (
          <Link className="button button--primary" to="/owner/farm-profile">
            Set up farm profile
          </Link>
        )}
      </div>

      {error && (
        <div className="auth-alert auth-alert--error" role="alert">
          <span>{error}</span>
          <div className="auth-alert__actions">
            <button className="auth-alert__action" type="button" onClick={loadWorkspace}>
              Try again
            </button>
          </div>
        </div>
      )}

      {loading && (
        <p className="catalog-state" role="status">
          Loading your farm overview…
        </p>
      )}

      {!loading && !error && !farm && (
        <article className="console-card">
          <h2 className="console-card__title">Complete your farm profile to get started</h2>
          <p className="console-card__text">
            Your owner account is active, but you have not submitted your farm listing yet. Add
            your farm details, location, and opening hours so an administrator can verify and
            publish your farm.
          </p>
          <div>
            <Link className="button button--primary" to="/owner/farm-profile">
              Create farm profile
            </Link>
          </div>
        </article>
      )}

      {!loading && !error && farm && (
        <>
          <div className="stat-grid">
            <article className="stat-card">
              <p className="stat-card__label">Today&rsquo;s guests</p>
              <p className="stat-card__value">{todaysGuests}</p>
              <p className="stat-card__note">
                {todaysBookings.length > 0
                  ? `${todaysBookings.length} ${todaysBookings.length === 1 ? 'booking' : 'bookings'} scheduled today`
                  : 'No arrivals scheduled for today'}
              </p>
            </article>
            <article className="stat-card">
              <p className="stat-card__label">Upcoming bookings</p>
              <p className="stat-card__value">{upcomingBookings.length}</p>
              <p className="stat-card__note">
                {pendingCount} awaiting confirmation &middot; {completedCount} completed
              </p>
            </article>
            <article className="stat-card">
              <p className="stat-card__label">Confirmed revenue</p>
              <p className="stat-card__value">{formatPeso(grossRevenue)}</p>
              <p className="stat-card__note">{formatPeso(paidRevenue)} recorded as paid</p>
            </article>
            <article className="stat-card">
              <p className="stat-card__label">Published experiences</p>
              <p className="stat-card__value">{publishedExperiences.length}</p>
              <p className="stat-card__note">
                {openSlotsLeft} open {openSlotsLeft === 1 ? 'slot' : 'slots'} &middot;{' '}
                {draftExperiences.length} draft
              </p>
            </article>
          </div>

          <div className="console-columns">
            <article className="console-card">
              <h2 className="console-card__title">
                {todaysBookings.length > 0 ? "Today's arrivals" : 'Upcoming arrivals'}
              </h2>
              {arrivalsList.length === 0 ? (
                <p className="console-card__text">
                  No upcoming guest bookings yet. Publish an experience with open time slots so
                  visitors can book your farm.
                </p>
              ) : (
                <ul className="arrival-list">
                  {arrivalsList.map((booking) => (
                    <li key={booking.id}>
                      <span className="arrival-list__time">
                        {todaysBookings.length > 0
                          ? booking.slotTimeLabel || 'Scheduled'
                          : booking.slotDateLabel}
                      </span>
                      <span className="arrival-list__name">{booking.guestName}</span>
                      <span className="arrival-list__guests">
                        {booking.guests} {booking.guests === 1 ? 'guest' : 'guests'}
                      </span>
                      <span
                        className={`booking-status booking-status--${
                          booking.status === 'completed' || booking.status === 'checked_in'
                            ? 'checked-in'
                            : booking.status === 'pending'
                              ? 'pending'
                              : 'not-checked-in'
                        }`}
                      >
                        {BOOKING_STATUS_LABEL[booking.status] || booking.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <Link className="link-button" to="/owner/bookings">
                See all bookings <Icon name="arrow" className="link-button__icon" />
              </Link>
            </article>

            <article className="console-card">
              <h2 className="console-card__title">Needs a look</h2>
              <ul className="attention-list">
                <li>
                  <strong>Farm listing status:</strong>{' '}
                  {FARM_STATUS_LABEL[farm.status] || farm.status}
                  {farm.rejectionNote ? ` (${farm.rejectionNote})` : ''}
                </li>
                <li>
                  <strong>
                    {pendingCount} {pendingCount === 1 ? 'booking' : 'bookings'}
                  </strong>{' '}
                  awaiting your confirmation
                </li>
                <li>
                  <strong>
                    {draftExperiences.length}{' '}
                    {draftExperiences.length === 1 ? 'experience' : 'experiences'}
                  </strong>{' '}
                  currently saved as draft
                </li>
                {lowSlots.length > 0 ? (
                  <li>
                    <strong>
                      {lowSlots[0].dateLabel} {lowSlots[0].timeLabel}
                    </strong>{' '}
                    has only {lowSlots[0].slotsLeft}{' '}
                    {lowSlots[0].slotsLeft === 1 ? 'slot' : 'slots'} left
                  </li>
                ) : (
                  <li>
                    <strong>{openSlotsLeft}</strong> open guest{' '}
                    {openSlotsLeft === 1 ? 'slot' : 'slots'} across scheduled sessions
                  </li>
                )}
              </ul>
            </article>
          </div>

          <article className="console-card">
            <div className="recent-arrivals-card__heading">
              <div>
                <p className="gate-panel__eyebrow">6-month trend</p>
                <h2 className="console-card__title">Monthly bookings &amp; revenue</h2>
              </div>
              <Link className="link-button" to="/owner/revenue">
                Open revenue dashboard <Icon name="arrow" className="link-button__icon" />
              </Link>
            </div>
            <MonthlyBarChart
              series={monthlyRevenueSeries}
              ariaLabel="Monthly bookings and revenue"
              emptyText="Monthly revenue trends will appear once guest bookings are confirmed."
            />
          </article>
        </>
      )}
    </OwnerLayout>
  );
}
