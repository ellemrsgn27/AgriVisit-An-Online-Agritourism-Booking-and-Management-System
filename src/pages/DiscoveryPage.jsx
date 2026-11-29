import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import FarmDiscoveryMap from '../components/FarmDiscoveryMap.jsx';

const FARMS = [
  {
    id: 'hiraya',
    categoryKey: 'fruit-picking',
    category: 'Fruit picking',
    rating: '4.9',
    reviews: 128,
    name: 'Hiraya Family Farm',
    location: 'Lipa, Batangas',
    distance: '12 km away',
    experience: 'Orchard walk & calamansi picking',
    slots: '8 slots',
    time: '9:00 AM',
    price: 650,
    latitude: 13.9411,
    longitude: 121.1631,
    photo: '/images/story/farm-growers.jpg',
  },
  {
    id: 'luntian',
    categoryKey: 'farm-to-table',
    category: 'Farm-to-table',
    rating: '4.8',
    reviews: 86,
    name: 'Luntian Grove',
    location: 'Silang, Cavite',
    distance: '38 km away',
    experience: 'From garden to lunch table',
    slots: '6 slots',
    time: '11:00 AM',
    price: 950,
    latitude: 14.2306,
    longitude: 120.9746,
    photo: '/images/story/farm-landscape.jpg',
  },
  {
    id: 'bukid',
    categoryKey: 'workshops',
    category: 'Workshops',
    rating: '4.9',
    reviews: 64,
    name: 'Bukid & Bloom',
    location: 'San Pablo, Laguna',
    distance: '28 km away',
    experience: 'Grow a little, learn a lot',
    slots: '10 slots',
    time: '10:00 AM',
    price: 450,
    latitude: 14.0683,
    longitude: 121.3256,
    photo: '/images/story/farm-landscape.jpg',
  },
  {
    id: 'sinta',
    categoryKey: 'farm-tours',
    category: 'Farm tours',
    rating: '4.7',
    reviews: 52,
    name: 'Sinta Hills Farm',
    location: 'Cuenca, Batangas',
    distance: '21 km away',
    experience: 'A walk through the working farm',
    slots: '12 slots',
    time: '2:00 PM',
    price: 350,
    latitude: 13.9036,
    longitude: 121.0507,
    photo: '/images/story/farm-growers.jpg',
  },
];

const sortOptions = [
  { value: 'recommended', label: 'Recommended' },
  { value: 'rating', label: 'Highest rated' },
  { value: 'price-asc', label: 'Price: Low to high' },
  { value: 'price-desc', label: 'Price: High to low' },
  { value: 'slots', label: 'Most available slots' },
];

