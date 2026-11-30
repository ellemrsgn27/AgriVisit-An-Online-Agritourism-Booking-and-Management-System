import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AdminLayout from '../../components/AdminLayout.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPeso } from '../../lib/catalog.js';
import {
  approveFarm,
  fetchAdminWorkspace,
  updateAccountStatus,
  updateFarmStatus,
} from '../../lib/admin.js';

const FARM_STATUS_LABEL = {
  approved: 'Approved',
  pending: 'Pending',
  documents_missing: 'Docs missing',
  visit_due: 'Visit due',
  suspended: 'Suspended',
};

const FARM_STATUS_TONE = {
  approved: 'valid',
  pending: 'pending',
  documents_missing: 'warning',
  visit_due: 'warning',
  suspended: 'danger',
};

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

export default function AdminOverviewPage() {
  const { account } = useAuth();
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [notice, setNotice] = useState('');

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: fetchError } = await fetchAdminWorkspace();
    if (fetchError) {
      setError(fetchError.message || 'We could not load platform overview metrics right now.');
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
        setError(fetchError.message || 'We could not load platform overview metrics right now.');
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

  const accounts = workspace?.accounts || [];
  const farms = workspace?.farms || [];
  const experiences = workspace?.experiences || [];
  const bookings = workspace?.bookings || [];
  const payments = workspace?.payments || [];

  const activeUsers = accounts.filter((item) => item.status === 'active').length;
  const pendingOwners = accounts.filter(
    (item) => item.role === 'owner' && item.status === 'pending'
  );
  const approvedFarms = farms.filter((farm) => farm.status === 'approved').length;
  const pendingFarms = farms.filter(
    (farm) =>
      farm.status === 'pending' ||
      farm.status === 'documents_missing' ||
      farm.status === 'visit_due'
  );
  const publishedExperiences = experiences.filter((exp) => exp.status === 'published').length;
  const activeBookings = bookings.filter(
    (booking) => booking.status !== 'cancelled' && booking.status !== 'declined'
  );
  const grossVolume = activeBookings.reduce((sum, booking) => sum + booking.total, 0);
  const paidVolume = payments
    .filter((payment) => payment.status === 'paid')
    .reduce((sum, payment) => sum + payment.amount, 0);

  const bookingBars = useMemo(() => {
    const byMonth = new Map();
    activeBookings.forEach((booking) => {
      const source = booking.slotDate || booking.createdAt;
      const date = new Date(source);
      if (Number.isNaN(date.getTime())) return;
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      const label = date.toLocaleDateString('en-PH', { month: 'short' });
      const entry = byMonth.get(key) || { key, label, amount: 0 };
      entry.amount += booking.total;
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

  const recentActivity = useMemo(() => {
    const events = [];
    bookings.slice(0, 4).forEach((booking) => {
      events.push({
        id: `booking-${booking.id}`,
        timestamp: booking.createdAt || '',
        time: formatShortDate(booking.createdAt),
        title: `Booking ${booking.ref} (${booking.status})`,
        note: `${booking.guestName} · ${booking.farmName} · ${booking.totalLabel}`,
      });
    });
    farms.slice(0, 3).forEach((farm) => {
      events.push({
        id: `farm-${farm.id}`,
        timestamp: farm.approvedAt || farm.createdAt || '',
        time: formatShortDate(farm.approvedAt || farm.createdAt),
        title:
          farm.status === 'approved'
            ? `Farm approved: ${farm.name}`
            : `Farm listing (${FARM_STATUS_LABEL[farm.status] || farm.status}): ${farm.name}`,
        note: `${farm.ownerName} · ${farm.city}`,
      });
    });
    return events
      .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)))
      .slice(0, 5);
  }, [bookings, farms]);

  const latestPendingFarm = pendingFarms[0] || null;
  const latestPendingOwner = pendingOwners[0] || null;

  async function handleQuickApproveFarm(farm) {
    if (!account?.id || busyAction) return;
    setBusyAction('approve-farm');
    setNotice('');
    setError('');
    const { error: approveError } = await approveFarm(farm.id, account.id);
    if (approveError) {
      setError(approveError.message || 'Could not approve farm.');
      setBusyAction('');
      return;
    }
    await loadWorkspace();
    setNotice(`Approved "${farm.name}" for the public catalog.`);
    setBusyAction('');
  }

  async function handleQuickRequestChanges(farm) {
    if (busyAction) return;
    setBusyAction('request-changes');
    setNotice('');
    setError('');
    const { error: updateError } = await updateFarmStatus(
      farm.id,
      'documents_missing',
      'Additional verification details requested from overview.'
    );
    if (updateError) {
      setError(updateError.message || 'Could not update farm status.');
      setBusyAction('');
      return;
    }
    await loadWorkspace();
    setNotice(`Marked "${farm.name}" as documents missing.`);
    setBusyAction('');
  }

  async function handleQuickApproveOwner(owner) {
    if (busyAction) return;
    setBusyAction('approve-owner');
    setNotice('');
    setError('');
    const { error: updateError } = await updateAccountStatus(owner.id, 'active');
    if (updateError) {
      setError(updateError.message || 'Could not approve owner account.');
      setBusyAction('');
      return;
    }
    await loadWorkspace();
    setNotice(`Approved farm owner account for ${owner.fullName}.`);
    setBusyAction('');
  }

  function handleDownloadReport() {
    if (!workspace) return;
    const header = ['Booking Ref', 'Farm', 'Experience', 'Guest', 'Guests', 'Status', 'Total (PHP)'];
    const rows = bookings.map((booking) => [
      booking.ref,
      `"${booking.farmName.replace(/"/g, '""')}"`,
      `"${booking.experienceName.replace(/"/g, '""')}"`,
      `"${booking.guestName.replace(/"/g, '""')}"`,
      booking.guests,
      booking.status,
      booking.total.toFixed(2),
    ]);
    const csv = [header.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'agrivisit-platform-overview.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AdminLayout title="Platform overview" crumb="Administration / Overview">
      <section className="admin-intro">
        <div className="admin-intro__copy">
          <p className="admin-eyebrow">Administration / Overview</p>
        </div>
        <div className="admin-actions">
          <button
            className="admin-button admin-button--primary"
            type="button"
            disabled={loading || bookings.length === 0}
            onClick={handleDownloadReport}
          >
            <Icon name="download" />
            Download report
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

      {notice && (
        <div className="auth-alert auth-alert--success" role="status">
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <p className="catalog-state" role="status">
          Loading live platform overview…
        </p>
      ) : (
        <>
          <section className="admin-metrics">
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Active users</span>
                <Icon name="users" />
              </p>
              <p className="admin-metric__value">{activeUsers}</p>
              <p className="admin-metric__note">
                {pendingOwners.length} pending owner{' '}
                {pendingOwners.length === 1 ? 'account' : 'accounts'} &middot; {accounts.length}{' '}
                total
              </p>
            </article>
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Approved farms</span>
                <Icon name="tractor" />
              </p>
              <p className="admin-metric__value">{approvedFarms}</p>
              <p className="admin-metric__note">
                {pendingFarms.length} pending review &middot; {publishedExperiences} published
                experiences
              </p>
            </article>
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Total bookings</span>
                <Icon name="calendar" />
              </p>
              <p className="admin-metric__value">{bookings.length}</p>
              <p className="admin-metric__note">
                {bookings.filter((b) => b.status === 'confirmed').length} confirmed &middot;{' '}
                {bookings.filter((b) => b.status === 'completed').length} completed
              </p>
            </article>
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Gross booking volume</span>
                <Icon name="peso" />
              </p>
              <p className="admin-metric__value">{formatPeso(grossVolume)}</p>
              <p className="admin-metric__note">{formatPeso(paidVolume)} paid receipts</p>
            </article>
          </section>

          <section className="admin-operations-grid">
            <div className="admin-panel admin-overview-left">
              <section className="admin-overview-section">
                <div className="admin-panel__head">
                  <h2 className="admin-panel__title">Booking value by month</h2>
                  <span className="admin-pill admin-pill--valid">Live report</span>
                </div>
                {bookingBars.length === 0 ? (
                  <p className="admin-note">No active booking value recorded yet.</p>
                ) : (
                  <div className="admin-bars">
                    {bookingBars.map((bar) => (
                      <div key={bar.key} className="admin-bars__col">
                        <span className="admin-bars__value">{bar.formatted}</span>
                        <span className="admin-bars__bar" style={{ height: `${bar.value}%` }} />
                        <span className="admin-bars__label">{bar.label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="admin-overview-section">
                <div className="admin-panel__head">
                  <h2 className="admin-panel__title">Registrations waiting for approval</h2>
                  <span className="admin-pill admin-pill--pending">
                    {pendingFarms.length} pending
                  </span>
                </div>
                {pendingFarms.length === 0 ? (
                  <p className="admin-note">
                    All submitted farm listings have been reviewed.{' '}
                    <Link to="/admin/approvals">View all farms</Link>.
                  </p>
                ) : (
                  <div className="admin-table">
                    <div
                      className="admin-table__head"
                      style={{ gridTemplateColumns: '1.2fr 1fr 0.8fr 1fr' }}
                    >
                      <span>Farm</span>
                      <span>Owner</span>
                      <span>City</span>
                      <span>Status</span>
                    </div>
                    {pendingFarms.slice(0, 6).map((farm) => (
                      <div
                        key={farm.id}
                        className="admin-table__row"
                        style={{ gridTemplateColumns: '1.2fr 1fr 0.8fr 1fr' }}
                      >
                        <strong>{farm.name}</strong>
                        <span>{farm.ownerName}</span>
                        <span>{farm.city}</span>
                        <span
                          className={`admin-pill admin-pill--${
                            FARM_STATUS_TONE[farm.status] || 'pending'
                          }`}
                        >
                          {FARM_STATUS_LABEL[farm.status] || farm.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            <div className="admin-panel admin-overview-right">
              <section className="admin-overview-section">
                <div className="admin-panel__head">
                  <h2 className="admin-panel__title">Recent activity</h2>
                  <span className="admin-pill admin-pill--muted">Live</span>
                </div>
                {recentActivity.length === 0 ? (
                  <p className="admin-note">No recent platform activity yet.</p>
                ) : (
                  <div className="admin-panel__body">
                    {recentActivity.map((event) => (
                      <div key={event.id} className="admin-split-row">
                        <span className="admin-pill admin-pill--muted">{event.time}</span>
                        <div>
                          <strong>{event.title}</strong>
                          <p className="admin-note">{event.note}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="admin-overview-section">
                <div className="admin-panel__head">
                  <h2 className="admin-panel__title">Next approval action</h2>
                  <span className="admin-pill admin-pill--pending">
                    {latestPendingFarm
                      ? 'Farm'
                      : latestPendingOwner
                        ? 'Owner account'
                        : 'Clear'}
                  </span>
                </div>

                {latestPendingFarm ? (
                  <>
                    <div>
                      <strong>{latestPendingFarm.name}</strong>
                      <p className="admin-note">
                        {latestPendingFarm.ownerName} &middot; {latestPendingFarm.city}
                      </p>
                      <p className="admin-note">
                        Submitted {formatShortDate(latestPendingFarm.createdAt)}
                      </p>
                    </div>
                    <div className="admin-actions">
                      <button
                        className="admin-button admin-button--primary"
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleQuickApproveFarm(latestPendingFarm)}
                      >
                        <Icon name="check" />
                        {busyAction === 'approve-farm' ? 'Approving…' : 'Approve farm'}
                      </button>
                      <button
                        className="admin-button"
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleQuickRequestChanges(latestPendingFarm)}
                      >
                        Request changes
                      </button>
                    </div>
                  </>
                ) : latestPendingOwner ? (
                  <>
                    <div>
                      <strong>{latestPendingOwner.fullName}</strong>
                      <p className="admin-note">
                        {latestPendingOwner.email} &middot; Pending farm owner account
                      </p>
                      <p className="admin-note">
                        Signed up {formatShortDate(latestPendingOwner.createdAt)}
                      </p>
                    </div>
                    <div className="admin-actions">
                      <button
                        className="admin-button admin-button--primary"
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => handleQuickApproveOwner(latestPendingOwner)}
                      >
                        <Icon name="check" />
                        {busyAction === 'approve-owner' ? 'Approving…' : 'Approve owner account'}
                      </button>
                      <Link className="admin-button" to="/admin/users">
                        Review users
                      </Link>
                    </div>
                  </>
                ) : (
                  <p className="admin-note">
                    No pending farm listings or owner accounts right now.{' '}
                    <Link to="/admin/approvals">Open approvals</Link>.
                  </p>
                )}
              </section>
            </div>
          </section>
        </>
      )}
    </AdminLayout>
  );
}
