import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Loader2, Minus, Plus, Trash2, X } from 'lucide-react';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import CustomSelect from '../../components/CustomSelect.jsx';
import { CustomDatePicker, CustomTimePicker } from '../../components/CustomPickers.jsx';
import { AviEmblem } from '../../components/AviOwnerDrawer.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPeso, isValidPhotoUrl, toIsoDateString } from '../../lib/catalog.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';
import {
  deleteExperienceSlot,
  fetchOwnerWorkspace,
  saveExperienceSlot,
  saveOwnerExperience,
  toggleSlotOpen,
} from '../../lib/owner.js';
import {
  formatFileSize,
  uploadExperiencePhoto,
  validateImageFile,
} from '../../lib/storage.js';
import { draftExperienceListing } from '../../services/aviService.js';
import {
  FALLBACK_EXPERIENCE_PHOTO,
  handleImageFallbackError,
  resolveExperiencePhoto,
} from '../../lib/media.js';

const EMPTY_DRAFT = {
  id: null,
  name: '',
  categoryId: '',
  durationMinutes: '90',
  pricePerGuest: '',
  maxGuests: '12',
  photoUrl: '',
  status: 'draft',
  description: '',
};

const EMPTY_SLOT_FORM = {
  slotDate: '',
  startsAt: '09:00',
  endsAt: '11:00',
  capacity: '12',
};

function parseDurationToMinutes(rawDuration) {
  if (typeof rawDuration === 'number' && !Number.isNaN(rawDuration)) {
    return Math.max(15, Math.round(rawDuration));
  }
  const text = String(rawDuration || '').toLowerCase();
  const numMatch = text.match(/(\d+(?:\.\d+)?)/);
  if (!numMatch) return 90;
  const value = Number.parseFloat(numMatch[1]);
  if (text.includes('hr') || text.includes('hour')) {
    return Math.max(15, Math.round(value * 60));
  }
  return Math.max(15, Math.round(value));
}