export default function DiscoveryPage() {
  const [selectedFarmId, setSelectedFarmId] = useState(FARMS[0].id);
  const [hoveredFarmId, setHoveredFarmId] = useState(null);
  const [focusRequest, setFocusRequest] = useState(null);
  const [mobileView, setMobileView] = useState('list');
  const [filtersShown, setFiltersShown] = useState(true);
  const [sortBy, setSortBy] = useState('recommended');
  const [form, setForm] = useState({
    location: 'Any location',
    date: 'Sat, 14 November 2026',
    experience: 'all',
    guests: '3 adults',
    price: 'any',
    rating: 'any',
  });
  const cardRefs = useRef(new Map());
  const focusSeqRef = useRef(0);

  const updateField = (field, value) => setForm((current) => ({ ...current, [field]: value }));

  const sortedFarms = useMemo(() => {
    const query = form.location.trim().toLowerCase();
    const filtered = FARMS.filter((farm) => {
      if (query && query !== 'any location') {
        const haystack = `${farm.name} ${farm.location} ${farm.experience}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (form.experience !== 'all' && farm.categoryKey !== form.experience) return false;
      if (form.price === 'under-500' && farm.price >= 500) return false;
      if (form.price === '500-800' && (farm.price < 500 || farm.price > 800)) return false;
      if (form.price === 'over-800' && farm.price <= 800) return false;
      if (form.rating !== 'any' && Number(farm.rating) < Number(form.rating)) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'rating') return Number(b.rating) - Number(a.rating);
      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      if (sortBy === 'slots') return Number.parseInt(b.slots, 10) - Number.parseInt(a.slots, 10);
      return 0;
    });
  }, [form.experience, form.location, form.price, form.rating, sortBy]);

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

  return (
    <Layout>
      <section className="view view--discovery is-active">
        <div className="page-shell">
          <section className="page-introduction">
            <div className="page-introduction__copy">
              <h1 className="page-introduction__heading">Explore local farms</h1>
              <p className="page-introduction__description">
                Search verified farms by location, experience type, price, and rating.
              </p>
            </div>
          </section>

          <form
            className="discovery-filters"
            onSubmit={(event) => event.preventDefault()}
          >
            <div className="form-field">
              <label className="form-field__label" htmlFor="filter-location">
                Location
              </label>
              <div className="input">
                <input
                  className="input__control"
                  id="filter-location"
                  type="text"
                  autoComplete="off"
                  value={form.location}
                  onChange={(event) => updateField('location', event.target.value)}
                />
                <Icon className="input__icon" name="pin" />
              </div>
            </div>

            <div className="form-field">
              <label className="form-field__label" htmlFor="filter-date">
                Visit date
              </label>
              <div className="input">
                <input
                  className="input__control"
                  id="filter-date"
                  type="text"
                  autoComplete="off"
                  value={form.date}
                  onChange={(event) => updateField('date', event.target.value)}
                />
                <Icon className="input__icon" name="calendar" />
              </div>
            </div>

            <div className="form-field">
              <label className="form-field__label" htmlFor="filter-experience">
                Experience
              </label>
              <div className="input input--select">
                <select
                  className="input__control"
                  id="filter-experience"
                  value={form.experience}
                  onChange={(event) => updateField('experience', event.target.value)}
                >
                  <option value="all">All categories</option>
                  <option value="fruit-picking">Fruit picking</option>
                  <option value="farm-to-table">Farm-to-table</option>
                  <option value="workshops">Workshops</option>
                  <option value="farm-tours">Farm tours</option>
                </select>
                <Icon className="input__icon" name="chevron" />
              </div>
            </div>

            <div className="form-field form-field--guests">
              <label className="form-field__label" htmlFor="filter-guests">
                Guests
              </label>
              <div className="input">
                <input
                  className="input__control"
                  id="filter-guests"
                  type="text"
                  autoComplete="off"
                  value={form.guests}
                  onChange={(event) => updateField('guests', event.target.value)}
                />
                <Icon className="input__icon" name="users" />
              </div>
            </div>

            <button className="button button--primary discovery-filters__submit" type="submit">
              <Icon className="button__icon" name="search" />
              Search farms
            </button>
          </form>

          <div className="filter-options">
            <span className="status-pill">
              <Icon className="status-pill__icon" name="check" />
              Available slots only
            </span>
            <button
              className="button button--ghost filter-options__toggle"
              type="button"
              aria-expanded={filtersShown}
              aria-controls="price-rating-panel"
              onClick={() => setFiltersShown((value) => !value)}
            >
              <Icon className="button__icon" name="sliders" />
              <span>{filtersShown ? 'Filters shown' : 'Show filters'}</span>
            </button>
            <p className="filter-options__note">Search verified farms by location</p>
            <button
              className="link-button"
              type="button"
              onClick={() =>
                setForm({
                  location: 'Any location',
                  date: 'Sat, 14 November 2026',
                  experience: 'all',
                  guests: '3 adults',
                  price: 'any',
                  rating: 'any',
                })
              }
            >
              Clear filters
            </button>
          </div>

          {filtersShown && (
            <section
              className="price-rating-panel"
              id="price-rating-panel"
              aria-label="Price and rating filters"
            >
              <h2 className="price-rating-panel__heading">
                Price &amp; rating &middot; Refine the farms shown on your map
              </h2>

              <div className="price-rating-panel__controls">
                <div className="form-field form-field--price">
                  <label className="form-field__label" htmlFor="filter-price">
                    Price per person (PHP)
                  </label>
                  <div className="input input--select">
                    <select
                      className="input__control"
                      id="filter-price"
                      value={form.price}
                      onChange={(event) => updateField('price', event.target.value)}
                    >
                      <option value="any">Any price</option>
                      <option value="under-500">Under ₱500</option>
                      <option value="500-800">₱500 to ₱800</option>
                      <option value="over-800">Over ₱800</option>
                    </select>
                    <Icon className="input__icon" name="chevron" />
                  </div>
                </div>

                <div className="form-field form-field--rating">
                  <label className="form-field__label" htmlFor="filter-rating">
                    Minimum rating
                  </label>
                  <div className="input input--select">
                    <select
                      className="input__control"
                      id="filter-rating"
                      value={form.rating}
                      onChange={(event) => updateField('rating', event.target.value)}
                    >
                      <option value="any">All ratings</option>
                      <option value="4.5">4.5 and up</option>
                      <option value="4.8">4.8 and up</option>
                    </select>
                    <Icon className="input__icon" name="chevron" />
                  </div>
                </div>

                <button className="button button--primary price-rating-panel__apply" type="button">
                  <Icon className="button__icon" name="search" />
                  Apply filters
                </button>
              </div>

              <p className="price-rating-panel__note">
                Combines with location and experience filters. Any price and all ratings are
                selected, so the four current results remain unchanged.
              </p>
            </section>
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
                  {sortedFarms.length} {sortedFarms.length === 1 ? 'farm' : 'farms'} available
                </h2>
                <label className="sort-control"><span>Sort by:</span><span className="sort-control__select-wrap"><select className="sort-control__select" value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort farms">{sortOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select><span className="sort-control__chevron" aria-hidden="true">⌄</span></span></label>
              </div>

              <div className="farm-results__list">
                {sortedFarms.length === 0 && (
                  <p className="farm-results__note">
                    No farms match your current filters. Clear filters to see all verified farms.
                  </p>
                )}
                {sortedFarms.map((farm) => (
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
                      />
                    </button>
                    <div className="farm-result-information">
                      <div className="farm-result-information__topline">
                        <p className="farm-result-information__category">{farm.category}</p>
                        <p className="rating">
                          <Icon className="rating__star" name="star" />
                          {farm.rating} ({farm.reviews})
                        </p>
                      </div>
                      <h3 className="farm-result-information__name">{farm.name}</h3>
                      <p className="farm-result-information__location">
                        {farm.location} &middot; {farm.distance}
                      </p>
                      <p className="farm-result-information__experience">{farm.experience}</p>
                      <div className="availability-and-price">
                        <p className="availability-and-price__slots">
                          {farm.slots} &middot; {farm.time}
                        </p>
                        <p className="availability-and-price__price">
                          ₱{farm.price}{' '}
                          <span className="availability-and-price__unit">/ guest</span>
                        </p>
                      </div>
                      <Link
                        className="button button--ghost"
                        to="/farm"
                        onClick={(event) => event.stopPropagation()}
                      >
                        View farm &amp; sessions
                      </Link>
                    </div>
                  </article>
                ))}
              </div>

              <p className="farm-results__note">
                You&rsquo;re seeing all farms matching your filters. Try a wider area for more.
              </p>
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
