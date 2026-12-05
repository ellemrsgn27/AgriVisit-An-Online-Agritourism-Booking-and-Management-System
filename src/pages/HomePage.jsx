import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import CustomSelect from '../components/CustomSelect.jsx';
import LocationPicker from '../components/LocationPicker.jsx';
import DatePickerPopover from '../components/DatePickerPopover.jsx';
import {
  fetchApprovedFarms,
  fetchCategories,
  fetchPublishedExperiences,
  formatFarmLocation,
  getCategoryIcon,
} from '../lib/catalog.js';
import {
  FALLBACK_EXPERIENCE_PHOTO,
  FALLBACK_FARM_PHOTO,
  handleImageFallbackError,
  resolveFarmPhoto,
} from '../lib/media.js';

export default function HomePage() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState([]);
  const [farms, setFarms] = useState([]);
  const [experiences, setExperiences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeCategory, setActiveCategory] = useState('all');
  const [saved, setSaved] = useState([]);
  const [searchLocation, setSearchLocation] = useState('');
  const [searchDate, setSearchDate] = useState('');
  const [searchCategory, setSearchCategory] = useState('all');

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError('');

    const [categoriesRes, farmsRes, experiencesRes] = await Promise.all([
      fetchCategories(),
      fetchApprovedFarms(),
      fetchPublishedExperiences(),
    ]);

    const firstError = categoriesRes.error || farmsRes.error || experiencesRes.error;
    if (firstError) {
      setError('We could not load farm experiences right now. Please try again.');
    }

    setCategories(categoriesRes.data);
    setFarms(farmsRes.data);
    setExperiences(experiencesRes.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setError('');

      const [categoriesRes, farmsRes, experiencesRes] = await Promise.all([
        fetchCategories(),
        fetchApprovedFarms(),
        fetchPublishedExperiences(),
      ]);

      if (!active) return;

      const firstError = categoriesRes.error || farmsRes.error || experiencesRes.error;
      if (firstError) {
        setError('We could not load farm experiences right now. Please try again.');
      }

      setCategories(categoriesRes.data);
      setFarms(farmsRes.data);
      setExperiences(experiencesRes.data);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, []);

  const categoryChips = useMemo(
    () => [
      { key: 'all', label: 'All experiences', icon: getCategoryIcon('all') },
      ...categories.map((category) => ({
        key: category.slug,
        label: category.name,
        icon: category.icon || getCategoryIcon(category.slug || category.name),
      })),
    ],
    [categories]
  );

  const searchCategoryOptions = useMemo(
    () => [
      { value: 'all', label: 'All categories', icon: getCategoryIcon('all') },
      ...categories.map((category) => ({
        value: category.slug,
        label: category.name,
        icon: category.icon || getCategoryIcon(category.slug || category.name),
      })),
    ],
    [categories]
  );

  const availableDates = useMemo(() => {
    const dates = new Set();
    farms.forEach((farm) => {
      (farm.openSlots || []).forEach((slot) => {
        if (slot.slotsLeft > 0 && slot.slotDate) {
          dates.add(slot.slotDate);
        }
      });
    });
    return dates;
  }, [farms]);

  const featuredFarm = farms[0] || null;
  const heroPhoto = featuredFarm
    ? resolveFarmPhoto({
        name: featuredFarm.name,
        id: featuredFarm.id,
        mainPhotoUrl: featuredFarm.photo,
      })
    : resolveFarmPhoto({ name: 'Hiraya Family Farm' });

  const visible = useMemo(() => {
    const filtered = experiences.filter(
      (item) => activeCategory === 'all' || item.categorySlug === activeCategory
    );
    return filtered.slice(0, 6);
  }, [experiences, activeCategory]);

  const toggleSaved = (id) => {
    setSaved((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  };

  function handleSearchSubmit(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (searchLocation.trim()) params.set('location', searchLocation.trim());
    if (searchDate.trim()) params.set('date', searchDate.trim());
    if (searchCategory && searchCategory !== 'all') params.set('category', searchCategory);
    const queryString = params.toString();
    navigate(queryString ? `/discovery?${queryString}` : '/discovery');
  }

  return (
    <Layout>
      <div className="page-shell home-page-shell">
        <section className="home-hero">
          <div className="home-hero__copy">
            <p className="eyebrow home-hero__eyebrow">ONLINE AGRITOURISM BOOKING</p>
            <h1 className="home-hero__heading">
              Book authentic farm experiences.
            </h1>
            <p className="home-hero__description">
              Explore working farms, harvest sessions, and farm-to-table visits—with instant digital QR gate passes.
            </p>
            <div className="home-hero__actions">
              <Link className="button button--primary" to="/discovery">
                Find your farm day
              </Link>
              <Link className="home-hero__text-link" to="/story">
                Meet our local growers →
              </Link>
            </div>
            <div className="home-proof">
              <div className="home-proof__avatars" aria-hidden="true">
                <span>MR</span>
                <span>JS</span>
                <span>AL</span>
              </div>
              <div className="home-proof__text">
                <p className="home-proof__title">Loved by 4,200+ visitors</p>
                <p className="home-proof__note">Rated 4.9 by people who showed up</p>
              </div>
            </div>
          </div>
          <div className="home-hero__media">
            <img
              src={heroPhoto}
              alt={
                featuredFarm
                  ? `${featuredFarm.name} in ${featuredFarm.city}`
                  : 'A wide landscape of cultivated farm plots'
              }
              width="715"
              height="475"
              onError={(event) => handleImageFallbackError(event, FALLBACK_FARM_PHOTO)}
            />
          </div>
          <div className="home-hero__label hero-featured-card">
            <p className="home-hero__label-kicker">FEATURED FARM</p>
            <p className="home-hero__label-name">
              {loading && !featuredFarm ? 'Loading featured farm…' : featuredFarm?.name || 'Verified local farms'}
            </p>
            <p className="home-hero__label-place">
              <Icon name="pin" />{' '}
              {featuredFarm
                ? formatFarmLocation(featuredFarm.city, featuredFarm.province)
                : 'Batangas, Cavite & Laguna'}
            </p>
            <Link
              className="home-hero__label-link"
              to={featuredFarm ? `/farm/${featuredFarm.id}` : '/discovery'}
            >
              View farm →
            </Link>
          </div>
        </section>

        <form className="home-search" onSubmit={handleSearchSubmit}>
          <div className="form-field">
            <label className="form-field__label" htmlFor="home-location">
              Where
            </label>
            <LocationPicker
              id="home-location"
              name="location"
              value={searchLocation}
              onChange={setSearchLocation}
              farms={farms}
              placeholder="Any location"
              iconPosition="left"
              ariaLabel="Where"
            />
          </div>
          <div className="form-field">
            <label className="form-field__label" htmlFor="home-date">
              When
            </label>
            <DatePickerPopover
              id="home-date"
              name="date"
              value={searchDate}
              onChange={setSearchDate}
              availableDates={availableDates}
              iconPosition="left"
              ariaLabel="When"
            />
          </div>
          <div className="form-field">
            <label className="form-field__label" htmlFor="home-experience">
              What
            </label>
            <CustomSelect
              id="home-experience"
              name="experience"
              value={searchCategory}
              onChange={setSearchCategory}
              options={searchCategoryOptions}
              icon="sprout"
              ariaLabel="Experience category"
            />
          </div>
          <button className="button button--primary home-search__submit" type="submit">
            <Icon className="button__icon" name="search" />
            Search
          </button>
        </form>

        <section className="home-benefits" aria-label="Why book with AgriVisit">
          <p className="home-benefits__item">
            <Icon name="users" /> Support families who grow
          </p>
          <p className="home-benefits__item">
            <Icon name="calendar" /> Book in a few taps
          </p>
          <p className="home-benefits__item">
            <Icon name="scan" /> QR ticket at the gate
          </p>
        </section>

        <section className="home-discover" aria-labelledby="home-discover-heading">
          <div className="home-discover__intro">
            <div className="home-discover__copy">
              <p className="eyebrow">CURATED EXPERIENCES</p>
              <h2 className="home-discover__heading" id="home-discover-heading">
                Explore farm experiences
              </h2>
              <p className="home-discover__description">
                Book fruit picking, hands-on workshops, and farm-to-table meals directly with local growers.
              </p>
            </div>
            <Link className="button button--ghost" to="/experiences">
              <Icon className="button__icon" name="arrow" />
              View all experiences
            </Link>
          </div>

          <div className="home-categories" role="group" aria-label="Experience categories">
            {categoryChips.map((category) => (
              <button
                key={category.key}
                className={`category-chip${activeCategory === category.key ? ' is-active' : ''}`}
                type="button"
                aria-pressed={activeCategory === category.key}
                onClick={() => setActiveCategory(category.key)}
              >
                <Icon name={category.icon} /> {category.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="auth-alert auth-alert--error" role="alert">
              <span>{error}</span>
              <div className="auth-alert__actions">
                <button className="auth-alert__action" type="button" onClick={loadCatalog}>
                  Try again
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <p className="catalog-state" role="status">
              Loading farm experiences…
            </p>
          ) : visible.length > 0 ? (
            <div className="home-cards" key={activeCategory}>
              {visible.map((item) => (
                <article className="experience-card" key={item.id}>
                  <div className="experience-card__media">
                    <img
                      src={item.photo}
                      alt={`${item.name} at ${item.farmName}`}
                      width="520"
                      height="300"
                      loading="lazy"
                      onError={(event) => handleImageFallbackError(event, FALLBACK_EXPERIENCE_PHOTO)}
                    />
                    <span className="experience-card__tag">{item.categoryLabel}</span>
                    <button
                      className="experience-card__save"
                      type="button"
                      aria-label="Save experience"
                      aria-pressed={saved.includes(item.id)}
                      onClick={() => toggleSaved(item.id)}
                    >
                      <Icon name="star" />
                    </button>
                  </div>
                  <Link className="experience-card__body" to={`/farm/${item.farmId}`}>
                    <div className="experience-card__row">
                      <span className="experience-card__host">{item.farmName}</span>
                      <span>
                        {item.totalSlotsLeft > 0
                          ? `${item.totalSlotsLeft} slots left`
                          : 'View schedule'}
                      </span>
                    </div>
                    <h3 className="experience-card__name">{item.name}</h3>
                    <p className="experience-card__meta">
                      {item.farmCity} · {item.durationLabel}
                    </p>
                    <div className="experience-card__price">
                      <p>
                        <strong>{item.priceLabel}</strong> / person
                      </p>
                      <Icon name="arrow" />
                    </div>
                  </Link>
                </article>
              ))}
            </div>
          ) : !error ? (
            <p className="home-discover__description">
              No experiences in this category yet. Pick another one to keep exploring.
            </p>
          ) : null}

          <div className="home-map-callout">
            <div className="home-map-callout__copy">
              <Icon name="pin" />
              <div>
                <p className="home-map-callout__title">
                  Browse farms on the interactive map
                </p>
                <p className="home-map-callout__text">
                  {farms.length > 0
                    ? `Explore ${farms.length} verified independent ${farms.length === 1 ? 'farm' : 'farms'}.`
                    : 'Explore verified independent farms across Batangas, Cavite, and Laguna.'}
                </p>
              </div>
            </div>
            <Link className="button button--ghost" to="/discovery">
              <Icon className="button__icon" name="arrow" />
              Explore the farm map
            </Link>
          </div>
        </section>

        <section className="home-invite" aria-labelledby="home-invite-heading">
          <img
            className="home-invite__photo"
            src="/images/story/farm-landscape.jpg"
            alt="Green farm plots across a countryside landscape"
            width="545"
            height="300"
            loading="lazy"
          />
          <div className="home-invite__copy">
            <p className="eyebrow">FOR FARM OWNERS</p>
            <h2 className="home-invite__heading" id="home-invite-heading">
              Host visitors on your farm.
            </h2>
            <p className="home-invite__description">
              List your experiences, manage session capacities, and check guests in with QR passes.
            </p>
            <div className="home-invite__actions">
              <Link className="button button--primary" to="/register/owner">
                Register your farm
              </Link>
              <Link className="home-hero__text-link" to="/story">
                Read our story →
              </Link>
            </div>
          </div>
        </section>
      </div>
    </Layout>
  );
}
