import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '../../components/AdminLayout.jsx';
import Icon from '../../components/Icon.jsx';
import { formatPeso } from '../../lib/catalog.js';
import { fetchAdminWorkspace } from '../../lib/admin.js';

const PERIOD_OPTIONS = [
  { value: 'all', label: 'All time' },
  { value: 'year', label: 'This year' },
  { value: 'half', label: 'Last 6 months' },
  { value: 'quarter', label: 'Last 90 days' },
];

function isInPeriod(isoValue, period) {
  if (period === 'all' || !isoValue) return true;
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return true;
  const now = new Date();
  if (period === 'year') return date.getFullYear() === now.getFullYear();
  const days = period === 'half' ? 180 : 90;
  return now.getTime() - date.getTime() <= days * 24 * 60 * 60 * 1000;
}

function downloadCsv(filename, header, rows) {
  const csv = [header.join(','), ...rows.map((row) => row.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function AdminReportsPage() {
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [period, setPeriod] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: fetchError } = await fetchAdminWorkspace();
    if (fetchError) {
      setError(fetchError.message || 'We could not load system reports right now.');
      setLoading(false);
      return;
    }
    setWorkspace(data);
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
        setError(fetchError.message || 'We could not load system reports right now.');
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
  }, []);

  const categories = workspace?.categories || [];
  const experiences = workspace?.experiences || [];
  const farms = workspace?.farms || [];
  const accounts = workspace?.accounts || [];
  const tickets = workspace?.tickets || [];
  const bookings = workspace?.bookings || [];

  const experienceCategoryMap = useMemo(
    () => new Map(experiences.map((exp) => [exp.id, exp.categoryId])),
    [experiences]
  );

  const filteredBookings = useMemo(() => {
    return bookings.filter((booking) => {
      if (!isInPeriod(booking.createdAt, period)) return false;
      if (categoryFilter !== 'all') {
        const expCategoryId = experienceCategoryMap.get(booking.experienceId);
        if (expCategoryId !== categoryFilter) return false;
      }
      return true;
    });
  }, [bookings, period, categoryFilter, experienceCategoryMap]);

  const activeBookings = useMemo(
    () =>
      filteredBookings.filter(
        (booking) => booking.status !== 'cancelled' && booking.status !== 'declined'
      ),
    [filteredBookings]
  );

  const grossValue = activeBookings.reduce((sum, booking) => sum + booking.total, 0);
  const paidValue = filteredBookings
    .filter((booking) => booking.payment?.status === 'paid')
    .reduce((sum, booking) => sum + (booking.payment?.amount ?? booking.total), 0);
  const averageValue = activeBookings.length > 0 ? grossValue / activeBookings.length : 0;
  const cancelledOrDeclined = filteredBookings.filter(
    (booking) => booking.status === 'cancelled' || booking.status === 'declined'
  );
  const cancelShare =
    filteredBookings.length > 0
      ? Math.round((cancelledOrDeclined.length / filteredBookings.length) * 100)
      : 0;

  const monthlyBars = useMemo(() => {
    const byMonth = new Map();
    activeBookings.forEach((booking) => {
      const source = booking.slotDate || booking.createdAt;
      const date = new Date(source);
      if (Number.isNaN(date.getTime())) return;
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const label = date.toLocaleDateString('en-PH', { month: 'short', year: '2-digit' });
      const entry = byMonth.get(key) || { key, label, amount: 0, count: 0 };
      entry.amount += booking.total;
      entry.count += 1;
      byMonth.set(key, entry);
    });
    const list = Array.from(byMonth.values()).sort((a, b) => a.key.localeCompare(b.key));
    const maxAmount = Math.max(...list.map((item) => item.amount), 1);
    return list.map((item) => ({
      ...item,
      formatted: formatPeso(item.amount),
      value: Math.max(14, Math.round((item.amount / maxAmount) * 100)),
    }));
  }, [activeBookings]);

  const topFarms = useMemo(() => {
    const byFarm = new Map();
    activeBookings.forEach((booking) => {
      const current = byFarm.get(booking.farmId) || {
        farmId: booking.farmId,
        farmName: booking.farmName,
        bookings: 0,
        guests: 0,
        total: 0,
      };
      current.bookings += 1;
      current.guests += booking.guests;
      current.total += booking.total;
      byFarm.set(booking.farmId, current);
    });
    return Array.from(byFarm.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 6);
  }, [activeBookings]);

  const topExperiences = useMemo(() => {
    const byExp = new Map();
    activeBookings.forEach((booking) => {
      const current = byExp.get(booking.experienceId) || {
        id: booking.experienceId,
        name: booking.experienceName,
        farmName: booking.farmName,
        bookings: 0,
        total: 0,
      };
      current.bookings += 1;
      current.total += booking.total;
      byExp.set(booking.experienceId, current);
    });
    return Array.from(byExp.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [activeBookings]);

  const statusDistribution = useMemo(() => {
    const statuses = ['confirmed', 'completed', 'pending', 'cancelled', 'declined'];
    const total = filteredBookings.length || 1;
    return statuses.map((status) => {
      const count = filteredBookings.filter((booking) => booking.status === status).length;
      return {
        status,
        count,
        share: `${Math.round((count / total) * 100)}%`,
      };
    });
  }, [filteredBookings]);

  const paymentBreakdown = useMemo(() => {
    const methods = [
      { key: 'gcash', label: 'GCash' },
      { key: 'maya', label: 'Maya' },
      { key: 'cash', label: 'Pay at the farm' },
    ];
    return methods.map((method) => {
      const matched = activeBookings.filter((booking) => booking.paymentMethod === method.key);
      const amount = matched.reduce((sum, booking) => sum + booking.total, 0);
      return {
        ...method,
        count: matched.length,
        amountLabel: formatPeso(amount),
      };
    });
  }, [activeBookings]);

  const cancellationReasons = useMemo(() => {
    const counts = new Map();
    cancelledOrDeclined.forEach((booking) => {
      const reason = booking.cancellationReason?.trim() || 'No reason provided';
      counts.set(reason, (counts.get(reason) || 0) + 1);
    });
    const total = cancelledOrDeclined.length || 1;
    return Array.from(counts.entries())
      .map(([reason, count]) => ({
        reason,
        count,
        share: `${Math.round((count / total) * 100)}%`,
      }))
      .sort((a, b) => b.count - a.count);
  }, [cancelledOrDeclined]);

  function handleExportBookings() {
    if (filteredBookings.length === 0) return;
    downloadCsv(
      'agrivisit-bookings-report.csv',
      [
        'Booking Ref',
        'Date',
        'Farm',
        'Experience',
        'Guest',
        'Guests',
        'Payment Method',
        'Payment Status',
        'Booking Status',
        'Total (PHP)',
      ],
      filteredBookings.map((booking) => [
        booking.ref,
        booking.slotDate || booking.createdAt?.slice(0, 10) || '',
        `"${booking.farmName.replace(/"/g, '""')}"`,
        `"${booking.experienceName.replace(/"/g, '""')}"`,
        `"${booking.guestName.replace(/"/g, '""')}"`,
        booking.guests,
        booking.paymentMethodLabel,
        booking.payment?.status || 'pending',
        booking.status,
        booking.total.toFixed(2),
      ])
    );
  }

  function handleExportMonthlySummary() {
    if (monthlyBars.length === 0) return;
    downloadCsv(
      'agrivisit-monthly-summary.csv',
      ['Month', 'Active Bookings', 'Gross Booking Value (PHP)'],
      monthlyBars.map((bar) => [bar.label, bar.count, bar.amount.toFixed(2)])
    );
  }

  return (
    <AdminLayout title="System reports" crumb="Administration / System reports">
      <section className="admin-intro">
        <div className="admin-intro__copy">
          <p className="admin-eyebrow">Administration / System reports</p>
        </div>
        <div className="admin-actions">
          <button
            className="admin-button admin-button--primary"
            type="button"
            disabled={loading || filteredBookings.length === 0}
            onClick={handleExportBookings}
          >
            <Icon name="download" />
            Export report
          </button>
        </div>
      </section>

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

      <section className="admin-filters">
        <div className="admin-field">
          <label htmlFor="rp-period">Period</label>
          <select
            id="rp-period"
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          >
            {PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="admin-field">
          <label htmlFor="rp-category">Category</label>
          <select
            id="rp-category"
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
          >
            <option value="all">All categories</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </div>
        <button
          className="admin-button"
          type="button"
          onClick={() => {
            setPeriod('all');
            setCategoryFilter('all');
          }}
        >
          Reset
        </button>
      </section>

      {loading ? (
        <p className="catalog-state" role="status">
          Computing live platform analytics…
        </p>
      ) : (
        <>
          <section className="admin-metrics">
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Total bookings</span>
                <Icon name="calendar" />
              </p>
              <p className="admin-metric__value">{filteredBookings.length}</p>
              <p className="admin-metric__note">
                {activeBookings.length} active &middot; {tickets.length} QR passes issued
              </p>
            </article>
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Booking value</span>
                <Icon name="chart" />
              </p>
              <p className="admin-metric__value">{formatPeso(grossValue)}</p>
              <p className="admin-metric__note">{formatPeso(paidValue)} paid receipts</p>
            </article>
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Average booking value</span>
                <Icon name="ticket" />
              </p>
              <p className="admin-metric__value">{formatPeso(averageValue)}</p>
              <p className="admin-metric__note">Per non-cancelled booking</p>
            </article>
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Cancelled / declined</span>
                <Icon name="info" />
              </p>
              <p className="admin-metric__value">{cancelledOrDeclined.length}</p>
              <p className="admin-metric__note">{cancelShare}% of filtered bookings</p>
            </article>
          </section>

          <section className="admin-grid">
            <div className="admin-panel">
              <h2 className="admin-panel__title">Booking value by month</h2>
              {monthlyBars.length === 0 ? (
                <p className="admin-note">No booking volume for the selected filters.</p>
              ) : (
                <div className="admin-bars">
                  {monthlyBars.map((bar) => (
                    <div key={bar.key} className="admin-bars__col">
                      <span className="admin-bars__value">{bar.formatted}</span>
                      <span className="admin-bars__track">
                        <span className="admin-bars__bar" style={{ height: `${bar.value}%` }} />
                      </span>
                      <span className="admin-bars__label">{bar.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-panel">
              <h2 className="admin-panel__title">Top performing farms</h2>
              {topFarms.length === 0 ? (
                <p className="admin-note">No active farm bookings in this period.</p>
              ) : (
                <div className="admin-list">
                  {topFarms.map((farm) => (
                    <div key={farm.farmId} className="admin-list__row">
                      <div style={{ flex: 1 }}>
                        <strong>{farm.farmName}</strong>
                        <small>
                          {farm.bookings} {farm.bookings === 1 ? 'booking' : 'bookings'} &middot;{' '}
                          {farm.guests} guests
                        </small>
                      </div>
                      <span className="admin-note">{formatPeso(farm.total)}</span>
                    </div>
                  ))}
                </div>
              )}
              <Link className="admin-button" to="/admin/approvals">
                View all farms ({farms.length})
              </Link>
            </div>
          </section>

          <section className="admin-grid">
            <div className="admin-panel">
              <h2 className="admin-panel__title">Booking status distribution</h2>
              <div className="admin-table">
                <div
                  className="admin-table__head"
                  style={{ gridTemplateColumns: '1.4fr 0.6fr 0.6fr' }}
                >
                  <span>Status</span>
                  <span>Count</span>
                  <span>Share</span>
                </div>
                {statusDistribution.map((row) => (
                  <div
                    key={row.status}
                    className="admin-table__row"
                    style={{ gridTemplateColumns: '1.4fr 0.6fr 0.6fr' }}
                  >
                    <strong style={{ textTransform: 'capitalize' }}>{row.status}</strong>
                    <span>{row.count}</span>
                    <span>{row.share}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="admin-panel">
              <h2 className="admin-panel__title">Payment method breakdown</h2>
              <div className="admin-table">
                <div
                  className="admin-table__head"
                  style={{ gridTemplateColumns: '1.3fr 0.6fr 0.8fr' }}
                >
                  <span>Method</span>
                  <span>Bookings</span>
                  <span>Volume</span>
                </div>
                {paymentBreakdown.map((row) => (
                  <div
                    key={row.key}
                    className="admin-table__row"
                    style={{ gridTemplateColumns: '1.3fr 0.6fr 0.8fr' }}
                  >
                    <strong>{row.label}</strong>
                    <span>{row.count}</span>
                    <span>{row.amountLabel}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="admin-grid">
            <div className="admin-panel">
              <h2 className="admin-panel__title">Top experiences &amp; cancellations</h2>
              {topExperiences.length > 0 && (
                <div className="admin-list">
                  {topExperiences.map((exp) => (
                    <div key={exp.id} className="admin-list__row">
                      <div style={{ flex: 1 }}>
                        <strong>{exp.name}</strong>
                        <small>
                          {exp.farmName} &middot; {exp.bookings}{' '}
                          {exp.bookings === 1 ? 'booking' : 'bookings'}
                        </small>
                      </div>
                      <span className="admin-note">{formatPeso(exp.total)}</span>
                    </div>
                  ))}
                </div>
              )}

              {cancellationReasons.length > 0 && (
                <div className="admin-table">
                  <div
                    className="admin-table__head"
                    style={{ gridTemplateColumns: '1.6fr 0.5fr 0.5fr' }}
                  >
                    <span>Cancellation / decline reason</span>
                    <span>Count</span>
                    <span>Share</span>
                  </div>
                  {cancellationReasons.map((row) => (
                    <div
                      key={row.reason}
                      className="admin-table__row"
                      style={{ gridTemplateColumns: '1.6fr 0.5fr 0.5fr' }}
                    >
                      <span>{row.reason}</span>
                      <strong>{row.count}</strong>
                      <span>{row.share}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="admin-panel">
              <h2 className="admin-panel__title">Report scope</h2>
              <span className="admin-pill admin-pill--valid">Live database figures</span>
              <p className="admin-note">
                Aggregated across {accounts.length} accounts, {farms.length} farms, and{' '}
                {experiences.length} experiences in Supabase.
              </p>

              <button
                className="admin-button admin-button--primary"
                type="button"
                disabled={monthlyBars.length === 0}
                onClick={handleExportMonthlySummary}
              >
                <Icon name="download" />
                Download monthly summary
              </button>
            </div>
          </section>
        </>
      )}
    </AdminLayout>
  );
}
