import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminLayout from '../../components/AdminLayout.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import CustomSelect from '../../components/CustomSelect.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  fetchAdminWorkspace,
  updateAccountStatus,
} from '../../lib/admin.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';

const COLUMNS = { gridTemplateColumns: '1.4fr 0.8fr 0.7fr 0.6fr' };

const ROLE_LABELS = {
  tourist: 'Tourist',
  owner: 'Farm owner',
  admin: 'Administrator',
};

const STATUS_LABELS = {
  active: 'Active',
  pending: 'Pending',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const STATUS_TONES = {
  active: 'valid',
  pending: 'pending',
  rejected: 'danger',
  suspended: 'danger',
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

export default function AdminUsersPage() {
  const { account: currentAdmin } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [busyStatus, setBusyStatus] = useState('');
  const [pendingSuspendAccount, setPendingSuspendAccount] = useState(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: fetchError } = await fetchAdminWorkspace();
    if (fetchError) {
      setError(sanitizeErrorMessage(fetchError, 'We could not load user accounts right now.'));
      setLoading(false);
      return;
    }

    const loaded = data.accounts || [];
    setAccounts(loaded);
    setSelectedId((current) => {
      if (current && loaded.some((item) => item.id === current)) return current;
      const firstPending = loaded.find((item) => item.status === 'pending');
      return firstPending?.id || loaded[0]?.id || null;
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
        setError(sanitizeErrorMessage(fetchError, 'We could not load user accounts right now.'));
        setLoading(false);
        return;
      }

      const loaded = data.accounts || [];
      setAccounts(loaded);
      const firstPending = loaded.find((item) => item.status === 'pending');
      setSelectedId(firstPending?.id || loaded[0]?.id || null);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return accounts.filter((item) => {
      if (roleFilter !== 'all' && item.role !== roleFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (query) {
        const haystack = `${item.fullName} ${item.email} ${item.phone}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [accounts, search, roleFilter, statusFilter]);

  const selected = filtered.find((item) => item.id === selectedId) || filtered[0] || null;

  const touristCount = accounts.filter((item) => item.role === 'tourist').length;
  const ownerCount = accounts.filter((item) => item.role === 'owner').length;
  const pendingOwnersCount = accounts.filter(
    (item) => item.role === 'owner' && item.status === 'pending'
  ).length;
  const adminCount = accounts.filter((item) => item.role === 'admin').length;
  const suspendedCount = accounts.filter((item) => item.status === 'suspended').length;
  const pendingCount = accounts.filter((item) => item.status === 'pending').length;

  async function executeStatusChange(targetAccount, nextStatus) {
    if (!targetAccount || busyStatus) return;
    if (targetAccount.id === currentAdmin?.id && nextStatus !== 'active') {
      setError('You cannot suspend or deactivate your own administrator account.');
      return;
    }

    setBusyStatus(nextStatus);
    setError('');
    setNotice('');

    const { error: updateError } = await updateAccountStatus(targetAccount.id, nextStatus);
    if (updateError) {
      setError(sanitizeErrorMessage(updateError, 'Could not update account status.'));
      setBusyStatus('');
      return;
    }

    await loadWorkspace();
    setNotice(`Updated ${targetAccount.fullName} to ${STATUS_LABELS[nextStatus] || nextStatus}.`);
    setBusyStatus('');
  }

  async function handleStatusChange(nextStatus) {
    if (!selected || busyStatus) return;
    if (nextStatus === 'suspended') {
      setPendingSuspendAccount(selected);
      return;
    }
    await executeStatusChange(selected, nextStatus);
  }

  return (
    <AdminLayout title="Users and roles" crumb="Administration / Users & roles">
      <section className="admin-intro">
        <div className="admin-intro__copy">
          <p className="admin-eyebrow">Administration / Users &amp; roles</p>
        </div>
        <div className="admin-actions">
          <button
            className="admin-button"
            type="button"
            disabled={loading}
            onClick={loadWorkspace}
          >
            <Icon name="history" />
            Refresh accounts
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
            <span>Tourist accounts</span>
            <Icon name="users" />
          </p>
          <p className="admin-metric__value">{touristCount}</p>
          <p className="admin-metric__note">
            {accounts.filter((a) => a.role === 'tourist' && a.status === 'active').length} active
          </p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Farm owners</span>
            <Icon name="tractor" />
          </p>
          <p className="admin-metric__value">{ownerCount}</p>
          <p className="admin-metric__note">{pendingOwnersCount} awaiting approval</p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Administrators</span>
            <Icon name="shield" />
          </p>
          <p className="admin-metric__value">{adminCount}</p>
          <p className="admin-metric__note">Platform management access</p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Suspended</span>
            <Icon name="info" />
          </p>
          <p className="admin-metric__value">{suspendedCount}</p>
          <p className="admin-metric__note">{pendingCount} pending total</p>
        </article>
      </section>

      <section
        className="admin-filters"
        style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr)) auto' }}
      >
        <div className="admin-field">
          <label htmlFor="us-search">Search users</label>
          <input
            id="us-search"
            type="search"
            placeholder="Name, email, or phone"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="admin-field">
          <label htmlFor="us-role">Role</label>
          <CustomSelect
            id="us-role"
            value={roleFilter}
            onChange={(value) => setRoleFilter(value)}
            ariaLabel="Filter users by role"
            options={[
              { value: 'all', label: 'All roles' },
              { value: 'tourist', label: 'Tourist' },
              { value: 'owner', label: 'Farm owner' },
              { value: 'admin', label: 'Administrator' },
            ]}
          />
        </div>
        <div className="admin-field">
          <label htmlFor="us-status">Status</label>
          <CustomSelect
            id="us-status"
            value={statusFilter}
            onChange={(value) => setStatusFilter(value)}
            ariaLabel="Filter users by status"
            options={[
              { value: 'all', label: 'All statuses' },
              { value: 'active', label: 'Active' },
              { value: 'pending', label: 'Pending' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'suspended', label: 'Suspended' },
            ]}
          />
        </div>
        <button
          className="admin-button"
          type="button"
          onClick={() => {
            setSearch('');
            setRoleFilter('all');
            setStatusFilter('all');
          }}
        >
          Clear
        </button>
      </section>

      {loading ? (
        <p className="catalog-state" role="status">
          Loading platform accounts…
        </p>
      ) : (
        <>
          <section className="admin-grid">
            <div className="admin-panel">
              <div className="admin-panel__head">
                <h2 className="admin-panel__title">User register</h2>
                <span className="admin-pill admin-pill--muted">{filtered.length} accounts</span>
              </div>

              {filtered.length === 0 ? (
                <p className="admin-note">No accounts match your current filters.</p>
              ) : (
                <div className="table-scroll">
                  <div className="admin-table">
                    <div className="admin-table__head" style={COLUMNS}>
                      <span>User</span>
                      <span>Role</span>
                      <span>Status</span>
                      <span>Action</span>
                    </div>
                    {filtered.map((item) => (
                      <div
                        key={item.id}
                        className="admin-table__row"
                        style={{
                          ...COLUMNS,
                          background:
                            item.id === selected?.id ? 'var(--color-surface-subtle)' : undefined,
                        }}
                      >
                        <div>
                          <strong>{item.fullName}</strong>
                          <p className="admin-note">{item.email}</p>
                        </div>
                        <span>{ROLE_LABELS[item.role] || item.role}</span>
                        <span
                          className={`status-pill status-pill--${STATUS_TONES[item.status] || 'muted'} admin-pill admin-pill--${STATUS_TONES[item.status] || 'muted'}`}
                        >
                          {STATUS_LABELS[item.status] || item.status}
                        </span>
                        <button
                          className="admin-table__action"
                          type="button"
                          onClick={() => {
                            setSelectedId(item.id);
                            setError('');
                            setNotice('');
                          }}
                        >
                          Manage
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="admin-panel">
              <div className="admin-panel__head">
                <h2 className="admin-panel__title">Account access</h2>
                {selected && (
                  <span
                    className={`status-pill status-pill--${STATUS_TONES[selected.status] || 'muted'} admin-pill admin-pill--${STATUS_TONES[selected.status] || 'muted'}`}
                  >
                    {STATUS_LABELS[selected.status] || selected.status}
                  </span>
                )}
              </div>

              {selected ? (
                <>
                  <div>
                    <strong>{selected.fullName}</strong>
                    <p className="admin-note">{selected.email}</p>
                    <p className="admin-note">
                      {ROLE_LABELS[selected.role] || selected.role}
                      {selected.phone ? ` · ${selected.phone}` : ''}
                    </p>
                    <p className="admin-note">Created {formatDate(selected.createdAt)}</p>
                  </div>

                  {selected.id === currentAdmin?.id ? (
                    <p className="admin-note">
                      This is your signed-in administrator account. Status changes are disabled for
                      your own session.
                    </p>
                  ) : (
                    <div className="admin-actions">
                      {selected.status !== 'active' && (
                        <button
                          className="admin-button admin-button--primary"
                          type="button"
                          disabled={Boolean(busyStatus)}
                          onClick={() => handleStatusChange('active')}
                        >
                          <Icon name="check" />
                          {busyStatus === 'active'
                            ? 'Updating…'
                            : selected.role === 'owner' && selected.status === 'pending'
                              ? 'Approve owner account'
                              : 'Activate account'}
                        </button>
                      )}
                      {selected.status !== 'pending' && (
                        <button
                          className="admin-button"
                          type="button"
                          disabled={Boolean(busyStatus)}
                          onClick={() => handleStatusChange('pending')}
                        >
                          {busyStatus === 'pending' ? 'Updating…' : 'Set pending'}
                        </button>
                      )}
                      {selected.status !== 'suspended' && (
                        <button
                          className="admin-button admin-button--destructive"
                          type="button"
                          disabled={Boolean(busyStatus)}
                          onClick={() => handleStatusChange('suspended')}
                        >
                          {busyStatus === 'suspended' ? 'Suspending…' : 'Suspend account'}
                        </button>
                      )}
                    </div>
                  )}
                </>
              ) : (
                <p className="admin-note">Select an account from the register to update status.</p>
              )}
            </div>
          </section>

          <section className="admin-panel">
            <h2 className="admin-panel__title">Recently registered accounts</h2>
            <div className="admin-list">
              {accounts.slice(0, 5).map((item) => (
                <div key={item.id} className="admin-list__row">
                  <span className="admin-pill admin-pill--muted">{formatDate(item.createdAt)}</span>
                  <div>
                    <strong>
                      {item.fullName} ({ROLE_LABELS[item.role] || item.role})
                    </strong>
                    <small>
                      {item.email} &middot; {STATUS_LABELS[item.status] || item.status}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingSuspendAccount)}
        title="Suspend user account?"
        description={
          pendingSuspendAccount
            ? `Suspending ${pendingSuspendAccount.fullName} (${pendingSuspendAccount.email}) will immediately block their access until reactivated by an administrator.`
            : ''
        }
        confirmLabel="Suspend account"
        cancelLabel="Cancel"
        destructive
        busy={busyStatus === 'suspended'}
        onCancel={() => setPendingSuspendAccount(null)}
        onConfirm={async () => {
          const target = pendingSuspendAccount;
          setPendingSuspendAccount(null);
          if (target) {
            await executeStatusChange(target, 'suspended');
          }
        }}
      />
    </AdminLayout>
  );
}
