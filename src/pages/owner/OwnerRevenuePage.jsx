import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPeso } from '../../lib/catalog.js';
import { fetchOwnerWorkspace } from '../../lib/owner.js';

const RANGE_OPTIONS = [
  { value: 'all', label: 'All time' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'year', label: 'This year' },
];

const PAYMENT_STATUS_TONE = {
  paid: 'valid',
  pending: 'pending',
  failed: 'cancelled',
  refunded: 'cancelled',
};

function isWithinRange(isoValue, range) {
  if (range === 'all' || !isoValue) return true;
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return true;
  const now = new Date();
  if (range === 'year') return date.getFullYear() === now.getFullYear();
  const days = range === '30d' ? 30 : 90;
  return now.getTime() - date.getTime() <= days * 24 * 60 * 60 * 1000;
}

function formatShortDate(isoValue) {
  if (!isoValue) return '—';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-PH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function OwnerRevenuePage() {
  const { account } = useAuth();
  const [farm, setFarm] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [range, setRange] = useState('all');

  const loadWorkspace = useCallback(async () => {
    if (!account?.id) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await fetchOwnerWorkspace(account.id);
    if (error) {
      setLoadError(error.message || 'We could not load revenue data right now.');
      setLoading(false);
      return;
    }

    setFarm(data.farm);
    setBookings(data.bookings || []);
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
        setLoadError(error.message || 'We could not load revenue data right now.');
        setLoading(false);
        return;
      }

      setFarm(data.farm);
      setBookings(data.bookings || []);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [account?.id]);

  const filteredBookings = useMemo(
    () => bookings.filter((booking) => isWithinRange(booking.createdAt, range)),
    [bookings, range]
  );

  const revenueBookings = useMemo(
    () =>
      filteredBookings.filter(
        (booking) => booking.status === 'confirmed' || booking.status === 'completed'
      ),
    [filteredBookings]
  );

  const grossIncome = revenueBookings.reduce((sum, booking) => sum + booking.total, 0);
  const paidBookings = filteredBookings.filter((booking) => booking.payment?.status === 'paid');
  const paidTotal = paidBookings.reduce(
    (sum, booking) => sum + (booking.payment?.amount ?? booking.total),
    0
  );
  const pendingPayments = filteredBookings.filter(
    (booking) =>
      booking.status !== 'cancelled' &&
      booking.status !== 'declined' &&
      booking.payment?.status === 'pending'
  );
  const pendingTotal = pendingPayments.reduce(
    (sum, booking) => sum + (booking.payment?.amount ?? booking.total),
    0
  );
  const guestsHosted = revenueBookings.reduce((sum, booking) => sum + booking.guests, 0);
  const completedCount = filteredBookings.filter((booking) => booking.status === 'completed').length;

  const paymentMethodBreakdown = useMemo(() => {
    const groups = [
      { key: 'gcash', label: 'GCash', amount: 0, count: 0 },
      { key: 'maya', label: 'Maya', amount: 0, count: 0 },
      { key: 'cash', label: 'Pay at the farm', amount: 0, count: 0 },
    ];
    revenueBookings.forEach((booking) => {
      const target = groups.find((group) => group.key === booking.paymentMethod);
      if (target) {
        target.amount += booking.total;
        target.count += 1;
      }
    });
    const maxAmount = Math.max(...groups.map((group) => group.amount), 1);
    return groups.map((group) => ({
      ...group,
      height: group.amount > 0 ? Math.max(12, Math.round((group.amount / maxAmount) * 100)) : 4,
    }));
  }, [revenueBookings]);

  const bestSelling = useMemo(() => {
    const byExperience = new Map();
    revenueBookings.forEach((booking) => {
      const key = booking.experienceName;
      byExperience.set(key, (byExperience.get(key) || 0) + booking.total);
    });
    return Array.from(byExperience.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);
  }, [revenueBookings]);

  const monthlyIncome = useMemo(() => {
    const byMonth = new Map();
    revenueBookings.forEach((booking) => {
      const sourceDate = booking.slotDate || booking.createdAt;
      const date = new Date(sourceDate);
      if (Number.isNaN(date.getTime())) return;
      const sortKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const label = date.toLocaleDateString('en-PH', { month: 'short', year: '2-digit' });
      const current = byMonth.get(sortKey) || { sortKey, month: label, amount: 0 };
      current.amount += booking.total;
      byMonth.set(sortKey, current);
    });
    const entries = Array.from(byMonth.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    const maxAmount = Math.max(...entries.map((entry) => entry.amount), 1);
    return entries.map((entry) => ({
      ...entry,
      height: Math.max(12, Math.round((entry.amount / maxAmount) * 100)),
    }));
  }, [revenueBookings]);

  function handleExportCsv() {
    if (filteredBookings.length === 0) return;
    const header = [
      'Booking Ref',
      'Date',
      'Guest',
      'Experience',
      'Guests',
      'Payment Method',
      'Payment Status',
      'Booking Status',
      'Total (PHP)',
    ];
    const lines = filteredBookings.map((booking) => [
      booking.ref,
      booking.slotDate || booking.createdAt?.slice(0, 10) || '',
      `"${booking.guestName.replace(/"/g, '""')}"`,
      `"${booking.experienceName.replace(/"/g, '""')}"`,
      booking.guests,
      booking.paymentMethodLabel,
      booking.payment?.status || 'pending',
      booking.status,
      booking.total.toFixed(2),
    ]);
    const csv = [header.join(','), ...lines.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(farm?.name || 'agrivisit').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-revenue.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <OwnerLayout title="Revenue dashboard">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">Revenue dashboard</h1>
        </div>
        <div className="console-heading__actions console-heading__actions--nowrap">
          <div className="input input--select console-range">
            <select
              className="input__control"
              id="revenue-range"
              value={range}
              onChange={(event) => setRange(event.target.value)}
            >
              {RANGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <Icon name="chevron" className="input__icon" />
          </div>
          <button
            className="button button--ghost"
            type="button"
            disabled={filteredBookings.length === 0}
            onClick={handleExportCsv}
          >
            Export CSV
          </button>
        </div>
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
          Loading revenue metrics and payment transactions…
        </p>
      )}

      {!loading && !loadError && !farm && (
        <article className="console-card">
          <h2 className="console-card__title">Set up your farm profile first</h2>
          <p className="console-card__text">
            Once your farm listing receives bookings and payments, your revenue breakdown will
            appear here.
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
          <div className="stat-grid">
            <article className="stat-card">
              <p className="stat-card__label">Gross income</p>
              <p className="stat-card__value">{formatPeso(grossIncome)}</p>
              <p className="stat-card__note">
                {revenueBookings.length} confirmed &amp; completed{' '}
                {revenueBookings.length === 1 ? 'booking' : 'bookings'}
              </p>
            </article>
            <article className="stat-card">
              <p className="stat-card__label">Paid receipts</p>
              <p className="stat-card__value">{formatPeso(paidTotal)}</p>
              <p className="stat-card__note">
                {paidBookings.length} settled {paidBookings.length === 1 ? 'payment' : 'payments'}
              </p>
            </article>
            <article className="stat-card">
              <p className="stat-card__label">Pending collection</p>
              <p className="stat-card__value">{formatPeso(pendingTotal)}</p>
              <p className="stat-card__note">
                {pendingPayments.length} awaiting payment or farm check-in
              </p>
            </article>
            <article className="stat-card">
              <p className="stat-card__label">Guests hosted</p>
              <p className="stat-card__value">{guestsHosted}</p>
              <p className="stat-card__note">{completedCount} bookings completed</p>
            </article>
          </div>

          <div className="console-columns console-columns--wide">
            <article className="console-card">
              <h2 className="console-card__title">Revenue by payment method</h2>
              {revenueBookings.length === 0 ? (
                <p className="console-card__text">No confirmed or completed payments in this range yet.</p>
              ) : (
                <div className="chart" role="img" aria-label="Revenue by payment method">
                  {paymentMethodBreakdown.map((item) => (
                    <div key={item.key} className="chart-bar">
                      <span style={{ '--bar-height': `${item.height}%` }}></span>
                      <p>
                        {item.label}
                        <br />
                        <small>{formatPeso(item.amount)}</small>
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </article>

            <article className="console-card">
              <h2 className="console-card__title">Best-selling experiences</h2>
              {bestSelling.length === 0 ? (
                <p className="console-card__text">
                  Experience revenue rankings will appear once bookings are confirmed.
                </p>
              ) : (
                <ul className="rank-list">
                  {bestSelling.map((item, index) => (
                    <li key={item.name}>
                      <span className="rank-list__index">{index + 1}</span>
                      <span className="rank-list__name">{item.name}</span>
                      <span className="rank-list__value">{formatPeso(item.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </div>

          <article className="console-card">
            <h2 className="console-card__title">Bookings and income by month</h2>
            {monthlyIncome.length === 0 ? (
              <p className="console-card__text">No monthly income records for this period yet.</p>
            ) : (
              <div className="chart chart--monthly" role="img" aria-label="Monthly income">
                {monthlyIncome.map((entry) => (
                  <div key={entry.sortKey} className="chart-bar">
                    <span style={{ '--bar-height': `${entry.height}%` }}></span>
                    <p>
                      {entry.month}
                      <br />
                      <small>{formatPeso(entry.amount)}</small>
                    </p>
                  </div>
                ))}
              </div>
            )}
          </article>

          <section className="console-card recent-arrivals-card">
            <div className="recent-arrivals-card__heading">
              <div>
                <p className="gate-panel__eyebrow">{farm.name}</p>
                <h2 className="console-card__title">Payment transactions</h2>
              </div>
              <span className="booking-status booking-status--valid">
                {filteredBookings.length}{' '}
                {filteredBookings.length === 1 ? 'record' : 'records'}
              </span>
            </div>

            {filteredBookings.length === 0 ? (
              <p className="console-card__text">
                No payment transactions have been recorded for this range yet.
              </p>
            ) : (
              <div className="recent-arrivals-table-wrap">
                <table className="recent-arrivals-table">
                  <thead>
                    <tr>
                      <th>Booking ref</th>
                      <th>Date</th>
                      <th>Guest</th>
                      <th>Experience</th>
                      <th>Method</th>
                      <th>Payment</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBookings.map((booking) => {
                      const paymentStatus = booking.payment?.status || 'pending';
                      return (
                        <tr key={booking.id}>
                          <td>{booking.ref}</td>
                          <td>{formatShortDate(booking.payment?.paidAt || booking.createdAt)}</td>
                          <td>{booking.guestName}</td>
                          <td>{booking.experienceName}</td>
                          <td>
                            {booking.paymentMethodLabel}
                            {booking.payment?.providerRef ? ` · ${booking.payment.providerRef}` : ''}
                          </td>
                          <td>
                            <span
                              className={`booking-status booking-status--${
                                PAYMENT_STATUS_TONE[paymentStatus] || 'pending'
                              }`}
                            >
                              {paymentStatus}
                            </span>
                          </td>
                          <td>{formatPeso(booking.payment?.amount ?? booking.total)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </OwnerLayout>
  );
}