export default function OwnerExperiencesPage() {
  const { account } = useAuth();
  const [farm, setFarm] = useState(null);
  const [categories, setCategories] = useState([]);
  const [experiences, setExperiences] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [keywords, setKeywords] = useState('');
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [drafting, setDrafting] = useState(false);
  const [draftNotice, setDraftNotice] = useState('');
  const [savingExperience, setSavingExperience] = useState(false);
  const [togglingExpId, setTogglingExpId] = useState(null);

  const [slotForm, setSlotForm] = useState(EMPTY_SLOT_FORM);
  const [slotCapacities, setSlotCapacities] = useState({});
  const [savingSlot, setSavingSlot] = useState(false);
  const [busySlotId, setBusySlotId] = useState(null);

  const [actionNotice, setActionNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const slotsPanelRef = useRef(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (photoPreview) URL.revokeObjectURL(photoPreview);
    };
  }, [photoPreview]);

  const loadWorkspace = useCallback(async () => {
    if (!account?.id) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await fetchOwnerWorkspace(account.id);
    if (!isMountedRef.current) return;
    if (error) {
      setLoadError(sanitizeErrorMessage(error, 'We could not load your experiences right now.'));
      setLoading(false);
      return;
    }

    setFarm(data.farm);
    setCategories(data.categories || []);
    setExperiences(data.experiences || []);
    setSelectedId((current) => {
      if (current && data.experiences.some((item) => item.id === current)) return current;
      return data.experiences[0]?.id || null;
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
        setLoadError(sanitizeErrorMessage(error, 'We could not load your experiences right now.'));
        setLoading(false);
        return;
      }

      setFarm(data.farm);
      setCategories(data.categories || []);
      setExperiences(data.experiences || []);
      setSelectedId((current) => {
        if (current && data.experiences.some((item) => item.id === current)) return current;
        return data.experiences[0]?.id || null;
      });
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [account?.id]);

  const selected = experiences.find((experience) => experience.id === selectedId) || experiences[0] || null;

  useEffect(() => {
    if (!selected) return;
    setSlotForm((current) => ({
      ...current,
      capacity: String(selected.maxGuests || 12),
    }));
    const nextCapacities = {};
    selected.slots.forEach((slot) => {
      nextCapacities[slot.id] = String(slot.capacity);
    });
    setSlotCapacities(nextCapacities);
  }, [selected]);

  useEffect(() => {
    if (!createOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setCreateOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [createOpen]);

  function openCreateModal() {
    setDraft({
      ...EMPTY_DRAFT,
      categoryId: categories[0]?.id || '',
      photoUrl: resolveExperiencePhoto({
        name: farm?.name ? `${farm.name}-new-${experiences.length + 1}` : `new-experience-${experiences.length + 1}`,
      }),
    });
    setPhotoFile(null);
    setPhotoPreview('');
    setPhotoError('');
    setKeywords('');
    setDraftNotice('');
    setActionError('');
    setCreateOpen(true);
  }

  function openEditModal(experience) {
    setDraft({
      id: experience.id,
      name: experience.name || '',
      categoryId: experience.categoryId || categories[0]?.id || '',
      durationMinutes: String(experience.durationMinutes || 90),
      pricePerGuest: String(experience.pricePerGuest ?? ''),
      maxGuests: String(experience.maxGuests || 12),
      photoUrl: resolveExperiencePhoto({
        name: experience.name,
        id: experience.id,
        categoryName: experience.categoryName,
        photoUrl: experience.photoUrl,
      }),
      status: experience.status || 'draft',
      description: experience.description || '',
    });
    setPhotoFile(null);
    setPhotoPreview('');
    setPhotoError('');
    setKeywords('');
    setDraftNotice('');
    setActionError('');
    setCreateOpen(true);
  }

  function handlePhotoFileChange(event) {
    const file = event.target.files?.[0] || null;
    setPhotoError('');
    if (!file) {
      setPhotoFile(null);
      setPhotoPreview('');
      return;
    }

    const check = validateImageFile(file);
    if (!check.valid) {
      setPhotoError(check.error);
      event.target.value = '';
      return;
    }

    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function handleDraftWithAvi() {
    if (drafting || !farm) return;
    setDrafting(true);
    setDraftNotice('');
    try {
      const generated = await draftExperienceListing({
        keywords,
        farmContext: { ...farm, experiences, categories },
      });
      if (!isMountedRef.current) return;
      const matchedCategory = categories.find(
        (cat) => cat.name.toLowerCase() === String(generated.category || '').toLowerCase()
      );
      setDraft((current) => ({
        ...current,
        name: generated.title || current.name,
        categoryId: matchedCategory?.id || current.categoryId || categories[0]?.id || '',
        durationMinutes: String(parseDurationToMinutes(generated.duration)),
        pricePerGuest: generated.price != null ? String(generated.price) : current.pricePerGuest,
        description: generated.description || current.description,
      }));
      setDraftNotice('Draft filled by AVI. Review and adjust any field before saving.');
    } catch (err) {
      if (isMountedRef.current) {
        setDraftNotice(
          sanitizeErrorMessage(err, 'Unable to draft experience right now. Please try again.')
        );
      }
    } finally {
      if (isMountedRef.current) setDrafting(false);
    }
  }

  async function handleSaveExperience(event) {
    event.preventDefault();
    if (!farm?.id || savingExperience) return;
    if (!draft.name.trim() || !draft.categoryId) {
      setActionError('Please enter an experience title and choose a category.');
      return;
    }

    if (!photoFile && draft.photoUrl.trim() && !isValidPhotoUrl(draft.photoUrl.trim())) {
      setPhotoError('Experience photo URL must be a valid https:// link or site image path.');
      setActionError('Experience photo URL must be a valid https:// link or site image path.');
      return;
    }

    setSavingExperience(true);
    setActionError('');
    setActionNotice('');
    setPhotoError('');

    let resolvedPhotoUrl = draft.photoUrl.trim() || farm.mainPhotoUrl;

    if (photoFile) {
      const folder = account?.id || farm.ownerId || farm.id;
      const { data: uploadedPhoto, error: uploadError } = await uploadExperiencePhoto(
        photoFile,
        folder,
        draft.name.trim() || 'experience'
      );
      if (!isMountedRef.current) return;
      if (uploadError) {
        const msg = sanitizeErrorMessage(uploadError, 'Could not upload experience photo.');
        setPhotoError(msg);
        setActionError(msg);
        setSavingExperience(false);
        return;
      }
      resolvedPhotoUrl = uploadedPhoto.publicUrl || resolvedPhotoUrl;
    }

    const { data: savedExp, error } = await saveOwnerExperience(farm.id, {
      id: draft.id,
      categoryId: draft.categoryId,
      name: draft.name.trim(),
      description: draft.description.trim(),
      durationMinutes: Number(draft.durationMinutes) || 90,
      pricePerGuest: Math.max(0, Number(draft.pricePerGuest) || 0),
      maxGuests: Math.max(1, Number(draft.maxGuests) || 10),
      photoUrl: resolvedPhotoUrl,
      status: draft.status,
    });

    if (!isMountedRef.current) return;

    if (error) {
      setActionError(
        sanitizeErrorMessage(error, 'Could not save this experience. Please try again.')
      );
      setSavingExperience(false);
      return;
    }

    setExperiences((list) => {
      if (draft.id) {
        return list.map((item) => (item.id === savedExp.id ? savedExp : item));
      }
      return [savedExp, ...list];
    });
    setSelectedId(savedExp.id);
    setPhotoFile(null);
    setPhotoPreview('');
    setCreateOpen(false);
    setSavingExperience(false);
    setActionNotice(
      draft.id
        ? `Updated "${savedExp.name}".`
        : `Added "${savedExp.name}" (${formatPeso(savedExp.pricePerGuest)} / guest).`
    );
  }

  async function handleTogglePublish(experience) {
    if (!farm?.id || togglingExpId) return;
    const nextStatus = experience.status === 'published' ? 'draft' : 'published';
    setTogglingExpId(experience.id);
    setActionError('');
    setActionNotice('');

    const { data: updated, error } = await saveOwnerExperience(farm.id, {
      id: experience.id,
      categoryId: experience.categoryId,
      name: experience.name,
      description: experience.description,
      durationMinutes: experience.durationMinutes,
      pricePerGuest: experience.pricePerGuest,
      maxGuests: experience.maxGuests,
      photoUrl: experience.photoUrl,
      status: nextStatus,
    });

    if (!isMountedRef.current) return;

    if (error) {
      setActionError(sanitizeErrorMessage(error, 'Could not update experience status.'));
      setTogglingExpId(null);
      return;
    }

    setExperiences((list) => list.map((item) => (item.id === updated.id ? updated : item)));
    setActionNotice(
      nextStatus === 'published'
        ? `"${updated.name}" is now published.`
        : `"${updated.name}" moved back to draft.`
    );
    setTogglingExpId(null);
  }

  async function handleAddSlot(event) {
    event.preventDefault();
    if (!selected || savingSlot) return;
    setActionError('');
    setActionNotice('');

    if (!slotForm.slotDate || !slotForm.startsAt || !slotForm.endsAt) {
      setActionError('Choose a slot date, start time, and end time.');
      return;
    }

    setSavingSlot(true);
    const { data: createdSlot, error } = await saveExperienceSlot(selected.id, {
      slotDate: slotForm.slotDate,
      startsAt: slotForm.startsAt,
      endsAt: slotForm.endsAt,
      capacity: Math.max(1, Number(slotForm.capacity) || selected.maxGuests || 10),
      isOpen: true,
    });

    if (!isMountedRef.current) return;

    if (error) {
      setActionError(sanitizeErrorMessage(error, 'Could not create this time slot.'));
      setSavingSlot(false);
      return;
    }

    await loadWorkspace();
    if (!isMountedRef.current) return;
    setSlotForm((current) => ({ ...current, slotDate: '' }));
    setActionNotice(
      `Added slot on ${createdSlot.dateLabel} (${createdSlot.timeRangeLabel}) for "${selected.name}".`
    );
    setSavingSlot(false);
  }

  async function handleUpdateSlotCapacity(slot) {
    if (!selected || busySlotId) return;
    const nextCapacity = Math.max(1, Number(slotCapacities[slot.id]) || slot.capacity);
    setBusySlotId(slot.id);
    setActionError('');
    setActionNotice('');

    const { error } = await saveExperienceSlot(selected.id, {
      id: slot.id,
      slotDate: slot.slotDate,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      capacity: nextCapacity,
      isOpen: slot.isOpen,
    });

    if (!isMountedRef.current) return;

    if (error) {
      setActionError(sanitizeErrorMessage(error, 'Could not update slot capacity.'));
      setBusySlotId(null);
      return;
    }

    await loadWorkspace();
    if (!isMountedRef.current) return;
    setActionNotice(`Updated capacity to ${nextCapacity} for ${slot.dateLabel} ${slot.timeLabel}.`);
    setBusySlotId(null);
  }

  async function handleToggleSlot(slot) {
    if (busySlotId) return;
    const nextOpen = !slot.isOpen;
    setBusySlotId(slot.id);
    setActionError('');
    setActionNotice('');

    const { error } = await toggleSlotOpen(slot.id, nextOpen);
    if (!isMountedRef.current) return;
    if (error) {
      setActionError(sanitizeErrorMessage(error, 'Could not update slot status.'));
      setBusySlotId(null);
      return;
    }

    await loadWorkspace();
    if (!isMountedRef.current) return;
    setActionNotice(
      nextOpen
        ? `Reopened ${slot.dateLabel} (${slot.timeLabel}).`
        : `Closed ${slot.dateLabel} (${slot.timeLabel}) to new bookings.`
    );
    setBusySlotId(null);
  }

  function handleStepSlotCapacity(slot, delta) {
    const minSeats = Math.max(1, slot.bookedCount || 0);
    setSlotCapacities((current) => {
      const base = Number(current[slot.id] ?? slot.capacity) || minSeats;
      const next = Math.max(minSeats, base + delta);
      return { ...current, [slot.id]: String(next) };
    });
  }

  async function handleDeleteSlot(slot) {
    if (busySlotId) return;
    if (slot.bookedCount > 0) {
      setActionError(
        'Slots with existing bookings cannot be removed. Close the slot to stop new bookings instead.'
      );
      return;
    }
    setBusySlotId(slot.id);
    setActionError('');
    setActionNotice('');

    const { error } = await deleteExperienceSlot(slot.id);
    if (!isMountedRef.current) return;
    if (error) {
      setActionError(sanitizeErrorMessage(error, 'Could not remove this time slot.'));
      setBusySlotId(null);
      return;
    }

    await loadWorkspace();
    if (!isMountedRef.current) return;
    setActionNotice(`Removed ${slot.dateLabel} (${slot.timeLabel}) slot.`);
    setBusySlotId(null);
  }

  function handleManageSlots(experience) {
    setSelectedId(experience.id);
    setActionError('');
    setActionNotice('');
    window.requestAnimationFrame(() => {
      slotsPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  return (
    <OwnerLayout title="Experiences">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">Experiences</h1>
        </div>
        {farm && (
          <button className="button button--primary" type="button" onClick={openCreateModal}>
            Add an experience
          </button>
        )}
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

      {actionError && (
        <div className="auth-alert auth-alert--error" role="alert">
          <span>{actionError}</span>
        </div>
      )}

      {actionNotice && (
        <p className="owner-action-notice" role="status">
          {actionNotice}
        </p>
      )}

      {loading && (
        <p className="catalog-state" role="status">
          Loading your experiences and session slots…
        </p>
      )}

      {!loading && !loadError && !farm && (
        <article className="console-card">
          <h2 className="console-card__title">Set up your farm profile first</h2>
          <p className="console-card__text">
            Create your farm profile before adding experiences and scheduling guest sessions.
          </p>
          <div>
            <Link className="button button--primary" to="/owner/farm-profile">
              Create farm profile
            </Link>
          </div>
        </article>
      )}

      {!loading && !loadError && farm && experiences.length === 0 && (
        <article className="console-card">
          <h2 className="console-card__title">No experiences yet</h2>
          <p className="console-card__text">
            Add your first guided tour, harvest session, or workshop for {farm.name}.
          </p>
          <div>
            <button className="button button--primary" type="button" onClick={openCreateModal}>
              Add your first experience
            </button>
          </div>
        </article>
      )}

      {!loading && !loadError && farm && experiences.length > 0 && (
        <div className="owner-experience-workspace">
          <div className="experience-admin-list">
            {experiences.map((experience) => {
              const isSelected = selected?.id === experience.id;
              return (
                <article
                  key={experience.id}
                  className={`experience-admin-row${isSelected ? ' is-selected' : ''}`}
                >
                  <img
                    src={experience.photoUrl}
                    alt=""
                    width="96"
                    height="72"
                    loading="lazy"
                    onError={(event) => handleImageFallbackError(event, FALLBACK_EXPERIENCE_PHOTO)}
                  />
                  <div className="experience-admin-row__body">
                    <p className="experience-admin-row__title">{experience.name}</p>
                    <p className="experience-admin-row__meta">
                      {experience.categoryName} &middot; {experience.durationLabel} &middot;{' '}
                      {experience.priceLabel} per guest
                    </p>
                  </div>
                  <div className="experience-admin-row__slots">
                    <p>
                      {experience.openSlots.length > 0
                        ? `${experience.totalSlotsLeft} open slots`
                        : 'No open slots'}
                    </p>
                    <p className="experience-admin-row__sub">
                      {experience.nextSlot
                        ? `${experience.nextSlot.dateLabel} · ${experience.nextSlot.timeLabel}`
                        : 'Add a time slot'}
                    </p>
                  </div>
                  <span
                    className={`booking-status booking-status--${
                      experience.status === 'draft' ? 'pending' : 'valid'
                    }`}
                  >
                    {experience.status === 'draft' ? 'Draft' : 'Published'}
                  </span>
                  <div className="owner-inspector-actions">
                    <button
                      className="button button--ghost"
                      type="button"
                      disabled={togglingExpId === experience.id}
                      onClick={() => handleTogglePublish(experience)}
                    >
                      {experience.status === 'published' ? 'Unpublish' : 'Publish'}
                    </button>
                    <button
                      className="button button--ghost"
                      type="button"
                      onClick={() => openEditModal(experience)}
                    >
                      Edit details
                    </button>
                    <button
                      className={`button ${isSelected ? 'button--primary' : 'button--ghost'}`}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleManageSlots(experience)}
                    >
                      Manage slots ({experience.slots.length})
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {selected && (
            <aside ref={slotsPanelRef} className="owner-experience-side">
              <form className="console-card" onSubmit={handleAddSlot}>
                <p className="gate-panel__eyebrow">Add session slot</p>
                <h2 className="console-card__title">{selected.name}</h2>
                <div className="form-field">
                  <label className="form-field__label" htmlFor="slot-date">
                    Date
                  </label>
                  <CustomDatePicker
                    id="slot-date"
                    name="slotDate"
                    value={slotForm.slotDate}
                    min={toIsoDateString(new Date())}
                    placeholder="Select date"
                    ariaLabel="Session date"
                    onChange={(nextDate) =>
                      setSlotForm((current) => ({ ...current, slotDate: nextDate }))
                    }
                    disabled={savingSlot}
                  />
                </div>
                <div className="form-row">
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="slot-start">
                      Starts at
                    </label>
                    <CustomTimePicker
                      id="slot-start"
                      name="startsAt"
                      stepMinutes={30}
                      ariaLabel="Session start time"
                      value={slotForm.startsAt}
                      onChange={(nextTime) =>
                        setSlotForm((current) => ({ ...current, startsAt: nextTime }))
                      }
                      disabled={savingSlot}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="slot-end">
                      Ends at
                    </label>
                    <CustomTimePicker
                      id="slot-end"
                      name="endsAt"
                      align="right"
                      stepMinutes={30}
                      ariaLabel="Session end time"
                      value={slotForm.endsAt}
                      onChange={(nextTime) =>
                        setSlotForm((current) => ({ ...current, endsAt: nextTime }))
                      }
                      disabled={savingSlot}
                    />
                  </div>
                </div>
                <div className="form-field">
                  <label className="form-field__label" htmlFor="slot-capacity">
                    Guest capacity
                  </label>
                  <div className="input">
                    <input
                      className="input__control"
                      id="slot-capacity"
                      type="number"
                      min="1"
                      value={slotForm.capacity}
                      onChange={(event) =>
                        setSlotForm((current) => ({ ...current, capacity: event.target.value }))
                      }
                      disabled={savingSlot}
                      required
                    />
                  </div>
                </div>
                <button className="button button--primary" type="submit" disabled={savingSlot}>
                  {savingSlot ? 'Adding slot…' : 'Add time slot'}
                </button>
              </form>

              <section className="console-card upcoming-capacity-card">
                <p className="gate-panel__eyebrow">Scheduled slots</p>
                <h2 className="console-card__title">
                  {selected.slots.length}{' '}
                  {selected.slots.length === 1 ? 'session' : 'sessions'}
                </h2>
                {selected.slots.length === 0 ? (
                  <p className="console-card__text">
                    No time slots scheduled yet. Use the form above to open dates for booking.
                  </p>
                ) : (
                  <div className="session-slot-list">
                    {selected.slots.map((slot) => {
                      const fillPercent = slot.capacity
                        ? Math.min(100, (slot.bookedCount / slot.capacity) * 100)
                        : 0;
                      const minSeats = Math.max(1, slot.bookedCount);
                      const currentSeats = Number(slotCapacities[slot.id] ?? slot.capacity) || minSeats;
                      const isSlotBusy = busySlotId === slot.id;
                      const hasBookings = slot.bookedCount > 0;
                      return (
                        <div key={slot.id} className="session-slot-item session-slot-item--owner">
                          <div className="session-slot-item__info">
                            <div className="session-slot-item__head">
                              <strong>{slot.dateLabel}</strong>
                              <span
                                className={`booking-status booking-status--${
                                  slot.isOpen ? 'valid' : 'cancelled'
                                }`}
                              >
                                {slot.isOpen ? 'Open' : 'Closed'}
                              </span>
                            </div>
                            <span>
                              {slot.timeRangeLabel} &middot; {slot.slotsLeft} of {slot.capacity}{' '}
                              left ({slot.bookedCount} booked)
                            </span>
                            <div className="capacity-meter">
                              <span style={{ width: `${fillPercent}%` }} />
                            </div>
                          </div>
                          <div className="session-slot-item__controls">
                            <div className="session-slot-item__seats">
                              <span>Seats</span>
                              <div className="session-slot-item__stepper">
                                <button
                                  type="button"
                                  className="session-slot-item__step-btn"
                                  aria-label={`Decrease capacity for ${slot.dateLabel}`}
                                  disabled={isSlotBusy || currentSeats <= minSeats}
                                  onClick={() => handleStepSlotCapacity(slot, -1)}
                                >
                                  <Minus size={13} strokeWidth={2.3} aria-hidden="true" />
                                </button>
                                <input
                                  className="input__control"
                                  type="number"
                                  min={minSeats}
                                  aria-label={`Capacity for ${slot.dateLabel}`}
                                  value={slotCapacities[slot.id] ?? String(slot.capacity)}
                                  onChange={(event) =>
                                    setSlotCapacities((current) => ({
                                      ...current,
                                      [slot.id]: event.target.value,
                                    }))
                                  }
                                  disabled={isSlotBusy}
                                />
                                <button
                                  type="button"
                                  className="session-slot-item__step-btn"
                                  aria-label={`Increase capacity for ${slot.dateLabel}`}
                                  disabled={isSlotBusy}
                                  onClick={() => handleStepSlotCapacity(slot, 1)}
                                >
                                  <Plus size={13} strokeWidth={2.3} aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                            <div className="session-slot-item__buttons">
                              <button
                                className="button button--ghost"
                                type="button"
                                disabled={isSlotBusy}
                                onClick={() => handleUpdateSlotCapacity(slot)}
                              >
                                Save
                              </button>
                              <button
                                className="button button--ghost"
                                type="button"
                                disabled={isSlotBusy}
                                onClick={() => handleToggleSlot(slot)}
                              >
                                {slot.isOpen ? 'Close' : 'Open'}
                              </button>
                              <button
                                className="button button--ghost session-slot-item__remove"
                                type="button"
                                disabled={isSlotBusy || hasBookings}
                                title={
                                  hasBookings
                                    ? 'Close this slot instead — booked guests are assigned to it'
                                    : 'Remove this session slot'
                                }
                                onClick={() => handleDeleteSlot(slot)}
                              >
                                <Trash2 size={13} strokeWidth={2} aria-hidden="true" />
                                Remove
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </aside>
          )}
        </div>
      )}

      {createOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="avi-modal__backdrop"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget) setCreateOpen(false);
            }}
          >
            <div
              className="avi-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-experience-title"
            >
              <header className="avi-modal__header">
                <div>
                  <p className="avi-modal__eyebrow">{farm?.name || 'Your farm'}</p>
                  <h2 id="add-experience-title" className="avi-modal__title">
                    {draft.id ? 'Edit experience' : 'Add an experience'}
                  </h2>
                </div>
                <button
                  className="avi-drawer__close"
                  type="button"
                  aria-label="Close experience modal"
                  onClick={() => setCreateOpen(false)}
                >
                  <X size={18} strokeWidth={2} aria-hidden="true" />
                </button>
              </header>

              <div className="avi-drafter-box">
                <label className="avi-drafter-box__label" htmlFor="avi-exp-keywords">
                  Need a head start? Describe a few keywords for AVI
                </label>
                <div className="avi-drafter-box__row">
                  <input
                    id="avi-exp-keywords"
                    className="input__control"
                    type="text"
                    value={keywords}
                    onChange={(event) => setKeywords(event.target.value)}
                    placeholder="e.g., Kapeng Barako tasting, kids herb potting, calamansi harvest"
                    disabled={drafting || savingExperience}
                  />
                  <button
                    className={`avi-action-button${drafting ? ' is-drafting' : ''}`}
                    type="button"
                    disabled={drafting || savingExperience}
                    onClick={handleDraftWithAvi}
                  >
                    {drafting ? (
                      <>
                        <Loader2
                          className="avi-spinner"
                          size={16}
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        Drafting…
                      </>
                    ) : (
                      <>
                        <AviEmblem className="avi-sparkle-icon" size={16} />
                        Draft with AVI
                      </>
                    )}
                  </button>
                </div>
                {draftNotice && (
                  <p className="avi-drafter-box__notice" role="status">
                    {draftNotice}
                  </p>
                )}
              </div>

              <form className="avi-modal__form" onSubmit={handleSaveExperience}>
                <div className="form-field">
                  <label className="form-field__label" htmlFor="exp-title">
                    Experience title
                  </label>
                  <input
                    id="exp-title"
                    className="input__control"
                    type="text"
                    required
                    value={draft.name}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, name: event.target.value }))
                    }
                    placeholder="e.g., Orchard walk & calamansi picking"
                    disabled={savingExperience}
                  />
                </div>

                <div className="avi-modal__grid">
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="exp-category">
                      Category
                    </label>
                    <CustomSelect
                      id="exp-category"
                      value={draft.categoryId}
                      options={categories.map((category) => ({
                        value: category.id,
                        label: category.name,
                      }))}
                      onChange={(value) =>
                        setDraft((current) => ({ ...current, categoryId: value }))
                      }
                      disabled={savingExperience}
                      ariaLabel="Experience category"
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-field__label" htmlFor="exp-duration">
                      Duration (minutes)
                    </label>
                    <input
                      id="exp-duration"
                      className="input__control"
                      type="number"
                      min="15"
                      step="15"
                      value={draft.durationMinutes}
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, durationMinutes: event.target.value }))
                      }
                      disabled={savingExperience}
                      required
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-field__label" htmlFor="exp-price">
                      Price per guest (₱)
                    </label>
                    <div className="avi-peso-field">
                      <span className="avi-peso-field__symbol" aria-hidden="true">
                        ₱
                      </span>
                      <input
                        id="exp-price"
                        className="input__control"
                        type="number"
                        min="0"
                        step="10"
                        value={draft.pricePerGuest}
                        onChange={(event) =>
                          setDraft((current) => ({ ...current, pricePerGuest: event.target.value }))
                        }
                        placeholder="650"
                        disabled={savingExperience}
                        required
                      />
                    </div>
                  </div>
                </div>

                <div className="avi-modal__grid">
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="exp-max-guests">
                      Max guests per session
                    </label>
                    <input
                      id="exp-max-guests"
                      className="input__control"
                      type="number"
                      min="1"
                      value={draft.maxGuests}
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, maxGuests: event.target.value }))
                      }
                      disabled={savingExperience}
                      required
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-field__label" htmlFor="exp-status">
                      Status
                    </label>
                    <CustomSelect
                      id="exp-status"
                      value={draft.status}
                      options={[
                        { value: 'draft', label: 'Draft' },
                        { value: 'published', label: 'Published' },
                      ]}
                      onChange={(value) =>
                        setDraft((current) => ({ ...current, status: value }))
                      }
                      disabled={savingExperience}
                      ariaLabel="Experience status"
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-field__label" htmlFor="exp-photo">
                      Photo URL (optional)
                    </label>
                    <input
                      id="exp-photo"
                      className="input__control"
                      type="text"
                      value={draft.photoUrl}
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, photoUrl: event.target.value }))
                      }
                      placeholder="https://images.unsplash.com/..."
                      disabled={savingExperience}
                    />
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-field__label" htmlFor="exp-photo-file">
                    Experience photo upload
                  </label>
                  <div className="upload-preview-row">
                    <img
                      className="upload-preview-row__thumb"
                      src={
                        photoPreview ||
                        draft.photoUrl ||
                        resolveExperiencePhoto({ name: draft.name })
                      }
                      alt={draft.name ? `${draft.name} preview` : 'Experience photo preview'}
                      onError={(event) =>
                        handleImageFallbackError(event, FALLBACK_EXPERIENCE_PHOTO)
                      }
                    />
                    <div className="upload-preview-row__meta">
                      <input
                        id="exp-photo-file"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                        onChange={handlePhotoFileChange}
                        disabled={savingExperience}
                      />
                      <span className="form-hint">
                        {photoFile
                          ? `Selected: ${photoFile.name} (${formatFileSize(photoFile.size)})`
                          : 'JPG, PNG, or WebP · max 5 MB. Uploaded to experience-photos on save.'}
                      </span>
                      {photoFile && (
                        <button
                          type="button"
                          className="link-button"
                          onClick={() => {
                            setPhotoFile(null);
                            setPhotoPreview('');
                            setPhotoError('');
                          }}
                          disabled={savingExperience}
                        >
                          Remove selected photo
                        </button>
                      )}
                      {photoError && (
                        <span className="form-message is-error" role="alert">
                          {photoError}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="form-field">
                  <label className="form-field__label" htmlFor="exp-description">
                    Description
                  </label>
                  <textarea
                    id="exp-description"
                    className="input__control"
                    rows="4"
                    value={draft.description}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, description: event.target.value }))
                    }
                    placeholder="Share what guests will experience, harvest, or taste during their visit…"
                    disabled={savingExperience}
                  />
                </div>

                <div className="avi-modal__actions">
                  <button
                    className="button button--ghost"
                    type="button"
                    onClick={() => setCreateOpen(false)}
                    disabled={savingExperience}
                  >
                    Cancel
                  </button>
                  <button
                    className="button button--primary"
                    type="submit"
                    disabled={savingExperience || !draft.name.trim()}
                  >
                    {savingExperience
                      ? 'Saving…'
                      : draft.id
                        ? 'Save changes'
                        : 'Save experience'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}
    </OwnerLayout>
  );
}
