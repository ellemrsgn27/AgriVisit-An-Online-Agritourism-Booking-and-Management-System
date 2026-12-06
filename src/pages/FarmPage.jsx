import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import Icon from '../components/Icon.jsx';
import FarmLocationMap from '../components/FarmLocationMap.jsx';
import { normalizeAccountRole, useAuth } from '../context/AuthContext.jsx';
import { fetchFarmDetail } from '../lib/catalog.js';
import { fetchFarmReviews } from '../lib/reviews.js';
import { handleImageFallbackError } from '../lib/media.js';

const EMPTY_REVIEWS = {
  reviews: [],
  averageRating: null,
  reviewCount: 0,
};

export default function FarmPage() {
  const { farmId: paramFarmId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, account, role } = useAuth();
  const resolvedFarmId = paramFarmId || searchParams.get('id') || null;
  const normalizedRole = normalizeAccountRole(role || account?.role);
  const canBookAsTourist = Boolean(user && normalizedRole === 'tourist');
  const isNonTouristSignedIn = Boolean(user && normalizedRole && normalizedRole !== 'tourist');

  const [farm, setFarm] = useState(null);
  const [reviewSummary, setReviewSummary] = useState(EMPTY_REVIEWS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bookingNotice, setBookingNotice] = useState('');

  const loadFarm = useCallback(async () => {
    setLoading(true);
    setError('');

    const { data, error: fetchError } = await fetchFarmDetail(resolvedFarmId);

    if (fetchError) {
      setError('We could not load this farm right now. Please try again.');
      setFarm(null);
      setReviewSummary(EMPTY_REVIEWS);
      setLoading(false);
      return;
    }

    setFarm(data);
    if (data?.id) {
      const { data: revData } = await fetchFarmReviews(data.id);
      setReviewSummary(revData || EMPTY_REVIEWS);
    } else {
      setReviewSummary(EMPTY_REVIEWS);
    }
    setLoading(false);
  }, [resolvedFarmId]);

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setError('');

      const { data, error: fetchError } = await fetchFarmDetail(resolvedFarmId);
      if (!active) return;

      if (fetchError) {
        setError('We could not load this farm right now. Please try again.');
        setFarm(null);
        setReviewSummary(EMPTY_REVIEWS);
        setLoading(false);
        return;
      }

      setFarm(data);
      if (data?.id) {
        const { data: revData } = await fetchFarmReviews(data.id);
        if (!active) return;
        setReviewSummary(revData || EMPTY_REVIEWS);
      } else {
        setReviewSummary(EMPTY_REVIEWS);
      }
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [resolvedFarmId]);

  const firstBookable = farm?.experiences
    ?.flatMap((experience) =>
      experience.availableSlots.map((slot) => ({ experience, slot }))
    )?.[0] || null;

  function handleBookSlot(experience, slot) {
    if (!farm || !experience || !slot) return;
    const checkoutUrl = `/checkout?farmId=${encodeURIComponent(farm.id)}&experienceId=${encodeURIComponent(experience.id)}&slotId=${encodeURIComponent(slot.id)}`;

    if (!user) {
      navigate(`/login?redirect=${encodeURIComponent(checkoutUrl)}`, {
        state: {
          preferredRole: 'tourist',
          notice: 'Sign in with a tourist account to book this farm experience.',
        },
      });
      return;
    }

    if (normalizedRole !== 'tourist') {
      setBookingNotice(
        'Bookings are only available for tourist accounts. Sign out and log in as a tourist to reserve a visit.'
      );
      return;
    }

    setBookingNotice('');
    navigate(checkoutUrl, {
      state: {
        farm: {
          id: farm.id,
          name: farm.name,
          city: farm.city,
          photo: farm.photo,
        },
        experience,
        slot,
      },
    });
  }

  return (
    <Layout>
      <div className={`page-shell${!loading && farm ? ' page-shell--with-mobile-bar' : ''}`}>
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Explore farms</Link>
          <span aria-hidden="true">/</span>
          <span>{farm?.name || (loading ? 'Loading farm…' : 'Farm details')}</span>
        </nav>

        {bookingNotice && (
          <div className="auth-alert auth-alert--warning" role="status">
            <span>{bookingNotice}</span>
          </div>
        )}

        {error && (
          <div className="auth-alert auth-alert--error" role="alert">
            <span>{error}</span>
            <div className="auth-alert__actions">
              <button className="auth-alert__action" type="button" onClick={loadFarm}>
                Try again
              </button>
              <Link className="auth-alert__action" to="/">
                Back to explore farms
              </Link>
            </div>
          </div>
        )}

        {loading && (
          <p className="catalog-state" role="status">
            Loading farm profile and available sessions…
          </p>
        )}

        {!loading && !error && !farm && (
          <div className="catalog-empty">
            <h1 className="farm-hero__name">Farm not found</h1>
            <p>This farm may no longer be listed or is not yet approved for public visits.</p>
            <Link className="button button--primary" to="/">
              Explore verified farms
            </Link>
          </div>
        )}

        {!loading && farm && (
          <>
            <section className="farm-hero">
              <img
                className="farm-hero__photo"
                src={farm.photo}
                alt={`${farm.name} in ${farm.city}`}
                width="760"
                height="420"
                onError={handleImageFallbackError}
              />
              <div className="farm-hero__summary">
                <p className="farm-hero__tags">
                  <span className="booking-status booking-status--valid">Verified farm</span>
                  {farm.categories.map((categoryName) => (
                    <span className="farm-hero__category" key={categoryName}>
                      {categoryName}
                    </span>
                  ))}
                </p>
                <h1 className="farm-hero__name" id="farm-heading">{farm.name}</h1>
                <p className="farm-hero__location">
                  {farm.city} · {farm.address}
                </p>
                <p className="farm-hero__rating">
                  <Icon className="rating__star" name="star" />
                  {reviewSummary.reviewCount > 0 ? (
                    <>
                      <span>
                        {reviewSummary.averageRating.toFixed(1)} ({reviewSummary.reviewCount}{' '}
                        {reviewSummary.reviewCount === 1 ? 'review' : 'reviews'})
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  ) : (
                    <>
                      <span>5.0 · New listing</span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>
                    {farm.experienceCount} published{' '}
                    {farm.experienceCount === 1 ? 'experience' : 'experiences'} ·{' '}
                    {farm.totalSlotsLeft} open {farm.totalSlotsLeft === 1 ? 'slot' : 'slots'}
                  </span>
                </p>
                <p className="farm-hero__description">{farm.intro}</p>
                <dl className="farm-hero__facts">
                  <div>
                    <dt>Open</dt>
                    <dd>{farm.openingHoursSummary}</dd>
                  </div>
                  <div>
                    <dt>Group size</dt>
                    <dd>
                      {farm.maxGroupSize > 0
                        ? `Up to ${farm.maxGroupSize} guests`
                        : 'By session'}
                    </dd>
                  </div>
                  <div>
                    <dt>Province</dt>
                    <dd>{farm.province}</dd>
                  </div>
                </dl>
              </div>
            </section>

            <h2 className="section-heading__title farm-experiences-heading" id="farm-experiences">
              Experiences at this farm
            </h2>

            <div className="farm-layout" id="farm-experiences">
              <div className="farm-layout__main">
                {farm.experiences.length === 0 ? (
                  <p className="catalog-state">
                    No published experiences are scheduled for this farm yet.
                  </p>
                ) : (
                  farm.experiences.map((experience) => (
                    <article className="session-card session-card--experience" key={experience.id}>
                      <div className="session-card__body">
                        <p className="farm-result-information__category">
                          {experience.categoryLabel}
                        </p>
                        <h3 className="session-card__name">{experience.name}</h3>
                        <p className="session-card__meta">
                          {experience.durationLabel} · Up to {experience.maxGuests} guests
                        </p>
                        {experience.description && (
                          <p className="session-card__text">{experience.description}</p>
                        )}
                      </div>

                      <div className="session-card__aside">
                        <p className="session-card__price">
                          {experience.priceLabel} <span>/ guest</span>
                        </p>
                        <p className="session-card__slots">
                          {experience.totalSlotsLeft > 0
                            ? `${experience.totalSlotsLeft} slots left`
                            : 'Check back soon'}
                        </p>
                      </div>

                      {experience.slots.length > 0 ? (
                        <div className="session-slot-list">
                          {experience.slots.map((slot) => {
                            const isFewLeft = slot.slotsLeft > 0 && slot.slotsLeft <= 3;
                            const isFull = slot.slotsLeft <= 0;
                            return (
                              <div className="session-slot-item" key={slot.id}>
                                <div className="session-slot-item__info">
                                  <strong>{slot.dateLabel}</strong>
                                  <span>
                                    {slot.timeRangeLabel} · {slot.slotsLeft} of {slot.capacity} slots left
                                  </span>
                                </div>
                                <div className="session-slot-item__meta">
                                  <span
                                    className={`session-slot-item__pill${
                                      isFull
                                        ? ' session-slot-item__pill--full'
                                        : isFewLeft
                                          ? ' session-slot-item__pill--limited'
                                          : ''
                                    }`}
                                  >
                                    {isFull
                                      ? 'Session full'
                                      : isFewLeft
                                        ? 'Few slots left · Instant QR pass'
                                        : 'Open session · Instant QR pass'}
                                  </span>
                                </div>
                                {slot.slotsLeft > 0 ? (
                                  <button
                                    type="button"
                                    className="button button--primary session-slot-item__cta"
                                    onClick={() => handleBookSlot(experience, slot)}
                                    disabled={isNonTouristSignedIn}
                                  >
                                    {canBookAsTourist
                                      ? 'Book this slot'
                                      : isNonTouristSignedIn
                                        ? 'Tourist account required'
                                        : 'Sign in to book'}
                                  </button>
                                ) : (
                                  <span className="session-card__slots">Fully booked</span>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="session-card__slots session-card__slots--empty">
                          No open time slots scheduled yet.
                        </p>
                      )}
                    </article>
                  ))
                )}

                {farm.openingDays.length > 0 && (
                  <>
                    <h2 className="section-heading__title">Opening hours</h2>
                    <div className="farm-hours-list">
                      {farm.openingDays.map((day) => (
                        <div className="farm-hours-row" key={day.id || day.weekday}>
                          <span className="farm-hours-row__day">{day.dayName}</span>
                          <span className="farm-hours-row__hours">{day.hoursLabel}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                <div className="section-heading">
                  <h2 className="section-heading__title">What guests say</h2>
                  {reviewSummary.reviewCount > 0 && (
                    <span className="rating">
                      <Icon className="rating__star" name="star" />
                      <strong>{reviewSummary.averageRating.toFixed(1)}</strong>
                      <span>
                        ({reviewSummary.reviewCount}{' '}
                        {reviewSummary.reviewCount === 1 ? 'verified review' : 'verified reviews'})
                      </span>
                    </span>
                  )}
                </div>

                {reviewSummary.reviews.length === 0 ? (
                  <article className="review-entry">
                    <p className="review-entry__text">
                      Guest reviews will appear here after completed farm visits.
                    </p>
                  </article>
                ) : (
                  reviewSummary.reviews.map((review) => (
                    <article className="review-entry" key={review.id}>
                      <div className="review-entry__head">
                        <span className="review-entry__name">{review.reviewerName}</span>
                        <span className="rating" aria-label={`Rated ${review.rating} out of 5`}>
                          <Icon className="rating__star" name="star" />
                          {review.rating}.0
                        </span>
                        <span className="booking-status booking-status--valid">Verified visit</span>
                        {review.dateLabel && (
                          <span className="review-entry__date">{review.dateLabel}</span>
                        )}
                      </div>
                      <p className="review-entry__text">
                        {review.comment || `Rated ${review.rating} out of 5 stars.`}
                      </p>
                    </article>
                  ))
                )}
              </div>

              <aside className="farm-layout__aside">
                <div className="booking-summary">
                  <p className="booking-summary__label">Starting at</p>
                  <p className="booking-summary__total">
                    {farm.priceLabel ? (
                      <>
                        {farm.priceLabel} <span>/ guest</span>
                      </>
                    ) : (
                      'Coming soon'
                    )}
                  </p>
                  <p className="booking-summary__note">
                    {farm.nextSlot
                      ? `Next available: ${farm.nextSlot.dateLabel} · ${farm.nextSlot.timeLabel}`
                      : 'No upcoming open sessions yet'}
                  </p>
                  {firstBookable ? (
                    <button
                      type="button"
                      className="button button--primary booking-summary__cta"
                      onClick={() => handleBookSlot(firstBookable.experience, firstBookable.slot)}
                      disabled={isNonTouristSignedIn}
                    >
                      {canBookAsTourist
                        ? 'Choose a slot'
                        : isNonTouristSignedIn
                          ? 'Tourist account required'
                          : 'Sign in to book'}
                    </button>
                  ) : (
                    <a
                      className="button button--primary booking-summary__cta"
                      href="#farm-experiences"
                    >
                      View experiences
                    </a>
                  )}
                  <p className="booking-summary__note">
                    {!user
                      ? 'Sign in with a tourist account to reserve a visit and receive your digital QR pass.'
                      : isNonTouristSignedIn
                        ? 'Switch to a tourist account to book farm visits.'
                        : 'Instant QR gate pass issued once your visit is confirmed.'}
                  </p>
                </div>
                <FarmLocationMap farm={farm} />
              </aside>
            </div>
          </>
        )}
      </div>

      {!loading && farm && (
        <div className="farm-mobile-bar" role="region" aria-label="Quick farm booking">
          <div className="farm-mobile-bar__meta">
            <p className="farm-mobile-bar__price">
              {farm.priceLabel ? (
                <>
                  {farm.priceLabel} <span>/ guest</span>
                </>
              ) : (
                'View sessions'
              )}
            </p>
            <p className="farm-mobile-bar__slot">
              {farm.nextSlot
                ? `Next: ${farm.nextSlot.dateLabel} · ${farm.nextSlot.timeLabel}`
                : 'See experiences & hours'}
            </p>
          </div>
          {firstBookable ? (
            <button
              type="button"
              className="button button--primary farm-mobile-bar__cta"
              onClick={() => handleBookSlot(firstBookable.experience, firstBookable.slot)}
              disabled={isNonTouristSignedIn}
            >
              {isNonTouristSignedIn ? 'Tourist required' : 'Book experience'}
            </button>
          ) : (
            <a className="button button--primary farm-mobile-bar__cta" href="#farm-experiences">
              Book experience
            </a>
          )}
        </div>
      )}
    </Layout>
  );
}
