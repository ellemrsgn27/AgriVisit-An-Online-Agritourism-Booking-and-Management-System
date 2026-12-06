import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import CustomSelect from '../components/CustomSelect.jsx';
import { normalizeAccountRole, useAuth } from '../context/AuthContext.jsx';
import {
  fetchCategories,
  fetchPublishedExperiences,
  formatFarmLocation,
  getCategoryIcon,
} from '../lib/catalog.js';
import { FALLBACK_EXPERIENCE_PHOTO, handleImageFallbackError } from '../lib/media.js';

const sortOptions = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'price-asc', label: 'Price: Low to high' },
  { value: 'price-desc', label: 'Price: High to low' },
  { value: 'slots', label: 'Most available slots' },
  { value: 'duration', label: 'Shortest duration' },
];

export default function ExperiencesPage() {
  const { user, account, role } = useAuth();
  const normalizedRole = normalizeAccountRole(role || account?.role);
  const canBook = Boolean(user && normalizedRole === 'tourist');
  const [categories, setCategories] = useState([]);
  const [experiences, setExperiences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [sortBy, setSortBy] = useState('recommended');

  const loadExperiences = useCallback(async () => {
    setLoading(true);
    setError('');

    const [categoriesRes, experiencesRes] = await Promise.all([
      fetchCategories(),
      fetchPublishedExperiences(),
    ]);

    if (categoriesRes.error || experiencesRes.error) {
      setError('We could not load farm experiences right now. Please try again.');
    }

    setCategories(categoriesRes.data);
    setExperiences(experiencesRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setError('');

      const [categoriesRes, experiencesRes] = await Promise.all([
        fetchCategories(),
        fetchPublishedExperiences(),
      ]);

      if (!active) return;

      if (categoriesRes.error || experiencesRes.error) {
        setError('We could not load farm experiences right now. Please try again.');
      }

      setCategories(categoriesRes.data);
      setExperiences(experiencesRes.data);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, []);

  const tabs = useMemo(
    () => [
      { id: 'all', label: 'All', icon: getCategoryIcon('all') },
      ...categories.map((category) => ({
        id: category.slug,
        label: category.name,
        icon: category.icon || getCategoryIcon(category.slug || category.name),
      })),
    ],
    [categories]
  );

  const countFor = (tabId) =>
    tabId === 'all'
      ? experiences.length
      : experiences.filter((item) => item.categorySlug === tabId).length;

  const visible = useMemo(() => {
    return experiences
      .filter((item) => activeTab === 'all' || item.categorySlug === activeTab)
      .sort((a, b) => {
        if (sortBy === 'price-asc') return a.price - b.price;
        if (sortBy === 'price-desc') return b.price - a.price;
        if (sortBy === 'slots') return b.totalSlotsLeft - a.totalSlotsLeft;
        if (sortBy === 'duration') return a.durationMinutes - b.durationMinutes;
        return 0;
      });
  }, [experiences, activeTab, sortBy]);

  return (
    <Layout>
      <div className="page-shell">
        <section className="page-introduction page-introduction--split">
          <div className="page-introduction__copy">
            <h1 className="page-introduction__heading">Farm experiences</h1>
            <p className="page-introduction__description">
              Browse scheduled tours, harvests, workshops, and meals hosted by verified farms.
            </p>
          </div>
        </section>

        <div className="experience-toolbar">
          <div className="booking-tabs" role="tablist" aria-label="Experience filters">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`booking-tabs__tab${activeTab === tab.id ? ' is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <Icon className="booking-tabs__icon" name={tab.icon} />
                {tab.label} <span className="booking-tabs__count">{countFor(tab.id)}</span>
              </button>
            ))}
          </div>
          <div className="sort-control">
            <span id="experiences-sort-label">Sort by:</span>
            <CustomSelect
              id="experiences-sort"
              variant="compact"
              align="right"
              value={sortBy}
              onChange={setSortBy}
              options={sortOptions}
              ariaLabel="Sort experiences"
              ariaLabelledBy="experiences-sort-label"
            />
          </div>
        </div>

        {error && (
          <div className="auth-alert auth-alert--error" role="alert">
            <span>{error}</span>
            <div className="auth-alert__actions">
              <button className="auth-alert__action" type="button" onClick={loadExperiences}>
                Try again
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <p className="catalog-state" role="status">
            Loading farm experiences…
          </p>
        ) : visible.length === 0 ? (
          <div className="catalog-empty">
            <p>No published experiences match this category yet.</p>
            {activeTab !== 'all' && (
              <button
                className="button button--ghost"
                type="button"
                onClick={() => setActiveTab('all')}
              >
                View all categories
              </button>
            )}
          </div>
        ) : (
          <div className="experience-grid" key={activeTab}>
            {visible.map((item) => (
              <article className="experience-card" key={item.id} data-category={item.categorySlug}>
                <img
                  className="experience-card__photo"
                  src={item.photo}
                  alt={`${item.name} at ${item.farmName}`}
                  width="360"
                  height="220"
                  loading="lazy"
                  onError={(event) => handleImageFallbackError(event, FALLBACK_EXPERIENCE_PHOTO)}
                />
                <div className="experience-card__body">
                  <p className="experience-card__category">
                    {item.categoryLabel} · {item.farmName}
                  </p>
                  <h3 className="experience-card__name">{item.name}</h3>
                  <p className="experience-card__meta">
                    {item.durationLabel} · {formatFarmLocation(item.farmCity, item.farmProvince)}
                  </p>
                  <div className="experience-card__footer">
                    <p className="experience-card__price">
                      {item.priceLabel} <span>/ guest</span>
                    </p>
                    <p className="experience-card__slots">
                      {item.totalSlotsLeft > 0
                        ? `${item.totalSlotsLeft} slots left`
                        : 'No open slots'}
                    </p>
                  </div>
                  <Link
                    className="button button--primary experience-card__cta"
                    to={`/farm/${item.farmId}`}
                    state={{ experienceId: item.id }}
                  >
                    {canBook ? 'View & book' : 'View details'}
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
