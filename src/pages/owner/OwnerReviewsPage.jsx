import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { fetchOwnerWorkspace } from '../../lib/owner.js';
import { computeRatingSummary, fetchFarmReviews } from '../../lib/reviews.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';

export default function OwnerReviewsPage() {
  const { account } = useAuth();
  const [farm, setFarm] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!account?.id) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await fetchOwnerWorkspace(account.id);
    if (!isMountedRef.current) return;
    if (error) {
      setLoadError(sanitizeErrorMessage(error, 'We could not load your farm details right now.'));
      setLoading(false);
      return;
    }

    let farmReviews = [];
    if (data.farm?.id) {
      const { data: reviewData } = await fetchFarmReviews(data.farm.id);
      if (!isMountedRef.current) return;
      farmReviews = reviewData?.reviews || [];
    }

    setFarm(data.farm);
    setBookings(data.bookings || []);
    setReviews(farmReviews);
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
        setLoadError(sanitizeErrorMessage(error, 'We could not load your farm details right now.'));
        setLoading(false);
        return;
      }

      let farmReviews = [];
      if (data.farm?.id) {
        const { data: reviewData } = await fetchFarmReviews(data.farm.id);
        if (!active) return;
        farmReviews = reviewData?.reviews || [];
      }

      setFarm(data.farm);
      setBookings(data.bookings || []);
      setReviews(farmReviews);
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [account?.id]);

  const completedVisits = bookings.filter(
    (booking) => booking.status === 'completed' || booking.status === 'checked_in'
  );
  const ratingSummary = computeRatingSummary(reviews);

  return (
    <OwnerLayout title="Reviews">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">Reviews</h1>
        </div>
        {farm && (
          <div className="rating-summary">
            {ratingSummary.reviewCount > 0 && (
              <>
                <Icon className="rating__star" name="star" />
                <span className="rating-summary__score">{ratingSummary.averageRating.toFixed(1)}</span>
                <span className="rating-summary__count">
                  ({ratingSummary.reviewCount}{' '}
                  {ratingSummary.reviewCount === 1 ? 'review' : 'reviews'}) ·
                </span>
              </>
            )}
            <span className="rating-summary__count">
              {completedVisits.length} completed{' '}
              {completedVisits.length === 1 ? 'visit' : 'visits'}
            </span>
          </div>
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

      {loading && (
        <p className="catalog-state" role="status">
          Loading farm review status…
        </p>
      )}

      {!loading && !loadError && !farm && (
        <article className="console-card">
          <h2 className="console-card__title">Set up your farm profile first</h2>
          <p className="console-card__text">
            Complete your farm profile and host your first guests to start gathering visitor
            feedback.
          </p>
          <div>
            <Link className="button button--primary" to="/owner/farm-profile">
              Create farm profile
            </Link>
          </div>
        </article>
      )}

      {!loading && !loadError && farm && (
        <div className="owner-reviews-workspace">
          <div className="owner-review-feed">
            {reviews.length === 0 ? (
              <article className="console-card">
                <h2 className="console-card__title">No guest reviews yet</h2>
                <p className="console-card__text">
                  Verified visitor ratings and written reviews for {farm.name} will appear here once
                  guests rate their completed visits.
                </p>
                <div>
                  <Link className="button button--ghost" to="/owner/bookings">
                    View farm bookings
                  </Link>
                </div>
              </article>
            ) : (
              reviews.map((review) => (
                <article key={review.id} className="review-entry">
                  <div className="review-entry__head">
                    <span className="rating">
                      <Icon className="rating__star" name="star" />
                      {review.rating}.0
                    </span>
                    <span className="review-entry__name">{review.reviewerName}</span>
                    {review.dateLabel && (
                      <span className="review-entry__date">{review.dateLabel}</span>
                    )}
                  </div>
                  <p className="review-entry__text">
                    {review.comment || 'Verified visitor rating.'}
                  </p>
                </article>
              ))
            )}
          </div>

          <aside className="owner-review-sidebar">
            <section className="console-card">
              <h2 className="console-card__title">Recent completed visits</h2>
              {completedVisits.length === 0 ? (
                <p className="console-card__text">
                  No completed visits recorded yet. Check guests in at the gate to mark visits as
                  completed.
                </p>
              ) : (
                <ul className="arrival-list arrival-list--visits">
                  {completedVisits.slice(0, 5).map((visit) => (
                    <li key={visit.id}>
                      <span className="arrival-list__time">{visit.slotDateLabel}</span>
                      <span className="arrival-list__name">{visit.guestName}</span>
                      <span className="arrival-list__guests">{visit.experienceName}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </aside>
        </div>
      )}
    </OwnerLayout>
  );
}

