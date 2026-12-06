import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import FarmDiscoveryMap from '../components/FarmDiscoveryMap.jsx';
import CustomSelect from '../components/CustomSelect.jsx';
import LocationPicker from '../components/LocationPicker.jsx';
import DatePickerPopover from '../components/DatePickerPopover.jsx';
import GuestsPickerPopover from '../components/GuestsPickerPopover.jsx';
import {
  fetchApprovedFarms,
  fetchCategories,
  formatFarmLocation,
  getCategoryIcon,
  matchesDateFilter,
} from '../lib/catalog.js';
import { PHILIPPINE_PROVINCES } from '../data/philippines.js';
import { fetchFarmRatingSummaries } from '../lib/reviews.js';
import { handleImageFallbackError } from '../lib/media.js';

const sortOptions = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'price-asc', label: 'Price: Low to high' },
  { value: 'price-desc', label: 'Price: High to low' },
  { value: 'slots', label: 'Most available slots' },
];

const priceOptions = [
  { value: 'any', label: 'Any price' },
  { value: 'under-500', label: 'Under ₱500' },
  { value: '500-800', label: '₱500 to ₱800' },
  { value: 'over-800', label: 'Over ₱800' },
];

const INITIAL_FILTERS = {
  location: '',
  date: '',
  experience: 'all',
  guests: '',
  price: 'any',
  province: 'any',
};

