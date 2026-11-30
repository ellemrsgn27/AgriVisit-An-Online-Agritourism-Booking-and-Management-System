import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPeso } from '../../lib/catalog.js';
import {
  completeBooking,
  confirmOwnerBooking,
  declineOwnerBooking,
  fetchOwnerWorkspace,
} from '../../lib/owner.js';

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Awaiting confirmation' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'completed', label: 'Checked in' },
  { key: 'closed', label: 'Cancelled / Declined' },
];

const STATUS_LABEL = {
  pending: 'Awaiting reply',
  confirmed: 'Confirmed',
  completed: 'Checked in',
  cancelled: 'Cancelled',
  declined: 'Declined',
};

const PAYMENT_STATUS_LABEL = {
  paid: 'Paid',
  pending: 'Pending',
  failed: 'Failed',
  refunded: 'Refunded',
};

function matchesTab(booking, tabKey) {
  if (tabKey === 'all') return true;
  if (tabKey === 'closed') {
    return booking.status === 'cancelled' || booking.status === 'declined';
  }
  return booking.status === tabKey;
}

export default function OwnerBookingsPage() {
  const { account } = useAuth();
  const [farm, setFarm] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [busyAction, setBusyAction] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const loadWorkspace = useCallback(async () => {
    if (!account?.id) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await fetchOwnerWorkspace(account.id);
    if (error) {
      setLoadError(error.message || 'We could not load your farm bookings right now.');
      setLoading(false);
      return;
    }

    setFarm(data.farm);
    setRows(data.bookings || []);
    setSelectedId((current) => {
      if (current && data.bookings.some((item) => item.id === current)) return current;
      return data.bookings[0]?.id || null;
    });
    setLoading(false);
  }, [account?.id]);

  useEffect(() => {
    let active = true;

    async function run() {
      if (!account?.id) return;
      setLoading(true);
      setLoadError('');
      const { data, error } = await fetchOwnerWorkspace(account.id);
      if (!active) return;
      if (error) {
        setLoadError(error.message || 'We could not load your farm bookings right now.');
        setLoading(false);
        return;
      }

      setFarm(data.farm);
      setRows(data.bookings || []);
      setSelectedId((current) => {
        if (current && data.bookings.some((item) => item.id === current)) return current;
        return data.bookings[0]?.id || null;
      });
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [account?.id]);

  const shown = rows.filter((booking) => matchesTab(booking, filter));
  const selected = shown.find((booking) => booking.id === selectedId) || shown[0] || null;

  const pendingCount = rows.filter((booking) => booking.status === 'pending').length;
  const confirmedCount = rows.filter((booking) => booking.status === 'confirmed').length;
  const completedCount = rows.filter((booking) => booking.status === 'completed').length;
  const activeGuestCount = rows
    .filter((booking) => booking.status !== 'cancelled' && booking.status !== 'declined')
    .reduce((sum, booking) => sum + booking.guests, 0);

  async function handleConfirm(booking) {
    if (busyAction) return;
    setBusyAction('confirm');
    setNotice('');
    setActionError('');

    const { data, error } = await confirmOwnerBooking(booking.id);
    if (error) {
      setActionError(error.message || 'Could not confirm this booking. Please try again.');
      setBusyAction('');
      return;
    }

    await loadWorkspace();
    setNotice(
      data?.ticket?.code
        ? `Booking ${booking.ref} confirmed and QR pass ${data.ticket.code} issued.`
        : `Booking ${booking.ref} confirmed.`
    );
    setBusyAction('');
  }

  async function handleDecline(booking) {
    if (busyAction) return;
    setBusyAction('decline');
    setNotice('');
    setActionError('');

    const { error } = await declineOwnerBooking(booking.id);
    if (error) {
      setActionError(error.message || 'Could not decline this booking. Please try again.');
      setBusyAction('');
      return;
    }

    await loadWorkspace();
    setNotice(`Booking ${booking.ref} declined and session slots released.`);
    setBusyAction('');
  }

  async function handleComplete(booking) {
    if (busyAction) return;
    setBusyAction('complete');
    setNotice('');
    setActionError('');

    const { error } = await completeBooking(booking.id);
    if (error) {
      setActionError(error.message || 'Could not mark this booking completed.');
      setBusyAction('');
      return;
    }

    await loadWorkspace();
    setNotice(`Booking ${booking.ref} marked as checked in and completed.`);
    setBusyAction('');
  }

  return (
    <OwnerLayout title="Bookings">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">Bookings</h1>
        </div>
        <span className="owner-bookings-summary">
          {rows.length} {rows.length === 1 ? 'booking' : 'bookings'}
        </span>
      </div>

      {loadError && (
        <div className="auth-alert auth-alert--error" role="alert">
          <span>{loadError}</span>
          <div className="auth-alert__actions">
            <button className="auth-alert__action" type="button" onClick={loadWorkspace}>
              Try again
            </button>
          </div>
        </div>
      )}

      {loading && (
        <p className="catalog-state" role="status">
          Loading farm bookings…
        </p>
      )}

      {!loading && !loadError && !farm && (
        <article className="console-card">
          <h2 className="console-card__title">Set up your farm profile first</h2>
          <p className="console-card__text">
            Once your farm listing is created and approved, guest booking requests will appear here.
          </p>
          <div>
            <Link className="button button--primary" to="/owner/farm-profile">
              Create farm profile
            </Link>
          </div>
        </article>
      )}

      {!loading && !loadError && farm && (
        <>
          <section className="owner-kpi-grid" aria-label="Booking summary">
            <article>
              <span>Awaiting reply</span>
              <strong>{pendingCount}</strong>
            </article>
            <article>
              <span>Confirmed</span>
              <strong>{confirmedCount}</strong>
            </article>
            <article>
              <span>Checked in</span>
              <strong>{completedCount}</strong>
            </article>
            <article>
              <span>Active guests</span>
              <strong>{activeGuestCount}</strong>
            </article>
          </section>

          <div className="booking-tabs" role="tablist" aria-label="Owner booking filters">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filter === tab.key}
                className={`booking-tabs__tab${filter === tab.key ? ' is-active' : ''}`}
                onClick={() => setFilter(tab.key)}
              >
                {tab.label}
                <span className="booking-tabs__count">
                  {rows.filter((booking) => matchesTab(booking, tab.key)).length}
                </span>
              </button>
            ))}
          </div>

          <div className="owner-bookings-workspace">
            <section className="owner-queue" aria-label="Booking queue">
              <h2 className="console-card__title">Booking queue</h2>
              {shown.length === 0 && (
                <p className="owner-queue__empty">No bookings in this view.</p>
              )}
              {shown.map((booking) => (
                <button
                  key={booking.id}
                  type="button"
                  className={`owner-queue-row${selected?.id === booking.id ? ' is-selected' : ''}`}
                  onClick={() => {
                    setSelectedId(booking.id);
                    setNotice('');
                    setActionError('');
                  }}
                >
                  <span className="owner-queue-row__identity">
                    <strong>{booking.guestName}</strong>
                    <small>{booking.ref}</small>
                  </span>
                  <span className="owner-queue-row__visit">
                    {booking.slotDateLabel}
                    {booking.slotTimeLabel ? ` · ${booking.slotTimeLabel}` : ''}
                    <small>
                      {booking.guests} {booking.guests === 1 ? 'guest' : 'guests'} ·{' '}
                      {booking.experienceName}
                    </small>
                  </span>
                  <span
                    className={`booking-status booking-status--${
                      booking.status === 'declined' ? 'cancelled' : booking.status
                    }`}
                  >
                    {STATUS_LABEL[booking.status] || booking.status}
                  </span>
                  <strong className="owner-queue-row__total">{formatPeso(booking.total)}</strong>
                </button>
              ))}
            </section>

            {selected && (
              <aside className="owner-booking-inspector">
                <p className="owner-booking-inspector__eyebrow">Selected booking detail</p>
                <h2>{selected.guestName}</h2>
                <p className="owner-booking-inspector__ref">{selected.ref}</p>
                <span
                  className={`booking-status booking-status--${
                    selected.status === 'declined' ? 'cancelled' : selected.status
                  }`}
                >
                  {STATUS_LABEL[selected.status] || selected.status}
                </span>
                <dl className="owner-detail-list">
                  <div>
                    <dt>Contact</dt>
                    <dd>
                      {selected.guestEmail}
                      <br />
                      {selected.guestPhone}
                    </dd>
                  </div>
                  <div>
                    <dt>Visit</dt>
                    <dd>
                      {selected.slotDateLabel}
                      {selected.slotTimeRange ? ` · ${selected.slotTimeRange}` : ''}
                      <br />
                      {selected.experienceName}
                    </dd>
                  </div>
                  <div>
                    <dt>Group &amp; payment</dt>
                    <dd>
                      {selected.guests} {selected.guests === 1 ? 'guest' : 'guests'} ·{' '}
                      {selected.totalLabel}
                      <br />
                      {selected.paymentMethodLabel} (
                      {PAYMENT_STATUS_LABEL[selected.payment?.status] || 'Pending'})
                    </dd>
                  </div>
                  <div>
                    <dt>QR gate pass</dt>
                    <dd>
                      {selected.ticket?.code
                        ? `${selected.ticket.code}${selected.ticket.usedAt ? ' · Used' : ' · Active'}`
                        : 'Not issued yet'}
                    </dd>
                  </div>
                  {selected.cancellationReason && (
                    <div>
                      <dt>Note</dt>
                      <dd>{selected.cancellationReason}</dd>
                    </div>
                  )}
                </dl>

                {selected.status === 'pending' && (
                  <div className="owner-inspector-actions">
                    <button
                      className="button button--primary"
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleConfirm(selected)}
                    >
                      {busyAction === 'confirm' ? 'Confirming…' : 'Confirm'}
                    </button>
                    <button
                      className="button button--ghost"
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleDecline(selected)}
                    >
                      {busyAction === 'decline' ? 'Declining…' : 'Decline'}
                    </button>
                    <a
                      className="button button--ghost"
                      href={`mailto:${selected.guestEmail}?subject=${encodeURIComponent(
                        `Booking ${selected.ref}`
                      )}`}
                    >
                      Message
                    </a>
                  </div>
                )}

                {selected.status === 'confirmed' && (
                  <div className="owner-inspector-actions">
                    <button
                      className="button button--primary"
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleComplete(selected)}
                    >
                      {busyAction === 'complete' ? 'Completing…' : 'Complete & check in'}
                    </button>
                    <a
                      className="button button--ghost"
                      href={`mailto:${selected.guestEmail}?subject=${encodeURIComponent(
                        `Booking ${selected.ref}`
                      )}`}
                    >
                      Message guest
                    </a>
                  </div>
                )}

                {selected.status !== 'pending' && selected.status !== 'confirmed' && (
                  <a
                    className="button button--ghost"
                    href={`mailto:${selected.guestEmail}?subject=${encodeURIComponent(
                      `Booking ${selected.ref}`
                    )}`}
                  >
                    Message guest
                  </a>
                )}

                {actionError && (
                  <div className="auth-alert auth-alert--error" role="alert">
                    <span>{actionError}</span>
                  </div>
                )}

                {notice && (
                  <p className="owner-action-notice" role="status">
                    {notice}
                  </p>
                )}
              </aside>
            )}
          </div>
        </>
      )}
    </OwnerLayout>
  );
}
