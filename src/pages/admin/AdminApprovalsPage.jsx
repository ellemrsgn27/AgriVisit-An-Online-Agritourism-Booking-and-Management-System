import { useCallback, useEffect, useMemo, useState } from 'react';
import AdminLayout from '../../components/AdminLayout.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import CustomSelect from '../../components/CustomSelect.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  approveFarm,
  approveOwnerAccount,
  fetchAdminApprovalQueue,
  fetchAdminFarmDocuments,
  getAdminFarmDocumentUrl,
  sortFarmsForQueue,
  updateAccountStatus,
  updateFarmStatus,
} from '../../lib/admin.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';
import { formatFileSize } from '../../lib/storage.js';
import { PHILIPPINE_PROVINCES } from '../../data/philippines.js';

const FARM_COLUMNS = { gridTemplateColumns: '1.2fr 1fr 0.9fr 0.9fr' };
const OWNER_COLUMNS = { gridTemplateColumns: '1.1fr 1.2fr 0.8fr 1.1fr' };
const AUDIT_COLUMNS = { gridTemplateColumns: '1.15fr 0.95fr 1.25fr 0.95fr 0.9fr' };

const STATUS_LABELS = {
  pending: 'Pending',
  approved: 'Approved',
  documents_missing: 'Documents missing',
  visit_due: 'Visit due',
  rejected: 'Rejected',
  suspended: 'Suspended',
};

const STATUS_TONES = {
  pending: 'pending',
  approved: 'valid',
  documents_missing: 'warning',
  visit_due: 'warning',
  rejected: 'danger',
  suspended: 'danger',
};

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'documents_missing', label: 'Documents missing' },
  { value: 'visit_due', label: 'Visit due' },
  { value: 'approved', label: 'Approved' },
  { value: 'suspended', label: 'Suspended' },
];

const PROVINCE_FILTER_OPTIONS = [
  { value: 'all', label: 'All provinces' },
  ...PHILIPPINE_PROVINCES.map((province) => ({ value: province, label: province })),
];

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

function isImageDocument(doc) {
  if (doc?.mimeType?.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp)$/i.test(doc?.name || '');
}

