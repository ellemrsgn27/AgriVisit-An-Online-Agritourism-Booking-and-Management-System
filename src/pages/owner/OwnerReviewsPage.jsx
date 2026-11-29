import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import { AviEmblem } from '../../components/AviOwnerDrawer.jsx';
import Icon from '../../components/Icon.jsx';
import { farm, reviews as initial } from '../../services/agriData.js';
import { draftReviewReply } from '../../services/aviService.js';

const tabs = [
  { key: 'all', label: 'All' },
  { key: 'reply', label: 'Needs a reply' },
  { key: 'waiting', label: 'Awaiting moderation' },
];

export default function OwnerReviewsPage() {
  const [items, setItems] = useState(initial);
  const [filter, setFilter] = useState('all');
  const [draftsByReview, setDraftsByReview] = useState({});
  const [openComposers, setOpenComposers] = useState({});
  const [draftingId, setDraftingId] = useState(null);
  const [replySentId, setReplySentId] = useState(null);
  const [replies, setReplies] = useState([]);
  const [replyTo, setReplyTo] = useState(initial.find((review) => review.status === 'waiting')?.id ?? initial[0].id);

  const shown = items.filter((r) => {
    if (filter === 'all') return true;
    if (filter === 'waiting') return r.status === 'waiting';
    return r.status === 'published';
  });

  const activeSidebarReply = draftsByReview[replyTo] || '';

  function publish(id) {
    setItems((list) => list.map((r) => (r.id === id ? { ...r, status: 'published' } : r)));
  }

  function updateDraft(reviewId, value) {
    setDraftsByReview((current) => ({ ...current, [reviewId]: value }));
    if (replySentId === reviewId) setReplySentId(null);
  }

  function toggleInlineReply(reviewId) {
    setReplyTo(reviewId);
    setOpenComposers((current) => ({ ...current, [reviewId]: !current[reviewId] }));
    setReplySentId(null);
  }

  async function handleDraftReply(review) {
    if (draftingId !== null) return;
    setDraftingId(review.id);
    setReplyTo(review.id);
    setOpenComposers((current) => ({ ...current, [review.id]: true }));
    setReplySentId(null);
    try {
      const result = await draftReviewReply({ review, farmContext: farm });
      setDraftsByReview((current) => ({ ...current, [review.id]: result.reply }));
    } finally {
      setDraftingId(null);
    }
  }

  function submitReply(reviewId, event) {
    event.preventDefault();
    const text = (draftsByReview[reviewId] || '').trim();
    if (!text) return;
    setReplies((list) => [{ id: Date.now(), reviewId, text }, ...list]);
    setDraftsByReview((current) => ({ ...current, [reviewId]: '' }));
    setReplySentId(reviewId);
  }

  return (
    <OwnerLayout title="Reviews">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">Reviews</h1>
        </div>
        <div className="rating-summary">
          <span className="rating-summary__highlight">
            <span aria-hidden="true">★</span>
            <span className="rating-summary__score">4.9</span>
          </span>
          <span className="rating-summary__count">128 reviews</span>
        </div>
      </div>

      <div className="owner-reviews-workspace">
        <div className="owner-review-feed">
          <div className="booking-tabs" role="tablist" aria-label="Review filters">
            {tabs.map((t) => {
              const count = items.filter((r) => {
                if (t.key === 'all') return true;
                if (t.key === 'waiting') return r.status === 'waiting';
                return r.status === 'published';
              }).length;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === t.key}
                  className={`booking-tabs__tab${filter === t.key ? ' is-active' : ''}`}
                  onClick={() => setFilter(t.key)}
                >
                  {t.label} <span className="booking-tabs__count">{count}</span>
                </button>
              );
            })}
          </div>

          <div className="review-admin-list">
            {shown.map((r) => {
              const cardDraft = draftsByReview[r.id] || '';
              const isComposerOpen = Boolean(openComposers[r.id]);
              const isDrafting = draftingId === r.id;
              const cardReplies = replies.filter((item) => item.reviewId === r.id);

              return (
                <article key={r.id} className="review-admin-row">
                  <div className="review-admin-row__head">
                    <span className="console-account__avatar">{r.initials}</span>
                    <div>
                      <p className="review-admin-row__name">{r.name}</p>
                      <p className="review-admin-row__meta">{r.experience} &middot; {r.date}</p>
                    </div>
                    <p className="rating">
                      <Icon name="star" className="rating__star" /> {r.rating.toFixed(1)}
                    </p>
                  </div>
                  <p className="review-admin-row__text">{r.text}</p>
                  <div className="review-admin-row__actions">
                    <button
                      className="button button--ghost"
                      type="button"
                      onClick={() => toggleInlineReply(r.id)}
                    >
                      Reply
                    </button>
                    <button
                      className={`avi-inline-button${isDrafting ? ' is-drafting' : ''}`}
                      type="button"
                      disabled={draftingId !== null}
                      onClick={() => handleDraftReply(r)}
                    >
                      {isDrafting ? (
                        <>
                          <Loader2 className="avi-spinner" size={15} strokeWidth={2} aria-hidden="true" />
                          Drafting…
                        </>
                      ) : (
                        <>
                          <AviEmblem className="avi-sparkle-icon" size={15} />
                          Draft reply with AVI
                        </>
                      )}
                    </button>
                    {r.status === 'published' ? (
                      <span className="booking-status booking-status--valid">Published</span>
                    ) : (
                      <button className="review-publish-button" type="button" onClick={() => publish(r.id)}>
                        Publish review
                      </button>
                    )}
                  </div>

                  {isComposerOpen && (
                    <form className="review-inline-reply" onSubmit={(event) => submitReply(r.id, event)}>
                      <label className="form-field__label" htmlFor={`review-reply-${r.id}`}>
                        Reply to {r.name}
                      </label>
                      <textarea
                        id={`review-reply-${r.id}`}
                        className="input__control"
                        rows="3"
                        value={cardDraft}
                        onChange={(event) => updateDraft(r.id, event.target.value)}
                        placeholder={isDrafting ? 'AVI is drafting a warm host reply…' : 'Write your response or draft with AVI…'}
                        disabled={isDrafting}
                      />
                      <div className="review-inline-reply__actions">
                        <button
                          className="button button--primary"
                          type="submit"
                          disabled={isDrafting || !cardDraft.trim()}
                        >
                          Send reply
                        </button>
                        <button
                          className="button button--ghost"
                          type="button"
                          onClick={() => setOpenComposers((current) => ({ ...current, [r.id]: false }))}
                        >
                          Close
                        </button>
                      </div>
                      {replySentId === r.id && (
                        <p className="owner-action-notice" role="status">
                          Reply saved for {r.name}.
                        </p>
                      )}
                    </form>
                  )}

                  {cardReplies.length > 0 && (
                    <div className="review-saved-replies">
                      {cardReplies.map((item) => (
                        <div key={item.id} className="review-saved-reply">
                          <span className="review-saved-reply__label">Host reply</span>
                          <p>{item.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>

        <aside className="owner-review-sidebar">
          <section className="console-card rating-breakdown-card">
            <h2 className="console-card__title">Rating breakdown</h2>
            {[5, 4, 3, 2, 1].map((stars) => {
              const count = items.filter((review) => Math.round(review.rating) === stars).length;
              const percent = items.length ? (count / items.length) * 100 : 0;
              return (
                <div className="rating-breakdown-row" key={stars}>
                  <span>{stars} star</span>
                  <div className="rating-breakdown-track">
                    <span style={{ width: `${percent}%` }} />
                  </div>
                  <strong>{count}</strong>
                </div>
              );
            })}
          </section>

          <form className="console-card owner-reply-composer" onSubmit={(event) => submitReply(replyTo, event)}>
            <h2 className="console-card__title">Reply to guest</h2>
            <label className="form-field__label" htmlFor="reply-review">Choose a review</label>
            <select
              className="owner-reply-composer__select"
              id="reply-review"
              value={replyTo}
              onChange={(event) => {
                setReplyTo(Number(event.target.value));
                setReplySentId(null);
              }}
            >
              {items.map((review) => (
                <option key={review.id} value={review.id}>
                  {review.name} · {review.experience}
                </option>
              ))}
            </select>
            <label className="form-field__label" htmlFor="guest-reply">Your reply</label>
            <textarea
              id="guest-reply"
              rows="5"
              value={activeSidebarReply}
              onChange={(event) => updateDraft(replyTo, event.target.value)}
              placeholder="Thank your guest or share a helpful follow-up…"
            />
            <button className="button button--primary" type="submit" disabled={!activeSidebarReply.trim()}>
              Send reply
            </button>
            {replySentId === replyTo && (
              <p className="owner-action-notice" role="status">
                Reply saved for the selected guest.
              </p>
            )}
            {replies
              .filter((item) => item.reviewId === replyTo)
              .map((item) => (
                <p className="owner-reply-saved" key={item.id}>
                  {item.text}
                </p>
              ))}
          </form>
        </aside>
      </div>
    </OwnerLayout>
  );
}
