import { useCallback, useEffect, useState } from 'react';
import AdminLayout from '../../components/AdminLayout.jsx';
import Icon from '../../components/Icon.jsx';
import { getCategoryIcon } from '../../lib/catalog.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';
import {
  createCategory,
  fetchAdminWorkspace,
  updateCategory,
} from '../../lib/admin.js';

const COLUMNS = { gridTemplateColumns: '1.5fr 0.9fr 0.7fr 1.1fr' };

export default function AdminCategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [experiences, setExperiences] = useState([]);
  const [farms, setFarms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [categoryName, setCategoryName] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyCategoryId, setBusyCategoryId] = useState(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data, error: fetchError } = await fetchAdminWorkspace();
    if (fetchError) {
      setError(sanitizeErrorMessage(fetchError, 'We could not load categories right now.'));
      setLoading(false);
      return;
    }

    setCategories(data.categories || []);
    setExperiences(data.experiences || []);
    setFarms(data.farms || []);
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
        setError(sanitizeErrorMessage(fetchError, 'We could not load categories right now.'));
        setLoading(false);
        return;
      }

      setCategories(data.categories || []);
      setExperiences(data.experiences || []);
      setFarms(data.farms || []);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, []);

  const activeCategories = categories.filter((cat) => !cat.isArchived);
  const archivedCategories = categories.filter((cat) => cat.isArchived);
  const publishedExpCount = experiences.filter((exp) => exp.status === 'published').length;
  const farmsWithoutExperiences = farms.filter((farm) => farm.experienceCount === 0).length;

  function startCreate() {
    setEditingId(null);
    setCategoryName('');
    setError('');
    setNotice('');
  }

  function startEdit(category) {
    setEditingId(category.id);
    setCategoryName(category.name);
    setError('');
    setNotice('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;

    const trimmed = categoryName.trim();
    if (!trimmed) {
      setError('Please enter a category name.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');

    if (editingId) {
      const { error: updateError } = await updateCategory(editingId, { name: trimmed });
      if (updateError) {
        setError(sanitizeErrorMessage(updateError, 'Could not rename category.'));
        setSaving(false);
        return;
      }
      await loadWorkspace();
      setNotice(`Renamed category to "${trimmed}".`);
      setEditingId(null);
      setCategoryName('');
      setSaving(false);
      return;
    }

    const { error: createError } = await createCategory(trimmed);
    if (createError) {
      setError(sanitizeErrorMessage(createError, 'Could not create category.'));
      setSaving(false);
      return;
    }

    await loadWorkspace();
    setNotice(`Added category "${trimmed}".`);
    setCategoryName('');
    setSaving(false);
  }

  async function handleToggleArchive(category) {
    if (busyCategoryId) return;
    const nextArchived = !category.isArchived;
    setBusyCategoryId(category.id);
    setError('');
    setNotice('');

    const { error: updateError } = await updateCategory(category.id, {
      isArchived: nextArchived,
    });
    if (updateError) {
      setError(sanitizeErrorMessage(updateError, 'Could not update category archive status.'));
      setBusyCategoryId(null);
      return;
    }

    await loadWorkspace();
    setNotice(
      nextArchived
        ? `Archived "${category.name}". It is now hidden from public discovery.`
        : `Restored "${category.name}" to active discovery categories.`
    );
    setBusyCategoryId(null);
  }

  return (
    <AdminLayout title="Experience categories" crumb="Administration / Categories">
      <section className="admin-intro">
        <div className="admin-intro__copy">
          <p className="admin-eyebrow">Administration / Categories</p>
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
            <span>Active categories</span>
            <Icon name="tags" />
          </p>
          <p className="admin-metric__value">{activeCategories.length}</p>
          <p className="admin-metric__note">Visible in public discovery</p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Experiences listed</span>
            <Icon name="calendar" />
          </p>
          <p className="admin-metric__value">{experiences.length}</p>
          <p className="admin-metric__note">
            {publishedExpCount} published &middot; {experiences.length - publishedExpCount} draft
          </p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Archived categories</span>
            <Icon name="history" />
          </p>
          <p className="admin-metric__value">{archivedCategories.length}</p>
          <p className="admin-metric__note">Hidden from discovery</p>
        </article>
        <article className="admin-metric">
          <p className="admin-metric__label">
            <span>Farms without experiences</span>
            <Icon name="info" />
          </p>
          <p className="admin-metric__value">{farmsWithoutExperiences}</p>
          <p className="admin-metric__note">Of {farms.length} registered farms</p>
        </article>
      </section>

      {loading ? (
        <p className="catalog-state" role="status">
          Loading experience categories…
        </p>
      ) : (
        <section className="admin-grid">
          <div className="admin-panel">
            <div className="admin-panel__head">
              <h2 className="admin-panel__title">Category catalog</h2>
              <span className="admin-pill admin-pill--muted">{activeCategories.length} active</span>
            </div>

            {categories.length === 0 ? (
              <p className="admin-note">No categories found yet. Add one on the right.</p>
            ) : (
              <div className="table-scroll">
                <div className="admin-table">
                  <div className="admin-table__head" style={COLUMNS}>
                    <span>Category</span>
                    <span>Experiences</span>
                    <span>Status</span>
                    <span>Action</span>
                  </div>
                  {categories.map((category) => (
                    <div
                      key={category.id}
                      className="admin-table__row"
                      style={{
                        ...COLUMNS,
                        background:
                          category.id === editingId ? 'var(--color-surface-subtle)' : undefined,
                      }}
                    >
                      <div className="admin-split-row">
                        <span className="admin-icon-box">
                          <Icon name={getCategoryIcon(category.slug)} />
                        </span>
                        <strong>{category.name}</strong>
                      </div>
                      <span>
                        {category.experienceCount}{' '}
                        {category.experienceCount === 1 ? 'experience' : 'experiences'}
                      </span>
                      <span
                        className={`admin-pill admin-pill--${
                          category.isArchived ? 'muted' : 'valid'
                        }`}
                      >
                        {category.isArchived ? 'Archived' : 'Active'}
                      </span>
                      <div className="admin-actions">
                        <button
                          className="admin-table__action"
                          type="button"
                          onClick={() => startEdit(category)}
                        >
                          Rename
                        </button>
                        <button
                          className="admin-table__action"
                          type="button"
                          disabled={busyCategoryId === category.id}
                          onClick={() => handleToggleArchive(category)}
                        >
                          {busyCategoryId === category.id
                            ? 'Saving…'
                            : category.isArchived
                              ? 'Restore'
                              : 'Archive'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <form className="admin-panel" onSubmit={handleSubmit}>
            <div className="admin-panel__head">
              <h2 className="admin-panel__title">
                {editingId ? 'Rename category' : 'New category'}
              </h2>
            </div>

            <div className="admin-field">
              <label htmlFor="cat-name">Category name</label>
              <input
                id="cat-name"
                type="text"
                placeholder="For example: Farm stay"
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                disabled={saving}
                required
              />
            </div>

            <div className="admin-actions">
              <button
                className="admin-button admin-button--primary"
                type="submit"
                disabled={saving || !categoryName.trim()}
              >
                {saving
                  ? 'Saving…'
                  : editingId
                    ? 'Save rename'
                    : 'Create category'}
              </button>
              <button
                className="admin-button"
                type="button"
                disabled={saving}
                onClick={startCreate}
              >
                {editingId ? 'Cancel edit' : 'Clear'}
              </button>
            </div>
          </form>
        </section>
      )}
    </AdminLayout>
  );
}
