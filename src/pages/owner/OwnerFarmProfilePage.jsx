import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import Icon from '../../components/Icon.jsx';
import CustomSelect from '../../components/CustomSelect.jsx';
import { CustomTimePicker } from '../../components/CustomPickers.jsx';
import MapPinPicker from '../../components/MapPinPicker.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { PHILIPPINE_PROVINCES } from '../../data/philippines.js';
import { isValidPhotoUrl } from '../../lib/catalog.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';
import {
  buildDefaultOpeningDays,
  fetchOwnerWorkspace,
  getVerificationDocumentUrl,
  removeVerificationDocument,
  saveOwnerFarm,
  uploadVerificationDocument,
} from '../../lib/owner.js';
import {
  fetchFarmVerificationMetadata,
  formatFileSize,
  listSubmittedFarmDocuments,
  normalizeDocumentCategory,
  validateDocumentFile,
} from '../../lib/storage.js';
import { handleImageFallbackError, resolveFarmPhoto } from '../../lib/media.js';

const EMPTY_FORM = {
  name: '',
  intro: '',
  city: '',
  province: 'Batangas',
  address: '',
  pin: '',
  mainPhotoUrl: '',
};

const FARM_STATUS_LABELS = {
  approved: 'Approved',
  pending: 'Pending administrator review',
  documents_missing: 'Documents missing',
  visit_due: 'Site visit due',
  suspended: 'Suspended',
};

