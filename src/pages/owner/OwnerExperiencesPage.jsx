import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import { AviEmblem } from '../../components/AviOwnerDrawer.jsx';
import Icon from '../../components/Icon.jsx';
import { farm, peso } from '../../services/agriData.js';
import { draftExperienceListing } from '../../services/aviService.js';

const CATEGORY_OPTIONS = ['Fruit picking', 'Farm-to-table', 'Workshops', 'Farm tours'];

const EMPTY_DRAFT = {
  title: '',
  category: 'Fruit picking',
  duration: '',
  price: '',
  description: '',
};

export default function OwnerExperiencesPage() {
  const [experiences, setExperiences] = useState(farm.experiences);
  const [selectedId, setSelectedId] = useState(farm.experiences[0].id);
  const [capacity, setCapacity] = useState(farm.experiences[0].guests);
  const [saved, setSaved] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [keywords, setKeywords] = useState('');
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [drafting, setDrafting] = useState(false);
  const [draftNotice, setDraftNotice] = useState('');
  const [createdNotice, setCreatedNotice] = useState('');

  const selected = experiences.find((experience) => experience.id === selectedId) || experiences[0];
  const usedSlots = selected.slotsLeft == null ? 0 : selected.guests - selected.slotsLeft;
  const availableSlots = Math.max(0, capacity - usedSlots);

  useEffect(() => {
    if (!createOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setCreateOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [createOpen]);

  function openCreateModal() {
    setDraft(EMPTY_DRAFT);
    setKeywords('');
    setDraftNotice('');
    setCreateOpen(true);
  }

  async function handleDraftWithAvi() {
    if (drafting) return;
    setDrafting(true);
    setDraftNotice('');
    try {
      const generated = await draftExperienceListing({ keywords, farmContext: farm });
      setDraft({
        title: generated.title || '',
        category: CATEGORY_OPTIONS.includes(generated.category) ? generated.category : 'Fruit picking',
        duration: generated.duration || '',
        price: generated.price != null ? String(generated.price) : '',
        description: generated.description || '',
      });
      setDraftNotice('Draft filled by AVI. Review and adjust any field before saving.');
    } finally {
      setDrafting(false);
    }
  }

  function handleCreateSubmit(event) {
    event.preventDefault();
    const numericPrice = Math.max(0, Number(draft.price) || 0);
    if (!draft.title.trim()) return;

    const newExperience = {
      id: `exp-${Date.now()}`,
      name: draft.title.trim(),
      category: draft.category,
      duration: draft.duration.trim() || '2 hours',
      price: numericPrice,
      guests: 12,
      slotsLeft: null,
      time: 'No schedule yet',
      status: 'draft',
      description: draft.description.trim(),
      image: '/images/story/farm-landscape.jpg',
    };

    setExperiences((list) => [newExperience, ...list]);
    setSelectedId(newExperience.id);
    setCapacity(newExperience.guests);
    setSaved(false);
    setCreateOpen(false);
    setCreatedNotice(`Added "${newExperience.name}" (${peso(newExperience.price)} / guest) as a draft.`);
  }

  return (
    <OwnerLayout title="Experiences">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">Experiences</h1>
        </div>
        <button className="button button--primary" type="button" onClick={openCreateModal}>
          Add an experience
        </button>
      </div>

      {createdNotice && (
        <p className="owner-action-notice" role="status">
          {createdNotice}
        </p>
      )}

      <div className="owner-experience-workspace">
        <div className="experience-admin-list">
          {experiences.map((e) => (
            <article key={e.id} className={`experience-admin-row${selectedId === e.id ? ' is-selected' : ''}`}>
              <img src={e.image} alt="" width="96" height="72" loading="lazy" />
              <div className="experience-admin-row__body">
                <p className="experience-admin-row__title">{e.name}</p>
                <p className="experience-admin-row__meta">
                  {e.category} &middot; {e.duration} &middot; {peso(e.price)} per guest
                </p>
              </div>
              <div className="experience-admin-row__slots">
                <p>{e.slotsLeft ? `${e.slotsLeft} of ${e.guests} slots left` : 'Draft'}</p>
                <p className="experience-admin-row__sub">{e.time}</p>
              </div>
              <span className={`booking-status booking-status--${e.status === 'draft' ? 'pending' : 'valid'}`}>
                {e.status === 'draft' ? 'Draft' : 'Published'}
              </span>
              <button
                className="button button--ghost"
                type="button"
                onClick={() => {
                  setSelectedId(e.id);
                  setCapacity(e.guests);
                  setSaved(false);
                }}
              >
                Manage slots
              </button>
            </article>
          ))}
        </div>

        <aside className="owner-experience-side">
          <div className="console-card">
            <h2 className="console-card__title">Slot settings</h2>
            <div className="form-row">
              <div className="form-field">
                <label className="form-field__label" htmlFor="es-capacity">Guests per session</label>
                <div className="input">
                  <input
                    className="input__control"
                    id="es-capacity"
                    type="number"
                    min="1"
                    value={capacity}
                    onChange={(event) => {
                      setCapacity(Number(event.target.value));
                      setSaved(false);
                    }}
                  />
                </div>
              </div>
              <div className="form-field">
                <label className="form-field__label" htmlFor="es-lead">Booking lead time</label>
                <div className="input input--select">
                  <select className="input__control" id="es-lead" defaultValue="1 day before">
                    <option>1 day before</option>
                    <option>2 days before</option>
                    <option>Same day</option>
                  </select>
                  <Icon name="chevron" className="input__icon" />
                </div>
              </div>
            </div>
          </div>
          <section className="console-card upcoming-capacity-card">
            <p className="gate-panel__eyebrow">Upcoming session capacity</p>
            <h2 className="console-card__title">{selected.name}</h2>
            <p className="upcoming-capacity-card__session">{selected.time}</p>
            <div className="capacity-meter">
              <span style={{ width: `${capacity ? Math.min(100, (usedSlots / capacity) * 100) : 0}%` }} />
            </div>
            <p className="capacity-meter__label">{availableSlots} of {capacity} guest spots available</p>
            <button className="button button--ghost" type="button" onClick={() => setSaved(true)}>
              Save capacity
            </button>
            {saved && <p className="owner-action-notice" role="status">Capacity updated for this session.</p>}
          </section>
        </aside>
      </div>

      {createOpen && (
        <div
          className="avi-modal__backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) setCreateOpen(false);
          }}
        >
          <div className="avi-modal" role="dialog" aria-modal="true" aria-labelledby="add-experience-title">
            <header className="avi-modal__header">
              <div>
                <p className="avi-modal__eyebrow">{farm.name}</p>
                <h2 id="add-experience-title" className="avi-modal__title">Add an experience</h2>
              </div>
              <button
                className="avi-drawer__close"
                type="button"
                aria-label="Close add experience modal"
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
                  disabled={drafting}
                />
                <button
                  className={`avi-action-button${drafting ? ' is-drafting' : ''}`}
                  type="button"
                  disabled={drafting}
                  onClick={handleDraftWithAvi}
                >
                  {drafting ? (
                    <>
                      <Loader2 className="avi-spinner" size={16} strokeWidth={2} aria-hidden="true" />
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

            <form className="avi-modal__form" onSubmit={handleCreateSubmit}>
              <div className="form-field">
                <label className="form-field__label" htmlFor="exp-title">Experience title</label>
                <input
                  id="exp-title"
                  className="input__control"
                  type="text"
                  required
                  value={draft.title}
                  onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
                  placeholder="e.g., Orchard walk & calamansi picking"
                />
              </div>

              <div className="avi-modal__grid">
                <div className="form-field">
                  <label className="form-field__label" htmlFor="exp-category">Category</label>
                  <select
                    id="exp-category"
                    className="input__control"
                    value={draft.category}
                    onChange={(event) => setDraft((current) => ({ ...current, category: event.target.value }))}
                  >
                    {CATEGORY_OPTIONS.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label className="form-field__label" htmlFor="exp-duration">Duration</label>
                  <input
                    id="exp-duration"
                    className="input__control"
                    type="text"
                    value={draft.duration}
                    onChange={(event) => setDraft((current) => ({ ...current, duration: event.target.value }))}
                    placeholder="e.g., 2 hours"
                  />
                </div>

                <div className="form-field">
                  <label className="form-field__label" htmlFor="exp-price">Price per guest (₱)</label>
                  <div className="avi-peso-field">
                    <span className="avi-peso-field__symbol" aria-hidden="true">₱</span>
                    <input
                      id="exp-price"
                      className="input__control"
                      type="number"
                      min="0"
                      step="10"
                      value={draft.price}
                      onChange={(event) => setDraft((current) => ({ ...current, price: event.target.value }))}
                      placeholder="650"
                    />
                  </div>
                </div>
              </div>

              <div className="form-field">
                <label className="form-field__label" htmlFor="exp-description">Description</label>
                <textarea
                  id="exp-description"
                  className="input__control"
                  rows="4"
                  value={draft.description}
                  onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}
                  placeholder="Share what guests will experience, harvest, or taste during their visit…"
                />
              </div>

              <div className="avi-modal__actions">
                <button className="button button--ghost" type="button" onClick={() => setCreateOpen(false)}>
                  Cancel
                </button>
                <button className="button button--primary" type="submit" disabled={!draft.title.trim()}>
                  Save experience
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </OwnerLayout>
  );
}