export default function DiscoveryPage() {
  const [searchParams] = useSearchParams();
  const [categories, setCategories] = useState([]);
  const [farms, setFarms] = useState([]);
  const [ratingSummaries, setRatingSummaries] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedFarmId, setSelectedFarmId] = useState(null);
  const [hoveredFarmId, setHoveredFarmId] = useState(null);
  const [focusRequest, setFocusRequest] = useState(null);
  const [mobileView, setMobileView] = useState('list');
  const [filtersShown, setFiltersShown] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth > 640 : true
  );
  const [sortBy, setSortBy] = useState('recommended');
  const [form, setForm] = useState(() => ({
    location: searchParams.get('location') || '',
    date: searchParams.get('date') || '',
    experience: searchParams.get('category') || 'all',
    guests: searchParams.get('guests') || '',
    price: 'any',
    province: searchParams.get('province') || 'any',
  }));
  const cardRefs = useRef(new Map());
  const focusSeqRef = useRef(0);

  const loadDiscovery = useCallback(async () => {
    setLoading(true);
    setError('');

    const [categoriesRes, farmsRes, ratingsRes] = await Promise.all([
      fetchCategories(),
      fetchApprovedFarms(),
      fetchFarmRatingSummaries(),
    ]);

    if (categoriesRes.error || farmsRes.error) {
      setError('We could not load verified farms right now. Please try again.');
    }

    setCategories(categoriesRes.data);
    setFarms(farmsRes.data);
    setRatingSummaries(ratingsRes.data || {});
    setSelectedFarmId((current) => current || farmsRes.data[0]?.id || null);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setError('');

      const [categoriesRes, farmsRes, ratingsRes] = await Promise.all([
        fetchCategories(),
        fetchApprovedFarms(),
        fetchFarmRatingSummaries(),
      ]);

      if (!active) return;

      if (categoriesRes.error || farmsRes.error) {
        setError('We could not load verified farms right now. Please try again.');
      }

      setCategories(categoriesRes.data);
      setFarms(farmsRes.data);
      setRatingSummaries(ratingsRes.data || {});
      setSelectedFarmId((current) => current || farmsRes.data[0]?.id || null);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, []);

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const experienceOptions = useMemo(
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

  const provinceOptions = useMemo(() => {
    const unique = new Set(PHILIPPINE_PROVINCES);
    farms.forEach((farm) => {
      if (farm.province?.trim()) unique.add(farm.province.trim());
    });
    return [
      { value: 'any', label: 'All provinces' },
      ...Array.from(unique)
        .sort((a, b) => a.localeCompare(b))
        .map((province) => ({ value: province, label: province })),
    ];
  }, [farms]);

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

  const sortedFarms = useMemo(() => {
    const query = form.location.trim().toLowerCase();
    const guestMatch = form.guests.match(/\d+/);
    const requestedGuests = guestMatch ? Number.parseInt(guestMatch[0], 10) : 0;

    const prepared = farms.map((farm) => {
      const matchedExperience =
        form.experience !== 'all'
          ? farm.experiences.find((exp) => exp.categorySlug === form.experience) || farm.primaryExperience
          : farm.primaryExperience;

      const displayPrice = matchedExperience?.price ?? farm.price;
      const displaySlot = matchedExperience?.nextSlot ?? farm.nextSlot;
      const displaySlotsLeft = matchedExperience
        ? matchedExperience.totalSlotsLeft
        : farm.totalSlotsLeft;
      const ratingSummary = ratingSummaries[farm.id] || {
        averageRating: null,
        reviewCount: 0,
      };
      const locationLabel = formatFarmLocation(farm.city, farm.province);

      return {
        ...farm,
        location: locationLabel,
        locationLabel,
        displayCategory: matchedExperience?.categoryLabel || farm.category,
        displayExperience: matchedExperience?.name || farm.intro,
        displayPrice,
        price: displayPrice,
        displaySlotsLeft,
        displaySlot,
        averageRating: ratingSummary.averageRating,
        reviewCount: ratingSummary.reviewCount,
      };
    });

    const filtered = prepared.filter((farm) => {
      if (query && query !== 'any location') {
        const expNames = farm.experiences.map((exp) => exp.name).join(' ');
        const haystack = `${farm.name} ${farm.city} ${farm.province} ${farm.locationLabel} ${farm.address} ${expNames}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (form.experience !== 'all' && !farm.categoryKeys.includes(form.experience)) {
        return false;
      }
      if (!matchesDateFilter(farm.openSlots, form.date)) {
        return false;
      }
      if (requestedGuests > 0 && farm.maxAvailableSlotCapacity < requestedGuests) {
        return false;
      }
      if (form.price === 'under-500' && (farm.displayPrice == null || farm.displayPrice >= 500)) {
        return false;
      }
      if (
        form.price === '500-800' &&
        (farm.displayPrice == null || farm.displayPrice < 500 || farm.displayPrice > 800)
      ) {
        return false;
      }
      if (form.price === 'over-800' && (farm.displayPrice == null || farm.displayPrice <= 800)) {
        return false;
      }
      if (form.province !== 'any' && farm.province !== form.province) {
        return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'rating') {
        const ratingDiff = (b.averageRating ?? -1) - (a.averageRating ?? -1);
        if (ratingDiff !== 0) return ratingDiff;
        return b.reviewCount - a.reviewCount;
      }
      if (sortBy === 'price-asc') {
        return (a.displayPrice ?? Number.MAX_SAFE_INTEGER) - (b.displayPrice ?? Number.MAX_SAFE_INTEGER);
      }
      if (sortBy === 'price-desc') {
        return (b.displayPrice ?? -1) - (a.displayPrice ?? -1);
      }
      if (sortBy === 'slots') {
        return b.displaySlotsLeft - a.displaySlotsLeft;
      }
      return 0;
    });
  }, [farms, ratingSummaries, form.date, form.experience, form.guests, form.location, form.price, form.province, sortBy]);

  useEffect(() => {
    if (sortedFarms.length === 0) return;
    if (!sortedFarms.some((farm) => farm.id === selectedFarmId)) {
      setSelectedFarmId(sortedFarms[0].id);
    }
  }, [sortedFarms, selectedFarmId]);

  const requestMapFocus = (farmId, { openPopup = false, zoom = 11 } = {}) => {
    focusSeqRef.current += 1;
    setFocusRequest({ farmId, openPopup, zoom, seq: focusSeqRef.current });
  };

  const handleSelectFarm = (farm, { fromMap = false } = {}) => {
    setSelectedFarmId(farm.id);
    if (fromMap) {
      requestMapFocus(farm.id, { openPopup: true, zoom: 11 });
      const cardEl = cardRefs.current.get(farm.id);
      if (cardEl && cardEl.offsetParent !== null) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } else {
      requestMapFocus(farm.id, { openPopup: true, zoom: 11 });
    }
  };

  const handleCardHover = (farm) => {
    setHoveredFarmId(farm.id);
    requestMapFocus(farm.id, { openPopup: false, zoom: 11 });
  };

  const handleCardLeave = () => {
    setHoveredFarmId(null);
  };

  const activeSecondaryFilterCount = [
    Boolean(form.date),
    Boolean(form.guests),
    form.price !== 'any',
    form.province !== 'any',
  ].filter(Boolean).length;

  return (
    <Layout>
      <section className="view view--discovery is-active">
        <div className="page-shell">
          <section className="page-introduction">
            <div className="page-introduction__copy">
              <h1 className="page-introduction__heading">Explore local farms</h1>
              <p className="page-introduction__description">
                Search verified farms by location, experience type, price, and province.
              </p>
            </div>
          </section>

          <form
            className="discovery-filters"
            onSubmit={(event) => event.preventDefault()}
          >
            <div className="form-field discovery-filters__location">
              <label className="form-field__label" htmlFor="filter-location">
                Location
              </label>
              <LocationPicker
                id="filter-location"
                value={form.location}
                onChange={(value) => updateField('location', value)}
                farms={farms}
                placeholder="Any location"
                iconPosition="right"
                ariaLabel="Location"
              />
            </div>

            <div className={`discovery-filters__secondary${filtersShown ? ' is-open' : ''}`}>
              <div className="form-field">
                <label className="form-field__label" htmlFor="filter-date">
                  Visit date
                </label>
                <DatePickerPopover
                  id="filter-date"
                  value={form.date}
                  onChange={(value) => updateField('date', value)}
                  availableDates={availableDates}
                  iconPosition="right"
                  ariaLabel="Visit date"
                />
              </div>

              <div className="form-field discovery-filters__experience">
                <label className="form-field__label" htmlFor="filter-experience">
                  Experience
                </label>
                <CustomSelect
                  id="filter-experience"
                  value={form.experience}
                  onChange={(value) => updateField('experience', value)}
                  options={experienceOptions}
                  ariaLabel="Experience category"
                />
              </div>

              <div className="form-field form-field--guests">
                <label className="form-field__label" htmlFor="filter-guests">
                  Guests
                </label>
                <GuestsPickerPopover
                  id="filter-guests"
                  value={form.guests}
                  onChange={(value) => updateField('guests', value)}
                  ariaLabel="Guests"
                />
              </div>
            </div>

            <button className="button button--primary discovery-filters__submit" type="submit">
              <Icon className="button__icon" name="search" />
              Search farms
            </button>
          </form>

          <div
            className="discovery-category-chips"
            role="group"
            aria-label="Filter farms by category"
          >
            {experienceOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`discovery-category-chip${form.experience === option.value ? ' is-active' : ''}`}
                aria-pressed={form.experience === option.value}
                onClick={() => updateField('experience', option.value)}
              >
                <Icon className="discovery-category-chip__icon" name={option.icon} />
                <span>{option.label}</span>
              </button>
            ))}
          </div>

          <div className="filter-options">
            <span className="status-pill">
              <Icon className="status-pill__icon" name="check" />
              Verified farms only
            </span>
            <button
              className={`button button--ghost filter-options__toggle${
                activeSecondaryFilterCount > 0 ? ' has-active-filters' : ''
              }`}
              type="button"
              aria-expanded={filtersShown}
              aria-controls="price-rating-panel"
              onClick={() => setFiltersShown((value) => !value)}
            >
              <Icon className="button__icon" name="sliders" />
              <span>Filters</span>
              {activeSecondaryFilterCount > 0 && (
                <span className="filter-options__badge" aria-label={`${activeSecondaryFilterCount} active filters`}>
                  {activeSecondaryFilterCount}
                </span>
              )}
            </button>
            <p className="filter-options__note">Search verified farms by location</p>
            <button
              className="link-button"
              type="button"
              onClick={() => setForm(INITIAL_FILTERS)}
            >
              Clear filters
            </button>
          </div>

          {filtersShown && (
            <section
              className="price-rating-panel"
              id="price-rating-panel"
              aria-label="Price and province filters"
            >
              <h2 className="price-rating-panel__heading">
                Price &amp; province &middot; Refine the farms shown on your map
              </h2>

              <div className="price-rating-panel__controls">
                <div className="form-field form-field--price">
                  <label className="form-field__label" htmlFor="filter-price">
                    Price per person (PHP)
                  </label>
                  <CustomSelect
                    id="filter-price"
                    value={form.price}
                    onChange={(value) => updateField('price', value)}
                    options={priceOptions}
                    ariaLabel="Price per person (PHP)"
                  />
                </div>

                <div className="form-field form-field--rating">
                  <label className="form-field__label" htmlFor="filter-province">
                    Province
                  </label>
                  <CustomSelect
                    id="filter-province"
                    value={form.province}
                    onChange={(value) => updateField('province', value)}
                    options={provinceOptions}
                    searchable
                    searchPlaceholder="Search province..."
                    ariaLabel="Province"
                  />
                </div>

                <button
                  className="button button--primary price-rating-panel__apply"
                  type="button"
                  onClick={() => setForm((current) => ({ ...current }))}
                >
                  <Icon className="button__icon" name="search" />
                  Apply filters
                </button>
              </div>

              <p className="price-rating-panel__note">
                Combines with location, date, guests, and experience category filters in real time.
              </p>
            </section>
          )}

          {error && (
            <div className="auth-alert auth-alert--error" role="alert">
              <span>{error}</span>
              <div className="auth-alert__actions">
                <button className="auth-alert__action" type="button" onClick={loadDiscovery}>
                  Try again
                </button>
              </div>
            </div>
          )}

          <div className="discovery-mobile-toggle" role="tablist" aria-label="Discovery view">
            <button
              className={`discovery-mobile-toggle__btn${mobileView === 'list' ? ' is-active' : ''}`}
              type="button"
              role="tab"
              aria-selected={mobileView === 'list'}
              onClick={() => setMobileView('list')}
            >
              <Icon name="sliders" />
              List view ({sortedFarms.length})
            </button>
            <button
              className={`discovery-mobile-toggle__btn${mobileView === 'map' ? ' is-active' : ''}`}
              type="button"
              role="tab"
              aria-selected={mobileView === 'map'}
              onClick={() => setMobileView('map')}
            >
              <Icon name="pin" />
              Map view
            </button>
          </div>

          <div
            className={`results-layout${
              mobileView === 'map' ? ' results-layout--mobile-map' : ' results-layout--mobile-list'
            }`}
          >
            <section className="farm-results" aria-labelledby="results-heading">
              <div className="farm-results__meta">
                <h2 className="farm-results__count" id="results-heading">
                  {loading
                    ? 'Loading verified farms…'
                    : `${sortedFarms.length} ${sortedFarms.length === 1 ? 'farm' : 'farms'} available`}
                </h2>
                <div className="sort-control">
                  <span id="discovery-sort-label">Sort by:</span>
                  <CustomSelect
                    id="discovery-sort"
                    variant="compact"
                    align="right"
                    value={sortBy}
                    onChange={setSortBy}
                    options={sortOptions}
                    ariaLabel="Sort farms"
                    ariaLabelledBy="discovery-sort-label"
                  />
                </div>
              </div>

              <div className="farm-results__list">
                {loading && (
                  <p className="catalog-state" role="status">
                    Fetching approved farms and open slots…
                  </p>
                )}

                {!loading && sortedFarms.length === 0 && !error && (
                  <p className="farm-results__note">
                    No farms match your current filters. Clear filters to see all verified farms.
                  </p>
                )}

                {!loading &&
                  sortedFarms.map((farm) => (
                    <article
                      key={farm.id}
                      ref={(node) => {
                        if (node) cardRefs.current.set(farm.id, node);
                        else cardRefs.current.delete(farm.id);
                      }}
                      className={`farm-card${selectedFarmId === farm.id ? ' is-selected' : ''}`}
                      onClick={() => handleSelectFarm(farm)}
                      onMouseEnter={() => handleCardHover(farm)}
                      onMouseLeave={handleCardLeave}
                    >
                      <button
                        className="farm-card__photography"
                        type="button"
                        aria-label={`Show ${farm.name} on the map`}
                        onClick={(event) => {
                          event.stopPropagation();
                          handleSelectFarm(farm);
                        }}
                      >
                        <img
                          src={farm.photo}
                          alt=""
                          loading="lazy"
                          width="180"
                          height="151"
                          onError={handleImageFallbackError}
                        />
                      </button>
                      <div className="farm-result-information">
                        <div className="farm-result-information__topline">
                          <p className="farm-result-information__category">{farm.displayCategory}</p>
                          <p className={`rating rating--card${farm.reviewCount === 0 ? ' rating--new' : ''}`}>
                            <Icon className="rating__star" name="star" />
                            {farm.reviewCount > 0 ? (
                              <>
                                <span className="rating__score">{farm.averageRating.toFixed(1)}</span>
                                <span className="rating__count">
                                  ({farm.reviewCount}{' '}
                                  {farm.reviewCount === 1 ? 'review' : 'reviews'})
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="rating__score">5.0</span>
                                <span className="rating__count">&middot; New listing</span>
                              </>
                            )}
                          </p>
                        </div>
                        <h3 className="farm-result-information__name">{farm.name}</h3>
                        <p className="farm-result-information__location">
                          {farm.locationLabel}
                        </p>
                        <p className="farm-result-information__experience">
                          {farm.displayExperience}
                        </p>
                        <div className="availability-and-price">
                          <p className="availability-and-price__slots">
                            {farm.displaySlotsLeft > 0
                              ? `${farm.displaySlotsLeft} slots${farm.displaySlot ? ` · ${farm.displaySlot.timeLabel}` : ''}`
                              : 'Schedule coming soon'}
                          </p>
                          <p className="availability-and-price__price">
                            {farm.displayPrice != null ? (
                              <>
                                ₱{farm.displayPrice.toLocaleString('en-PH')}{' '}
                                <span className="availability-and-price__unit">/ guest</span>
                              </>
                            ) : (
                              <span className="availability-and-price__unit">View details</span>
                            )}
                          </p>
                        </div>
                        <Link
                          className="button button--ghost"
                          to={`/farm/${farm.id}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          View farm &amp; sessions
                        </Link>
                      </div>
                    </article>
                  ))}
              </div>

              {!loading && sortedFarms.length > 0 && (
                <p className="farm-results__note">
                  You&rsquo;re seeing all verified farms matching your filters.
                </p>
              )}
            </section>

            <aside className="interactive-farm-map" aria-label="Interactive map of verified farms">
              <FarmDiscoveryMap
                farms={sortedFarms}
                selectedFarmId={selectedFarmId}
                hoveredFarmId={hoveredFarmId}
                focusRequest={focusRequest}
                isVisible={mobileView === 'map'}
                onSelectFarm={handleSelectFarm}
                onHoverFarm={setHoveredFarmId}
              />
            </aside>
          </div>
        </div>
      </section>
    </Layout>
  );
}