function formatDate(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-PH', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function OwnerFarmProfilePage() {
  const { account } = useAuth();
  const location = useLocation();
  const [farm, setFarm] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [openingDays, setOpeningDays] = useState(() => buildDefaultOpeningDays([]));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const [submittedDocs, setSubmittedDocs] = useState([]);
  const [docsLoading, setDocsLoading] = useState(false);
  const [uploadingDocType, setUploadingDocType] = useState('');
  const [viewingDocPath, setViewingDocPath] = useState('');
  const [removingDocPath, setRemovingDocPath] = useState('');
  const [docError, setDocError] = useState('');
  const [docNotice, setDocNotice] = useState('');
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const hydrate = useCallback((workspaceData) => {
    const loadedFarm = workspaceData?.farm || null;
    setFarm(loadedFarm);
    if (loadedFarm) {
      setForm({
        name: loadedFarm.name || '',
        intro: loadedFarm.intro || '',
        city: loadedFarm.city || '',
        province: loadedFarm.province || 'Batangas',
        address: loadedFarm.address || '',
        pin: loadedFarm.pin || '',
        mainPhotoUrl: resolveFarmPhoto({
          name: loadedFarm.name,
          id: loadedFarm.id,
          mainPhotoUrl: loadedFarm.mainPhotoUrl,
        }),
      });
    } else {
      setForm(EMPTY_FORM);
    }
    setOpeningDays(workspaceData?.openingDays || buildDefaultOpeningDays([]));
  }, []);

  const loadFarmDocuments = useCallback(async (targetFarmId, ownerId) => {
    if (!targetFarmId && !ownerId) {
      setSubmittedDocs([]);
      return;
    }
    setDocsLoading(true);
    setDocError('');
    const storedDocuments = await fetchFarmVerificationMetadata(targetFarmId);
    const { data, error } = await listSubmittedFarmDocuments({
      ownerId,
      farmId: targetFarmId,
      storedDocuments,
    });
    if (!isMountedRef.current) return;
    if (error) {
      setDocError(sanitizeErrorMessage(error, 'Could not load uploaded verification documents.'));
      setSubmittedDocs([]);
    } else {
      const withSignedUrls = await Promise.all(
        (data || []).map(async (doc) => {
          if (doc.signedUrl) return doc;
          const { data: urlData } = await getVerificationDocumentUrl(doc);
          return {
            ...doc,
            signedUrl: urlData?.signedUrl || '',
          };
        })
      );
      if (!isMountedRef.current) return;
      setSubmittedDocs(withSignedUrls);
      window.dispatchEvent(new CustomEvent('agrivisit:farm-docs-updated'));
    }
    setDocsLoading(false);
  }, []);

  const loadFarmProfile = useCallback(async () => {
    if (!account?.id) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await fetchOwnerWorkspace(account.id);
    if (!isMountedRef.current) return;
    if (error) {
      setLoadError(sanitizeErrorMessage(error, 'We could not load your farm profile right now.'));
      setLoading(false);
      return;
    }
    hydrate(data);
    setLoading(false);
  }, [account?.id, hydrate]);

  useEffect(() => {
    let active = true;

    async function run() {
      if (!account?.id) return;
      setLoading(true);
      setLoadError('');
      const { data, error } = await fetchOwnerWorkspace(account.id);
      if (!active) return;
      if (error) {
        setLoadError(sanitizeErrorMessage(error, 'We could not load your farm profile right now.'));
        setLoading(false);
        return;
      }
      hydrate(data);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [account?.id, hydrate]);

  useEffect(() => {
    if (!account?.id || !farm?.id) {
      setSubmittedDocs([]);
      return;
    }
    loadFarmDocuments(farm.id, account.id);
  }, [account?.id, farm?.id, loadFarmDocuments]);

  useEffect(() => {
    if (loading || location.hash !== '#verification') return;
    const target = document.getElementById('verification');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [loading, location.hash]);

  const hasBusinessPermit = submittedDocs.some(
    (doc) => normalizeDocumentCategory(doc) === 'business_permit'
  );
  const hasOwnerId = submittedDocs.some(
    (doc) => normalizeDocumentCategory(doc) === 'owner_id'
  );

  async function handleDocumentUpload(docType, event) {
    const file = event.target.files?.[0] || null;
    event.target.value = '';
    if (!file || !account?.id || !farm?.id || uploadingDocType) return;

    setDocError('');
    setDocNotice('');

    const category = normalizeDocumentCategory(docType);
    if (
      (category === 'business_permit' && hasBusinessPermit) ||
      (category === 'owner_id' && hasOwnerId)
    ) {
      setDocError(
        'Only 1 file is allowed per document type. Remove the existing file before uploading a new one.'
      );
      return;
    }

    const check = validateDocumentFile(file);
    if (!check.valid) {
      setDocError(check.error);
      return;
    }

    setUploadingDocType(docType);
    const { data: uploadedDoc, error: uploadError } = await uploadVerificationDocument({
      file,
      farmId: farm.id,
      ownerId: account.id,
      docType,
    });
    if (!isMountedRef.current) return;
    if (uploadError) {
      setDocError(sanitizeErrorMessage(uploadError, 'Could not upload verification document.'));
      if (uploadedDoc) {
        await loadFarmDocuments(farm.id, account.id);
      }
      if (isMountedRef.current) setUploadingDocType('');
      return;
    }

    await loadFarmDocuments(farm.id, account.id);
    if (!isMountedRef.current) return;
    setDocNotice(`Uploaded ${uploadedDoc.label || file.name} for administrator review.`);
    setUploadingDocType('');
  }

  async function handleViewDocument(doc) {
    if (!doc?.path || viewingDocPath || removingDocPath) return;
    setDocError('');
    setViewingDocPath(doc.path);

    const { data, error } = await getVerificationDocumentUrl(doc);
    if (!isMountedRef.current) return;
    setViewingDocPath('');

    if (error || !data?.signedUrl) {
      setDocError(
        sanitizeErrorMessage(error, 'Could not open this verification document right now.')
      );
      return;
    }

    setSubmittedDocs((current) =>
      current.map((item) =>
        item.path === doc.path ? { ...item, signedUrl: data.signedUrl } : item
      )
    );
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  }

  async function handleRemoveDocument(doc) {
    if (!farm?.id || !doc?.path || removingDocPath) return;
    setDocError('');
    setDocNotice('');
    setRemovingDocPath(doc.path);

    const { error: removeError } = await removeVerificationDocument(farm.id, doc, {
      ownerId: account?.id,
    });

    if (!isMountedRef.current) return;

    if (removeError) {
      setDocError(sanitizeErrorMessage(removeError, 'Could not remove verification document.'));
      setRemovingDocPath('');
      return;
    }

    setSubmittedDocs((current) => current.filter((item) => item.path !== doc.path));
    setDocNotice(`Removed ${doc.name || doc.label || 'document'} from verification documents.`);
    setRemovingDocPath('');
  }

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setSaveNotice('');
    setSaveError('');
  }

  function updateOpeningDay(weekday, patch) {
    setOpeningDays((days) =>
      days.map((day) => {
        if (day.weekday !== weekday) return day;
        const next = { ...day, ...patch };
        if (next.isClosed) {
          next.opensAt = '';
          next.closesAt = '';
        } else {
          if (!next.opensAt) next.opensAt = '08:00';
          if (!next.closesAt) next.closesAt = '17:00';
        }
        return next;
      })
    );
    setSaveNotice('');
    setSaveError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!account?.id || saving) return;

    setSaveError('');
    setSaveNotice('');

    if (!form.name.trim() || !form.intro.trim() || !form.city.trim() || !form.address.trim()) {
      setSaveError('Please fill in your farm name, introduction, city/municipality, and full address.');
      return;
    }

    if (form.mainPhotoUrl.trim() && !isValidPhotoUrl(form.mainPhotoUrl.trim())) {
      setSaveError('Farm photo URL must be a valid https:// link or site image path.');
      return;
    }

    setSaving(true);
    const isNew = !farm?.id;
    const { data, error } = await saveOwnerFarm(
      account.id,
      {
        id: farm?.id,
        ...form,
      },
      openingDays
    );

    if (!isMountedRef.current) return;

    if (error) {
      setSaveError(
        sanitizeErrorMessage(error, 'Could not save your farm profile. Please try again.')
      );
      setSaving(false);
      return;
    }

    const updatedFarm = data.farm;
    setFarm({
      id: updatedFarm.id,
      ownerId: updatedFarm.owner_id,
      name: updatedFarm.name,
      intro: updatedFarm.intro || '',
      city: updatedFarm.city || '',
      province: updatedFarm.province || 'Batangas',
      address: updatedFarm.address || '',
      pin: updatedFarm.pin || '',
      mainPhotoUrl: resolveFarmPhoto({
        name: updatedFarm.name,
        id: updatedFarm.id,
        mainPhotoUrl: updatedFarm.main_photo_url,
      }),
      status: updatedFarm.status,
      rejectionNote: updatedFarm.rejection_note || '',
      approvedAt: updatedFarm.approved_at,
      approvedBy: updatedFarm.approved_by,
      createdAt: updatedFarm.created_at,
    });
    if (data.openingDays?.length) {
      setOpeningDays(data.openingDays);
    }

    setSaveNotice(
      isNew
        ? 'Farm profile submitted for administrator review. You can now draft experiences while awaiting approval.'
        : 'Farm profile and opening hours saved.'
    );
    setSaving(false);
  }

  return (
    <OwnerLayout title="Farm profile">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">Farm profile</h1>
        </div>
        <button
          className="button button--primary"
          type="submit"
          form="farm-profile-form"
          disabled={loading || saving}
        >
          {saving ? 'Saving…' : farm ? 'Save changes' : 'Submit farm profile'}
        </button>
      </div>

      {loadError && (
        <div className="auth-alert auth-alert--error" role="alert">
          <span>{loadError}</span>
          <div className="auth-alert__actions">
            <button className="auth-alert__action" type="button" onClick={loadFarmProfile}>
              Try again
            </button>
          </div>
        </div>
      )}

      {saveError && (
        <div className="auth-alert auth-alert--error" role="alert">
          <span>{saveError}</span>
        </div>
      )}

      {saveNotice && (
        <div className="auth-alert auth-alert--success" role="status">
          <span>{saveNotice}</span>
        </div>
      )}

      {loading ? (
        <p className="catalog-state" role="status">
          Loading farm profile…
        </p>
      ) : (
        <form
          className="console-form owner-profile-workspace"
          id="farm-profile-form"
          onSubmit={handleSubmit}
          noValidate
        >
          <div className="owner-profile-main">
            {!farm && (
              <div className="auth-alert auth-alert--warning" role="status">
                <strong>New farm listing</strong>
                <span>
                  Complete the details below to submit your farm for administrator verification.
                </span>
              </div>
            )}

            <div className="console-card">
              <h2 className="console-card__title">About the farm</h2>
              <div className="form-field">
                <label className="form-field__label" htmlFor="fp-name">
                  Farm name
                </label>
                <div className="input">
                  <input
                    className="input__control"
                    id="fp-name"
                    type="text"
                    placeholder="e.g., Hiraya Family Farm"
                    value={form.name}
                    onChange={(event) => updateField('name', event.target.value)}
                    disabled={saving}
                    required
                  />
                </div>
              </div>
              <div className="form-field">
                <label className="form-field__label" htmlFor="fp-intro">
                  Farm introduction
                </label>
                <div className="input">
                  <input
                    className="input__control"
                    id="fp-intro"
                    type="text"
                    placeholder="Briefly describe your crops, terrain, and visitor experience"
                    value={form.intro}
                    onChange={(event) => updateField('intro', event.target.value)}
                    disabled={saving}
                    required
                  />
                </div>
              </div>
              <div className="form-row">
                <div className="form-field">
                  <label className="form-field__label" htmlFor="fp-city">
                    City / municipality
                  </label>
                  <div className="input">
                    <input
                      className="input__control"
                      id="fp-city"
                      type="text"
                      placeholder="e.g., Lipa, Batangas"
                      value={form.city}
                      onChange={(event) => updateField('city', event.target.value)}
                      disabled={saving}
                      required
                    />
                  </div>
                </div>
                <div className="form-field">
                  <label className="form-field__label" htmlFor="fp-province">
                    Province
                  </label>
                  <CustomSelect
                    id="fp-province"
                    name="province"
                    value={form.province}
                    options={PHILIPPINE_PROVINCES.map((province) => ({
                      value: province,
                      label: province,
                    }))}
                    onChange={(nextProvince) => updateField('province', nextProvince)}
                    disabled={saving}
                    searchable
                    searchPlaceholder="Search province..."
                    ariaLabel="Province"
                  />
                </div>
              </div>
              <div className="form-field">
                <label className="form-field__label" htmlFor="fp-address">
                  Street / barangay address
                </label>
                <div className="input">
                  <input
                    className="input__control"
                    id="fp-address"
                    type="text"
                    placeholder="Sitio, Barangay, City"
                    value={form.address}
                    onChange={(event) => updateField('address', event.target.value)}
                    disabled={saving}
                    required
                  />
                </div>
              </div>
              <div className="form-field">
                <label className="form-field__label" htmlFor="fp-pin">
                  Map pin coordinates
                </label>
                <div className="input">
                  <input
                    className="input__control"
                    id="fp-pin"
                    type="text"
                    placeholder="13.9411° N, 121.1639° E"
                    value={form.pin}
                    onChange={(event) => updateField('pin', event.target.value)}
                    disabled={saving}
                  />
                  <Icon name="pin" className="input__icon" />
                </div>
                <MapPinPicker
                  value={form.pin}
                  province={form.province}
                  onChange={(nextPin) => updateField('pin', nextPin)}
                  disabled={saving}
                />
              </div>
            </div>

            <div className="console-card">
              <h2 className="console-card__title">Opening days</h2>
              <ul className="day-list">
                {openingDays.map((day) => (
                  <li key={day.weekday} className={day.isClosed ? 'is-closed' : ''}>
                    <span className="day-list__day">{day.dayName}</span>
                    {day.isClosed ? (
                      <span className="day-list__hours day-list__hours--closed">Closed</span>
                    ) : (
                      <div className="day-list__hours">
                        <CustomTimePicker
                          id={`day-open-${day.weekday}`}
                          variant="compact"
                          stepMinutes={30}
                          ariaLabel={`${day.dayName} opening time`}
                          value={day.opensAt}
                          onChange={(nextTime) =>
                            updateOpeningDay(day.weekday, { opensAt: nextTime })
                          }
                          disabled={saving}
                        />
                        <span className="day-list__separator" aria-hidden="true">
                          –
                        </span>
                        <CustomTimePicker
                          id={`day-close-${day.weekday}`}
                          variant="compact"
                          align="right"
                          stepMinutes={30}
                          ariaLabel={`${day.dayName} closing time`}
                          value={day.closesAt}
                          onChange={(nextTime) =>
                            updateOpeningDay(day.weekday, { closesAt: nextTime })
                          }
                          disabled={saving}
                        />
                      </div>
                    )}
                    <button
                      className="link-button day-list__toggle"
                      type="button"
                      disabled={saving}
                      onClick={() => updateOpeningDay(day.weekday, { isClosed: !day.isClosed })}
                    >
                      {day.isClosed ? 'Set open' : 'Mark closed'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div id="verification" className="console-card">
              <h2 className="console-card__title">Verification</h2>
              {farm ? (
                <>
                  <p className="console-card__text">
                    Current status:{' '}
                    <strong>{FARM_STATUS_LABELS[farm.status] || farm.status}</strong>
                    {farm.approvedAt ? ` · Approved on ${formatDate(farm.approvedAt)}.` : '.'}
                  </p>
                  {farm.rejectionNote && (
                    <p className="console-card__text">Reviewer note: {farm.rejectionNote}</p>
                  )}

                  {docError && (
                    <div className="auth-alert auth-alert--error" role="alert">
                      <span>{docError}</span>
                    </div>
                  )}

                  {docNotice && (
                    <div className="auth-alert auth-alert--success" role="status">
                      <span>{docNotice}</span>
                    </div>
                  )}

                  <p className="console-card__text">
                    Verification documents:{' '}
                    <strong>
                      {docsLoading
                        ? 'Checking…'
                        : `${submittedDocs.length} file${submittedDocs.length === 1 ? '' : 's'} uploaded`}
                    </strong>
                  </p>

                  {!docsLoading && submittedDocs.length > 0 && (
                    <ul className="owner-doc-list">
                      {submittedDocs.map((doc) => {
                        const isRemoving = removingDocPath === doc.path;
                        const isViewing = viewingDocPath === doc.path;
                        const isBusy = isRemoving || isViewing || Boolean(removingDocPath);
                        return (
                          <li key={doc.path} className="owner-doc-row">
                            <div className="owner-doc-row__info">
                              <strong className="owner-doc-row__label">{doc.label}</strong>
                              <span className="owner-doc-row__meta">
                                {doc.name}
                                {doc.size ? ` · ${formatFileSize(doc.size)}` : ''}
                              </span>
                            </div>
                            <div className="owner-doc-row__actions">
                              {doc.signedUrl && !isBusy ? (
                                <a
                                  className="button button--ghost owner-doc-action"
                                  href={doc.signedUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  View
                                </a>
                              ) : (
                                <button
                                  className="button button--ghost owner-doc-action"
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleViewDocument(doc)}
                                >
                                  {isViewing ? 'Opening…' : 'View'}
                                </button>
                              )}
                              <button
                                className="button button--ghost owner-doc-action owner-doc-action--danger"
                                type="button"
                                disabled={Boolean(removingDocPath) || isViewing || Boolean(uploadingDocType)}
                                onClick={() => handleRemoveDocument(doc)}
                              >
                                {isRemoving ? 'Removing…' : 'Remove'}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <div className="form-row">
                    <div className="form-field">
                      <label className="form-field__label" htmlFor="fp-doc-permit">
                        {uploadingDocType === 'business-permit'
                          ? 'Uploading business permit…'
                          : 'Upload business permit'}
                      </label>
                      <input
                        id="fp-doc-permit"
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                        disabled={docsLoading || hasBusinessPermit || Boolean(uploadingDocType) || saving}
                        onChange={(event) => handleDocumentUpload('business-permit', event)}
                      />
                      {hasBusinessPermit && (
                        <p className="form-hint owner-doc-limit-note" role="status">
                          Business permit uploaded (1/1) — remove the existing file above to replace
                          it.
                        </p>
                      )}
                    </div>
                    <div className="form-field">
                      <label className="form-field__label" htmlFor="fp-doc-owner-id">
                        {uploadingDocType === 'owner-id'
                          ? 'Uploading owner ID…'
                          : 'Upload owner ID'}
                      </label>
                      <input
                        id="fp-doc-owner-id"
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp"
                        disabled={docsLoading || hasOwnerId || Boolean(uploadingDocType) || saving}
                        onChange={(event) => handleDocumentUpload('owner-id', event)}
                      />
                      {hasOwnerId && (
                        <p className="form-hint owner-doc-limit-note" role="status">
                          Owner ID uploaded (1/1) — remove the existing file above to replace it.
                        </p>
                      )}
                    </div>
                  </div>
                  <p className="form-hint">
                    Upload PDF, JPG, PNG, or WebP files (max 10 MB). Uploaded files appear directly
                    in Administrator Farm approvals.
                  </p>
                </>
              ) : (
                <p className="console-card__text">
                  Once submitted, your farm listing enters administrator review before appearing in
                  the public catalog.
                </p>
              )}
            </div>
          </div>

          <aside className="owner-profile-side">
            <section className="console-card">
              <h2 className="console-card__title">Farm photos</h2>
              <div className="farm-photo-gallery">
                <div className="farm-photo-preview">
                  <img
                    src={form.mainPhotoUrl || resolveFarmPhoto({ name: form.name })}
                    alt={form.name ? `${form.name} main photo` : 'Farm main photo preview'}
                    onError={handleImageFallbackError}
                  />
                  <span>Main photo</span>
                </div>
              </div>
              <div className="form-field">
                <label className="form-field__label" htmlFor="fp-photo">
                  Main photo URL
                </label>
                <div className="input">
                  <input
                    className="input__control"
                    id="fp-photo"
                    type="text"
                    placeholder="https://images.unsplash.com/..."
                    value={form.mainPhotoUrl}
                    onChange={(event) => updateField('mainPhotoUrl', event.target.value)}
                    disabled={saving}
                  />
                </div>
              </div>
              <p className="form-hint">
                This photo appears as your search thumbnail and farm detail banner.
              </p>
            </section>

            <section className="console-card">
              <h2 className="console-card__title">Location map pin</h2>
              <div className="farm-map-preview">
                <Icon name="pin" />
                <span>{form.city || form.province}</span>
                <small>{form.pin || 'Add coordinates to refine map placement'}</small>
              </div>
            </section>
          </aside>
        </form>
      )}
    </OwnerLayout>
  );
}
