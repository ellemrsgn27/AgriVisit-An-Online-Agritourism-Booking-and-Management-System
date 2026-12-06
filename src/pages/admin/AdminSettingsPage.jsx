import { useCallback, useEffect, useState } from 'react';
import AdminLayout from '../../components/AdminLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { sanitizeErrorMessage, supabase } from '../../lib/supabase.js';
import {
  DEFAULT_PLATFORM_SETTINGS,
  fetchAdminWorkspace,
  fetchPlatformSettings,
  savePlatformSettings,
} from '../../lib/admin.js';

const INITIAL_POLICY_PREFS = DEFAULT_PLATFORM_SETTINGS;

function formatDate(isoValue) {
  if (!isoValue) return '—';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-PH', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function AdminSettingsPage() {
  const { account } = useAuth();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [prefs, setPrefs] = useState(INITIAL_POLICY_PREFS);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsError, setPrefsError] = useState('');
  const [prefsNotice, setPrefsNotice] = useState('');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordNotice, setPasswordNotice] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    const [workspaceRes, settingsRes] = await Promise.all([
      fetchAdminWorkspace(),
      fetchPlatformSettings(),
    ]);
    if (workspaceRes.error) {
      setError(
        sanitizeErrorMessage(
          workspaceRes.error,
          'We could not load database summary counts right now.'
        )
      );
      setLoading(false);
      return;
    }

    const data = workspaceRes.data;
    if (settingsRes?.data) {
      setPrefs(settingsRes.data);
    }

    setSummary({
      accounts: data.accounts.length,
      activeAccounts: data.accounts.filter((a) => a.status === 'active').length,
      farms: data.farms.length,
      approvedFarms: data.farms.filter((f) => f.status === 'approved').length,
      categories: data.categories.length,
      activeCategories: data.categories.filter((c) => !c.isArchived).length,
      experiences: data.experiences.length,
      publishedExperiences: data.experiences.filter((e) => e.status === 'published').length,
      slots: data.slots.length,
      openSlots: data.slots.filter((s) => s.isOpen).length,
      bookings: data.bookings.length,
      payments: data.payments.length,
      tickets: data.tickets.length,
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setError('');
      const [workspaceRes, settingsRes] = await Promise.all([
        fetchAdminWorkspace(),
        fetchPlatformSettings(),
      ]);
      if (!active) return;
      if (workspaceRes.error) {
        setError(
          sanitizeErrorMessage(
            workspaceRes.error,
            'We could not load database summary counts right now.'
          )
        );
        setLoading(false);
        return;
      }

      const data = workspaceRes.data;
      if (settingsRes?.data) {
        setPrefs(settingsRes.data);
      }

      setSummary({
        accounts: data.accounts.length,
        activeAccounts: data.accounts.filter((a) => a.status === 'active').length,
        farms: data.farms.length,
        approvedFarms: data.farms.filter((f) => f.status === 'approved').length,
        categories: data.categories.length,
        activeCategories: data.categories.filter((c) => !c.isArchived).length,
        experiences: data.experiences.length,
        publishedExperiences: data.experiences.filter((e) => e.status === 'published').length,
        slots: data.slots.length,
        openSlots: data.slots.filter((s) => s.isOpen).length,
        bookings: data.bookings.length,
        payments: data.payments.length,
        tickets: data.tickets.length,
      });
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, []);

  function togglePref(key) {
    setPrefs((current) => ({ ...current, [key]: !current[key] }));
    setPrefsNotice('');
    setPrefsError('');
  }

  async function handlePersistPrefs(nextPrefs, successMessage) {
    if (savingPrefs) return;
    setSavingPrefs(true);
    setPrefsError('');
    setPrefsNotice('');
    const { data, error: saveError } = await savePlatformSettings(nextPrefs, account?.id || null);
    if (saveError) {
      setPrefsError(
        sanitizeErrorMessage(
          saveError,
          'Could not save platform settings right now. Please try again.'
        )
      );
      setSavingPrefs(false);
      return;
    }
    if (data) setPrefs(data);
    setPrefsNotice(successMessage);
    setSavingPrefs(false);
  }

  function handleExportSnapshot() {
    const payload = {
      exportedAt: new Date().toISOString(),
      administrator: account
        ? {
            id: account.id,
            name: `${account.first_name} ${account.last_name}`.trim(),
            email: account.email,
            role: account.role,
          }
        : null,
      databaseSummary: summary,
      policyConfiguration: prefs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'agrivisit-admin-settings.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handlePasswordUpdate(event) {
    event.preventDefault();
    setPasswordError('');
    setPasswordNotice('');

    if (newPassword.length < 12) {
      setPasswordError('New password must be at least 12 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Password confirmation does not match.');
      return;
    }

    setUpdatingPassword(true);
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      setPasswordError(sanitizeErrorMessage(updateError, 'Could not update password.'));
      setUpdatingPassword(false);
      return;
    }

    setNewPassword('');
    setConfirmPassword('');
    setPasswordNotice('Administrator password updated.');
    setUpdatingPassword(false);
  }

  const adminFullName = account
    ? `${account.first_name || ''} ${account.last_name || ''}`.trim() || account.email
    : 'Administrator';

  return (
    <AdminLayout title="Platform settings and policies" crumb="Administration / Settings">
      <section className="admin-intro">
        <div className="admin-intro__copy">
          <p className="admin-eyebrow">Administration / Settings</p>
        </div>
        <div className="admin-actions">
          <button className="admin-button" type="button" onClick={handleExportSnapshot}>
            Export settings
          </button>
        </div>
      </section>

      {error && (
        <div className="auth-alert auth-alert--error" role="alert">
          <span>{error}</span>
          <div className="auth-alert__actions">
            <button className="auth-alert__action" type="button" onClick={loadSummary}>
              Try again
            </button>
          </div>
        </div>
      )}

      <section className="admin-grid">
        <div className="admin-panel">
          <div className="admin-panel__body">
            <h2 className="admin-panel__title" style={{ fontSize: 18 }}>
              Role &amp; verification policies
            </h2>

            <div
              className="admin-list__row"
              style={{ borderTop: '1px solid var(--color-border)', borderBottom: 0, paddingInline: 0 }}
            >
              <div style={{ flex: 1 }}>
                <strong>Farm owner account approval</strong>
              </div>
              <div className="admin-setting-control">
                <span
                  className={`admin-pill admin-pill--${
                    prefs.requireOwnerApproval ? 'valid' : 'muted'
                  }`}
                >
                  {prefs.requireOwnerApproval ? 'Required' : 'Auto-approved'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.requireOwnerApproval}
                  aria-label="Toggle farm owner account approval"
                  className={`agri-switch${prefs.requireOwnerApproval ? ' is-on' : ''}`}
                  onClick={() => togglePref('requireOwnerApproval')}
                >
                  <span className="agri-switch__thumb" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              className="admin-list__row"
              style={{ borderTop: '1px solid var(--color-border)', borderBottom: 0, paddingInline: 0 }}
            >
              <div style={{ flex: 1 }}>
                <strong>Farm listing approval before discovery</strong>
              </div>
              <div className="admin-setting-control">
                <span
                  className={`admin-pill admin-pill--${
                    prefs.requireFarmApproval ? 'valid' : 'muted'
                  }`}
                >
                  {prefs.requireFarmApproval ? 'Required' : 'Immediate'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.requireFarmApproval}
                  aria-label="Toggle farm listing approval before discovery"
                  className={`agri-switch${prefs.requireFarmApproval ? ' is-on' : ''}`}
                  onClick={() => togglePref('requireFarmApproval')}
                >
                  <span className="agri-switch__thumb" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              className="admin-list__row"
              style={{ borderTop: '1px solid var(--color-border)', borderBottom: 0, paddingInline: 0 }}
            >
              <div style={{ flex: 1 }}>
                <strong>Free cancellation window</strong>
              </div>
              <span className="admin-pill admin-pill--valid">{prefs.freeCancelHours}</span>
            </div>

            <div
              className="admin-list__row"
              style={{ borderTop: '1px solid var(--color-border)', borderBottom: 0, paddingInline: 0 }}
            >
              <div style={{ flex: 1 }}>
                <strong>Standard booking fee</strong>
              </div>
              <span className="admin-pill admin-pill--valid">{prefs.defaultBookingFee}</span>
            </div>
          </div>

          <div className="admin-panel__body">
            <h2 className="admin-panel__title" style={{ fontSize: 18 }}>
              QR gate check-in controls
            </h2>

            <div
              className="admin-list__row"
              style={{ borderTop: '1px solid var(--color-border)', borderBottom: 0, paddingInline: 0 }}
            >
              <div style={{ flex: 1 }}>
                <strong>Duplicate scan protection</strong>
              </div>
              <div className="admin-setting-control">
                <span
                  className={`admin-pill admin-pill--${
                    prefs.duplicateScanBlock ? 'valid' : 'muted'
                  }`}
                >
                  {prefs.duplicateScanBlock ? 'Blocked' : 'Warn only'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.duplicateScanBlock}
                  aria-label="Toggle duplicate scan protection"
                  className={`agri-switch${prefs.duplicateScanBlock ? ' is-on' : ''}`}
                  onClick={() => togglePref('duplicateScanBlock')}
                >
                  <span className="agri-switch__thumb" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              className="admin-list__row"
              style={{ borderTop: '1px solid var(--color-border)', borderBottom: 0, paddingInline: 0 }}
            >
              <div style={{ flex: 1 }}>
                <strong>Manual ticket/ref lookup fallback</strong>
              </div>
              <div className="admin-setting-control">
                <span
                  className={`admin-pill admin-pill--${
                    prefs.manualGateFallback ? 'valid' : 'muted'
                  }`}
                >
                  {prefs.manualGateFallback ? 'Enabled' : 'Disabled'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.manualGateFallback}
                  aria-label="Toggle manual ticket or reference lookup fallback"
                  className={`agri-switch${prefs.manualGateFallback ? ' is-on' : ''}`}
                  onClick={() => togglePref('manualGateFallback')}
                >
                  <span className="agri-switch__thumb" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {prefsError && (
            <div className="auth-alert auth-alert--error" role="alert">
              <span>{prefsError}</span>
            </div>
          )}

          {prefsNotice && (
            <div className="auth-alert auth-alert--success" role="status">
              <span>{prefsNotice}</span>
            </div>
          )}

          <div className="admin-actions">
            <button
              className="admin-button"
              type="button"
              disabled={savingPrefs}
              onClick={() =>
                handlePersistPrefs(
                  INITIAL_POLICY_PREFS,
                  'Reset policy preferences to platform defaults.'
                )
              }
            >
              Reset defaults
            </button>
            <button
              className="admin-button admin-button--primary"
              type="button"
              disabled={savingPrefs}
              onClick={() =>
                handlePersistPrefs(prefs, 'Platform policy preferences saved.')
              }
            >
              {savingPrefs ? 'Saving…' : 'Save preferences'}
            </button>
          </div>
        </div>

        <form className="admin-panel" onSubmit={handlePasswordUpdate}>
          <h2 className="admin-panel__title" style={{ fontSize: 20 }}>
            Your administrator account
          </h2>

          <div>
            <strong>{adminFullName}</strong>
            <p className="admin-note">
              Administrator &middot; Status: {account?.status || 'active'}
              {account?.created_at ? ` · Member since ${formatDate(account.created_at)}` : ''}
            </p>
          </div>

          <div className="admin-field">
            <label htmlFor="st-email">Email address</label>
            <input id="st-email" type="email" value={account?.email || ''} readOnly />
          </div>

          <div className="admin-field">
            <label htmlFor="st-phone">Phone number</label>
            <input id="st-phone" type="text" value={account?.phone || 'Not provided'} readOnly />
          </div>

          <div className="admin-field">
            <label htmlFor="st-password">New password</label>
            <input
              id="st-password"
              type="password"
              minLength={12}
              placeholder="Enter a new password (min 12 chars)"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              disabled={updatingPassword}
            />
          </div>

          <div className="admin-field">
            <label htmlFor="st-password-confirm">Confirm new password</label>
            <input
              id="st-password-confirm"
              type="password"
              minLength={12}
              placeholder="Re-enter new password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              disabled={updatingPassword}
            />
          </div>

          {passwordError && (
            <div className="auth-alert auth-alert--error" role="alert">
              <span>{passwordError}</span>
            </div>
          )}

          {passwordNotice && (
            <div className="auth-alert auth-alert--success" role="status">
              <span>{passwordNotice}</span>
            </div>
          )}

          <div className="admin-actions">
            <button
              className="admin-button"
              type="button"
              disabled={updatingPassword}
              onClick={() => {
                setNewPassword('');
                setConfirmPassword('');
                setPasswordError('');
                setPasswordNotice('');
              }}
            >
              Clear
            </button>
            <button
              className="admin-button admin-button--primary"
              type="submit"
              disabled={updatingPassword || !newPassword}
            >
              {updatingPassword ? 'Updating…' : 'Update password'}
            </button>
          </div>
        </form>
      </section>

      <section className="admin-panel">
        <div className="admin-panel__head">
          <h2 className="admin-panel__title">Live Supabase database summary</h2>
          <span className="admin-pill admin-pill--valid">Connected</span>
        </div>

        {loading || !summary ? (
          <p className="admin-note">Loading live table counts…</p>
        ) : (
          <div className="admin-metrics">
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Accounts</span>
              </p>
              <p className="admin-metric__value">{summary.accounts}</p>
              <p className="admin-metric__note">{summary.activeAccounts} active</p>
            </article>
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Farms &amp; categories</span>
              </p>
              <p className="admin-metric__value">{summary.farms}</p>
              <p className="admin-metric__note">
                {summary.approvedFarms} approved &middot; {summary.activeCategories} active
                categories
              </p>
            </article>
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Experiences &amp; slots</span>
              </p>
              <p className="admin-metric__value">{summary.experiences}</p>
              <p className="admin-metric__note">
                {summary.publishedExperiences} published &middot; {summary.openSlots} open slots
              </p>
            </article>
            <article className="admin-metric">
              <p className="admin-metric__label">
                <span>Bookings, payments &amp; tickets</span>
              </p>
              <p className="admin-metric__value">{summary.bookings}</p>
              <p className="admin-metric__note">
                {summary.payments} payments &middot; {summary.tickets} QR passes
              </p>
            </article>
          </div>
        )}
      </section>
    </AdminLayout>
  );
}