export default function AdminApprovalsPage() {
  const { account, user } = useAuth();
  const [farms, setFarms] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [approvalLogs, setApprovalLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [provinceFilter, setProvinceFilter] = useState('all');
  const [selectedFarmId, setSelectedFarmId] = useState(null);
  const [note, setNote] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [confirmAction, setConfirmAction] = useState(null);

  const [documents, setDocuments] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsError, setDocsError] = useState('');
  const [busyDocPath, setBusyDocPath] = useState('');
  const [previewDoc, setPreviewDoc] = useState(null);

  const actorName =
    `${account?.first_name || ''} ${account?.last_name || ''}`.trim() ||
    account?.fullName ||
    account?.email ||
    user?.email ||
    'Administrator';
  const actorEmail = account?.email || user?.email || '';
  const actorId = account?.id || user?.id || null;

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: fetchError } = await fetchAdminApprovalQueue();
    if (fetchError) {
      setError(sanitizeErrorMessage(fetchError, 'We could not load farm approvals right now.'));
      setLoading(false);
      return;
    }

    const loadedFarms = sortFarmsForQueue(data.farms || []);
    setFarms(loadedFarms);
    setAccounts(data.accounts || []);
    setApprovalLogs(data.approvalLogs || []);
    setSelectedFarmId((current) => {
      if (current && loadedFarms.some((farm) => farm.id === current)) return current;
      const firstPending = loadedFarms.find((farm) => farm.status === 'pending')
        || loadedFarms.find((farm) => farm.status !== 'approved');
      return firstPending?.id || loadedFarms[0]?.id || null;
    });
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setError('');
      const { data, error: fetchError } = await fetchAdminApprovalQueue();
      if (!active) return;
      if (fetchError) {
        setError(sanitizeErrorMessage(fetchError, 'We could not load farm approvals right now.'));
        setLoading(false);
        return;
      }

      const loadedFarms = sortFarmsForQueue(data.farms || []);
      setFarms(loadedFarms);
      setAccounts(data.accounts || []);
      setApprovalLogs(data.approvalLogs || []);
      const firstPending = loadedFarms.find((farm) => farm.status === 'pending')
        || loadedFarms.find((farm) => farm.status !== 'approved');
      setSelectedFarmId(firstPending?.id || loadedFarms[0]?.id || null);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, []);

  const filteredFarms = useMemo(() => {
    const query = search.trim().toLowerCase();
    return sortFarmsForQueue(
      farms.filter((farm) => {
        if (statusFilter !== 'all' && farm.status !== statusFilter) return false;
        if (provinceFilter !== 'all' && farm.province !== provinceFilter) return false;
        if (query) {
          const haystack = `${farm.name} ${farm.ownerName} ${farm.city} ${farm.province}`.toLowerCase();
          if (!haystack.includes(query)) return false;
        }
        return true;
      })
    );
  }, [farms, search, statusFilter, provinceFilter]);

  const selectedFarm =
    filteredFarms.find((farm) => farm.id === selectedFarmId) || filteredFarms[0] || null;

  useEffect(() => {
    if (selectedFarm) {
      setNote(selectedFarm.rejectionNote || '');
    }
  }, [selectedFarm?.id, selectedFarm?.rejectionNote]);

  useEffect(() => {
    let active = true;
    setPreviewDoc(null);
    setDocsError('');

    if (!selectedFarm?.id) {
      setDocuments([]);
      setDocsLoading(false);
      return undefined;
    }

    async function loadDocs() {
      setDocsLoading(true);
      const { data, error: listError } = await fetchAdminFarmDocuments(selectedFarm);
      if (!active) return;
      if (listError) {
        setDocsError(sanitizeErrorMessage(listError, 'Could not load submitted documents.'));
        setDocuments([]);
      } else {
        setDocuments(data || []);
      }
      setDocsLoading(false);
    }

    loadDocs();
    return () => {
      active = false;
    };
  }, [selectedFarm?.id, selectedFarm?.ownerId]);

  const pendingFarmsCount = farms.filter(
    (farm) =>
      farm.status === 'pending' ||
      farm.status === 'documents_missing' ||
      farm.status === 'visit_due'
  ).length;
  const approvedFarmsCount = farms.filter((farm) => farm.status === 'approved').length;
  const pendingOwners = accounts.filter(
    (item) => item.role === 'owner' && item.status === 'pending'
  );

  const selectedFarmLogs = useMemo(() => {
    if (!selectedFarm) return [];
    return approvalLogs.filter(
      (entry) =>
        entry.farmId === selectedFarm.id ||
        (!entry.farmId && selectedFarm.ownerId && entry.accountId === selectedFarm.ownerId)
    );
  }, [approvalLogs, selectedFarm]);

  async function handleViewDocument(doc) {
    if (!doc?.path || busyDocPath) return;
    setBusyDocPath(doc.path);
    setDocsError('');

    const { data, error: signError } = await getAdminFarmDocumentUrl(doc);
    setBusyDocPath('');

    if (signError || !data?.signedUrl) {
      setDocsError(
        sanitizeErrorMessage(signError, 'Could not generate a signed link for this document.')
      );
      return;
    }

    const image = isImageDocument(doc);
    setPreviewDoc({
      name: doc.name,
      label: doc.label,
      signedUrl: data.signedUrl,
      isImage: image,
    });
    if (!image) {
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    }
  }

  async function handleDownloadDocument(doc) {
    if (!doc?.path || busyDocPath) return;
    setBusyDocPath(doc.path);
    setDocsError('');

    const { data, error: signError } = await getAdminFarmDocumentUrl(doc, {
      download: doc.name,
    });
    setBusyDocPath('');

    if (signError || !data?.signedUrl) {
      setDocsError(
        sanitizeErrorMessage(signError, 'Could not generate a download link for this document.')
      );
      return;
    }

    const link = document.createElement('a');
    link.href = data.signedUrl;
    link.download = doc.name;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async function handleApproveFarm() {
    if (!selectedFarm || !actorId || busyAction) return;
    setBusyAction('approve');
    setError('');
    setNotice('');

    const { error: approveError } = await approveFarm(selectedFarm.id, actorId, note, {
      farmName: selectedFarm.name,
      ownerName: selectedFarm.ownerName,
      actorName,
      actorEmail,
    });
    if (approveError) {
      setError(sanitizeErrorMessage(approveError, 'Could not approve this farm.'));
      setBusyAction('');
      return;
    }

    await loadWorkspace();
    setNotice(`Approved "${selectedFarm.name}" for public discovery.`);
    setBusyAction('');
  }

  async function handleFarmStatusChange(nextStatus, label, targetFarm = selectedFarm) {
    if (!targetFarm || busyAction) return;
    setBusyAction(nextStatus);
    setError('');
    setNotice('');

    const { error: updateError } = await updateFarmStatus(targetFarm.id, nextStatus, note, {
      adminId: actorId,
      farmName: targetFarm.name,
      ownerName: targetFarm.ownerName,
      actorName,
      actorEmail,
    });
    if (updateError) {
      setError(sanitizeErrorMessage(updateError, 'Could not update farm status.'));
      setBusyAction('');
      return;
    }

    await loadWorkspace();
    setNotice(`Updated "${targetFarm.name}" to ${label}.`);
    setBusyAction('');
  }

  async function handleOwnerAccountAction(owner, nextStatus) {
    if (busyAction) return;
    setBusyAction(`owner-${owner.id}-${nextStatus}`);
    setError('');
    setNotice('');

    if (nextStatus === 'active') {
      const { data: approvalData, error: approveError } = await approveOwnerAccount(owner, {
        adminId: actorId,
        actorName,
        actorEmail,
      });
      if (approveError) {
        setError(sanitizeErrorMessage(approveError, 'Could not approve farm owner account.'));
        setBusyAction('');
        return;
      }

      await loadWorkspace();
      if (approvalData?.createdFarmId) {
        setSelectedFarmId(approvalData.createdFarmId);
      }
      setNotice(
        `Approved farm owner account for ${owner.fullName}. Their farm listing remains pending review.`
      );
      setBusyAction('');
      return;
    }

    const ownerFarm = farms.find((farm) => farm.ownerId === owner.id) || null;
    const { error: updateError } = await updateAccountStatus(owner.id, nextStatus, {
      recordApprovalAudit: true,
      farmId: ownerFarm?.id || null,
      farmName: ownerFarm?.name || '',
      ownerName: owner.fullName,
      adminId: actorId,
      actorName,
      actorEmail,
    });
    if (updateError) {
      setError(sanitizeErrorMessage(updateError, 'Could not update owner account status.'));
      setBusyAction('');
      return;
    }

    await loadWorkspace();
    setNotice(`Suspended farm owner account for ${owner.fullName}.`);
    setBusyAction('');
  }

  async function handleConfirmDestructiveAction() {
    if (!confirmAction || busyAction) return;
    const pending = confirmAction;
    setConfirmAction(null);
    if (pending.type === 'farm_suspend' && pending.farm) {
      await handleFarmStatusChange('suspended', 'Suspended', pending.farm);
    } else if (pending.type === 'owner_suspend' && pending.owner) {
      await handleOwnerAccountAction(pending.owner, 'suspended');
    }
  }

  return (
    <AdminLayout title="Farm approvals" crumb="Administration / Farm approvals">
      <section className="admin-intro">
        <div className="admin-intro__copy">
          <p className="admin-eyebrow">Administration / Farm approvals</p>
        </div>
        <div className="admin-actions">
          <button
            className="admin-button"
            type="button"
            disabled={loading}
            onClick={loadWorkspace}
          >
            <Icon name="history" />
            Refresh queue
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

      <section className="admin-metrics" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Pending farm listings</span>
            <Icon name="tractor" />
          </p>
          <p className="admin-metric__value">{pendingFarmsCount}</p>
          <p className="admin-metric__note">Pending, documents missing, or visit due</p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Pending owner accounts</span>
            <Icon name="shield" />
          </p>
          <p className="admin-metric__value">{pendingOwners.length}</p>
          <p className="admin-metric__note">Awaiting owner portal activation</p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Approved farms</span>
            <Icon name="check" />
          </p>
          <p className="admin-metric__value">{approvedFarmsCount}</p>
          <p className="admin-metric__note">Live in public discovery</p>
        </article>
      </section>

      <section className="admin-filters">
        <div className="admin-field">
          <label htmlFor="ap-search">Search farm or owner</label>
          <input
            id="ap-search"
            type="search"
            placeholder="Farm name, owner, city"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
        <div className="admin-field">
          <label htmlFor="ap-status">Status</label>
          <CustomSelect
            id="ap-status"
            value={statusFilter}
            options={STATUS_FILTER_OPTIONS}
            onChange={(value) => setStatusFilter(value)}
            ariaLabel="Filter farms by status"
          />
        </div>
        <div className="admin-field">
          <label htmlFor="ap-province">Province</label>
          <CustomSelect
            id="ap-province"
            value={provinceFilter}
            options={PROVINCE_FILTER_OPTIONS}
            searchable
            searchPlaceholder="Search province…"
            onChange={(value) => setProvinceFilter(value)}
            ariaLabel="Filter farms by province"
          />
        </div>
      </section>

      {loading ? (
        <p className="catalog-state" role="status">
          Loading farm registrations…
        </p>
      ) : (
        <>
          <section className="admin-grid">
            <div className="admin-panel">
              <div className="admin-panel__head">
                <h2 className="admin-panel__title">Farm listing queue</h2>
                <span className="admin-pill admin-pill--muted">{filteredFarms.length} farms</span>
              </div>

              {filteredFarms.length === 0 ? (
                <p className="admin-note">No farm listings match the current filters.</p>
              ) : (
                <div className="table-scroll">
                <div className="admin-table">
                  <div className="admin-table__head" style={FARM_COLUMNS}>
                    <span>Farm</span>
                    <span>Owner</span>
                    <span>City</span>
                    <span>Status</span>
                  </div>
                  {filteredFarms.map((farm) => (
                    <button
                      key={farm.id}
                      type="button"
                      className="admin-table__row"
                      style={{
                        ...FARM_COLUMNS,
                        border: 0,
                        background:
                          farm.id === selectedFarm?.id
                            ? 'var(--color-surface-subtle)'
                            : 'var(--color-surface)',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                      onClick={() => {
                        setSelectedFarmId(farm.id);
                        setNotice('');
                        setError('');
                      }}
                    >
                      <strong>{farm.name}</strong>
                      <span>{farm.ownerName}</span>
                      <span>{farm.city}</span>
                      <span
                        className={`status-pill status-pill--${
                          STATUS_TONES[farm.status] || 'pending'
                        } admin-pill admin-pill--${STATUS_TONES[farm.status] || 'pending'}`}
                      >
                        {STATUS_LABELS[farm.status] || farm.status}
                      </span>
                    </button>
                  ))}
                </div>
                </div>
              )}
            </div>

            <div className="admin-panel">
              {selectedFarm ? (
                <>
                  <div className="admin-panel__head">
                    <h2 className="admin-panel__title">Approval detail</h2>
                    <span
                      className={`status-pill status-pill--${
                        STATUS_TONES[selectedFarm.status] || 'pending'
                      } admin-pill admin-pill--${STATUS_TONES[selectedFarm.status] || 'pending'}`}
                    >
                      {STATUS_LABELS[selectedFarm.status] || selectedFarm.status}
                    </span>
                  </div>

                  <div>
                    <strong>{selectedFarm.name}</strong>
                    <p className="admin-note">
                      {selectedFarm.ownerName} ({selectedFarm.ownerEmail || 'no email'})
                    </p>
                    <p className="admin-note">
                      {selectedFarm.city} &middot; {selectedFarm.province}
                    </p>
                    <p className="admin-note">{selectedFarm.address}</p>
                    <p className="admin-note">
                      Submitted {formatDate(selectedFarm.createdAt)}
                      {selectedFarm.approvedAt
                        ? ` · Approved ${formatDate(selectedFarm.approvedAt)}`
                        : ''}
                    </p>
                    <p className="admin-note">
                      {selectedFarm.experienceCount}{' '}
                      {selectedFarm.experienceCount === 1 ? 'experience' : 'experiences'} listed
                    </p>
                    {selectedFarm.intro && <p className="admin-note">{selectedFarm.intro}</p>}
                  </div>

                  <div className="admin-docs-section">
                    <div className="admin-panel__head">
                      <strong>Verification documents</strong>
                      <span className="admin-pill admin-pill--muted">
                        {docsLoading ? 'Checking…' : `${documents.length} file${documents.length === 1 ? '' : 's'}`}
                      </span>
                    </div>

                    {docsError && (
                      <p className="form-message is-error" role="alert">
                        {docsError}
                      </p>
                    )}

                    {docsLoading ? (
                      <p className="admin-note">Loading submitted documents…</p>
                    ) : documents.length === 0 ? (
                      <p className="admin-note">
                        No verification files uploaded to private storage yet for this farm.
                      </p>
                    ) : (
                      <div className="admin-list">
                        {documents.map((doc) => (
                          <div key={doc.path} className="admin-list__row admin-doc-row">
                            <div>
                              <strong>{doc.label}</strong>
                              <small>
                                {doc.name}
                                {doc.size ? ` · ${formatFileSize(doc.size)}` : ''}
                              </small>
                            </div>
                            <div className="admin-actions">
                              <button
                                className="admin-button"
                                type="button"
                                disabled={busyDocPath === doc.path}
                                onClick={() => handleViewDocument(doc)}
                              >
                                {busyDocPath === doc.path ? 'Opening…' : 'View'}
                              </button>
                              <button
                                className="admin-button"
                                type="button"
                                disabled={busyDocPath === doc.path}
                                onClick={() => handleDownloadDocument(doc)}
                              >
                                <Icon name="download" />
                                Download
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {previewDoc && (
                      <div className="admin-doc-preview">
                        <div className="admin-doc-preview__head">
                          <strong className="admin-doc-preview__title">
                            {previewDoc.label}: {previewDoc.name}
                          </strong>
                          <div className="admin-doc-preview__actions">
                            <a
                              className="admin-button admin-doc-preview__btn"
                              href={previewDoc.signedUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Open in new tab
                            </a>
                            <button
                              className="admin-button admin-doc-preview__btn"
                              type="button"
                              onClick={() => setPreviewDoc(null)}
                            >
                              Close
                            </button>
                          </div>
                        </div>
                        {previewDoc.isImage ? (
                          <img
                            className="admin-doc-preview__img"
                            src={previewDoc.signedUrl}
                            alt={`${previewDoc.label} (${previewDoc.name})`}
                          />
                        ) : (
                          <p className="admin-note">
                            Signed link active for 1 hour. Use “Open in new tab” if your browser
                            blocked the popup.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="admin-field">
                    <label htmlFor="ap-note">Decision or reviewer note</label>
                    <textarea
                      id="ap-note"
                      rows="3"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      placeholder="Optional note saved to rejection_note"
                      disabled={Boolean(busyAction)}
                    />
                  </div>

                  <div className="admin-actions">
                    {selectedFarm.status === 'approved' ? (
                      <button
                        className="admin-button admin-button--approved"
                        type="button"
                        disabled
                      >
                        <Icon name="check" />
                        Approved
                      </button>
                    ) : (
                      <button
                        className="admin-button admin-button--primary"
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={handleApproveFarm}
                      >
                        <Icon name="check" />
                        {busyAction === 'approve' ? 'Approving…' : 'Approve farm'}
                      </button>
                    )}
                    <button
                      className="admin-button"
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        handleFarmStatusChange('documents_missing', 'Documents missing')
                      }
                    >
                      Request documents
                    </button>
                    <button
                      className="admin-button"
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleFarmStatusChange('visit_due', 'Site visit due')}
                    >
                      Mark visit due
                    </button>
                    <button
                      className="admin-button admin-button--destructive"
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() =>
                        setConfirmAction({ type: 'farm_suspend', farm: selectedFarm })
                      }
                    >
                      Suspend / reject
                    </button>
                  </div>

                  <div className="admin-subsection admin-approval-history">
                    <div className="admin-panel__head">
                      <h3 className="admin-panel__title">Approval history for this farm</h3>
                      <span className="admin-pill admin-pill--muted">
                        {selectedFarmLogs.length}{' '}
                        {selectedFarmLogs.length === 1 ? 'action' : 'actions'}
                      </span>
                    </div>

                    {selectedFarmLogs.length === 0 ? (
                      <p className="admin-note">
                        No verification actions recorded yet for {selectedFarm.name}. Decisions made
                        above will appear here with timestamps.
                      </p>
                    ) : (
                      <ol className="admin-audit-timeline">
                        {selectedFarmLogs.map((entry) => (
                          <li key={entry.id} className="admin-audit-timeline__item">
                            <span
                              className={`admin-audit-timeline__dot admin-audit-timeline__dot--${
                                entry.tone || 'pending'
                              }`}
                              aria-hidden="true"
                            />
                            <div className="admin-audit-timeline__body">
                              <div className="admin-audit-timeline__head">
                                <span
                                  className={`status-pill status-pill--${
                                    entry.tone || 'pending'
                                  } admin-pill admin-pill--${entry.tone || 'pending'}`}
                                >
                                  {entry.action}
                                </span>
                                <time
                                  className="admin-audit-timeline__time"
                                  dateTime={entry.createdAt}
                                >
                                  {formatDateTime(entry.createdAt)}
                                </time>
                              </div>
                              <p className="admin-note admin-audit-timeline__actor">
                                By <strong>{entry.actorName}</strong>
                                {entry.actorEmail ? ` (${entry.actorEmail})` : ''}
                              </p>
                              {entry.reviewerNote && (
                                <p className="admin-audit-timeline__note">{entry.reviewerNote}</p>
                              )}
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </>
              ) : (
                <p className="admin-note">Select a farm listing from the queue to review it.</p>
              )}
            </div>
          </section>

          <section className="admin-panel">
            <div className="admin-panel__head">
              <h2 className="admin-panel__title">Pending farm owner accounts</h2>
              <span className="status-pill status-pill--pending admin-pill admin-pill--pending">
                {pendingOwners.length} pending
              </span>
            </div>

            {pendingOwners.length === 0 ? (
              <p className="admin-note">No farm owner accounts are waiting for approval.</p>
            ) : (
              <div className="table-scroll">
                <div className="admin-table">
                  <div className="admin-table__head" style={OWNER_COLUMNS}>
                    <span>Owner</span>
                    <span>Email</span>
                    <span>Signed up</span>
                    <span>Action</span>
                  </div>
                  {pendingOwners.map((owner) => {
                    const ownerFarm = farms.find((farm) => farm.ownerId === owner.id) || null;
                    return (
                      <div key={owner.id} className="admin-table__row" style={OWNER_COLUMNS}>
                        <div>
                          <strong>{owner.fullName}</strong>
                          <p className="admin-note">
                            {ownerFarm
                              ? `Farm: ${ownerFarm.name} (${STATUS_LABELS[ownerFarm.status] || ownerFarm.status})`
                              : 'No farm listing yet · Approve activates owner & creates pending farm'}
                          </p>
                        </div>
                        <span>{owner.email}</span>
                        <span>{formatDate(owner.createdAt)}</span>
                        <div className="admin-actions">
                          <button
                            className="admin-button admin-button--primary"
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() => handleOwnerAccountAction(owner, 'active')}
                          >
                            Approve
                          </button>
                          <button
                            className="admin-button admin-button--destructive"
                            type="button"
                            disabled={Boolean(busyAction)}
                            onClick={() =>
                              setConfirmAction({ type: 'owner_suspend', owner })
                            }
                          >
                            Suspend
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          <section className="admin-panel" aria-labelledby="ap-audit-log-heading">
            <div className="admin-panel__head">
              <h2 id="ap-audit-log-heading" className="admin-panel__title">
                Recent approval audit log
              </h2>
              <span className="admin-pill admin-pill--muted">
                {approvalLogs.length} {approvalLogs.length === 1 ? 'entry' : 'entries'}
              </span>
            </div>

            {approvalLogs.length === 0 ? (
              <p className="admin-note">
                Verification decisions across farm listings and owner accounts will appear here with
                reviewer notes and timestamps.
              </p>
            ) : (
              <div className="table-scroll">
                <div className="admin-table">
                  <div className="admin-table__head" style={AUDIT_COLUMNS}>
                    <span>Farm / owner</span>
                    <span>Decision</span>
                    <span>Reviewer note</span>
                    <span>Reviewed by</span>
                    <span>Timestamp</span>
                  </div>
                  {approvalLogs.slice(0, 25).map((entry) => (
                    <div key={entry.id} className="admin-table__row" style={AUDIT_COLUMNS}>
                      <div>
                        <strong>{entry.farmName || entry.ownerName || 'Farm registration'}</strong>
                        {entry.farmName && entry.ownerName && (
                          <p className="admin-note">Owner: {entry.ownerName}</p>
                        )}
                        {entry.farmId && (
                          <button
                            type="button"
                            className="admin-table__action"
                            onClick={() => {
                              setSelectedFarmId(entry.farmId);
                              setNotice('');
                              setError('');
                            }}
                          >
                            Inspect farm
                          </button>
                        )}
                      </div>
                      <span
                        className={`status-pill status-pill--${
                          entry.tone || 'pending'
                        } admin-pill admin-pill--${entry.tone || 'pending'}`}
                      >
                        {entry.action}
                      </span>
                      <span className="admin-audit-note-cell">
                        {entry.reviewerNote || '—'}
                      </span>
                      <div>
                        <strong>{entry.actorName}</strong>
                        {entry.actorEmail && <p className="admin-note">{entry.actorEmail}</p>}
                      </div>
                      <time dateTime={entry.createdAt}>{formatDateTime(entry.createdAt)}</time>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={
          confirmAction?.type === 'farm_suspend'
            ? 'Suspend or reject farm listing?'
            : 'Suspend farm owner account?'
        }
        description={
          confirmAction?.type === 'farm_suspend' && confirmAction.farm
            ? `Suspending "${confirmAction.farm.name}" will immediately remove it from the public Explore catalog and log the decision in the approval audit trail.`
            : confirmAction?.type === 'owner_suspend' && confirmAction.owner
              ? `Suspending ${confirmAction.owner.fullName} (${confirmAction.owner.email}) will block their owner portal access until reactivated by an administrator.`
              : ''
        }
        confirmLabel={
          confirmAction?.type === 'farm_suspend' ? 'Suspend / reject farm' : 'Suspend owner'
        }
        cancelLabel="Cancel"
        destructive
        busy={Boolean(busyAction)}
        onCancel={() => setConfirmAction(null)}
        onConfirm={handleConfirmDestructiveAction}
      />
    </AdminLayout>
  );
}
