import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Check, Copy, Mail, MessageSquare, Phone, X } from 'lucide-react';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPeso } from '../../lib/catalog.js';
import { sanitizeErrorMessage } from '../../lib/supabase.js';
import {
  completeBooking,
  confirmOwnerBooking,
  declineOwnerBooking,
  fetchOwnerWorkspace,
} from '../../lib/owner.js';

const TABS = [
  { key: 'all', label: 'All' },
  { key: 'pending', label: 'Awaiting confirmation' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'completed', label: 'Checked in' },
  { key: 'closed', label: 'Cancelled / Declined' },
];

const STATUS_LABEL = {
  pending: 'Awaiting reply',
  confirmed: 'Confirmed',
  checked_in: 'Checked in',
  completed: 'Checked in',
  cancelled: 'Cancelled',
  declined: 'Declined',
};

const PAYMENT_STATUS_LABEL = {
  paid: 'Paid',
  pending: 'Pending',
  failed: 'Failed',
  refunded: 'Refunded',
};

function buildMessageTemplates(booking, farm) {
  const farmName = farm?.name || 'our farm';
  const farmAddress = farm?.address || [farm?.city, farm?.province].filter(Boolean).join(', ');
  const visitWhen = `${booking.slotDateLabel}${booking.slotTimeRange ? ` (${booking.slotTimeRange})` : ''}`;
  const guestFirst = booking.guestName?.split(' ')[0] || 'Guest';

  return [
    {
      id: 'confirm',
      label: 'Confirming your upcoming farm visit',
      subject: `Confirming your upcoming visit to ${farmName} (${booking.ref})`,
      body: `Hi ${guestFirst},\n\nWe're looking forward to welcoming you and your group (${booking.guests} ${booking.guests === 1 ? 'guest' : 'guests'}) to ${farmName} for ${booking.experienceName} on ${visitWhen}.\n\nBooking reference: ${booking.ref}\nPlease have your AgriVisit QR gate pass ready upon arrival. Let us know if you have any dietary notes or questions before your visit!\n\nWarm regards,\n${farmName}`,
    },
    {
      id: 'directions',
      label: 'Directions & parking reminder',
      subject: `Directions & arrival reminder for ${farmName} (${booking.ref})`,
      body: `Hi ${guestFirst},\n\nHere are quick arrival notes for your upcoming visit (${booking.ref}) on ${visitWhen}:\n\n• Location: ${farmAddress || farmName}\n• Arrival: Please arrive 10–15 minutes early so we can check in your QR pass smoothly.\n• Parking & gear: Guest parking is available near the main gate. Comfortable outdoor footwear and sun protection are recommended.\n\nSee you soon!\n${farmName}`,
    },
    {
      id: 'followup',
      label: 'Follow-up regarding your booking',
      subject: `Follow-up regarding booking ${booking.ref} at ${farmName}`,
      body: `Hi ${guestFirst},\n\nWe're reaching out regarding your AgriVisit booking ${booking.ref} for ${booking.experienceName} on ${visitWhen}.\n\nCould you please confirm if everything looks good on your end or reply if you need any adjustments?\n\nThank you,\n${farmName}`,
    },
  ];
}

function matchesTab(booking, tabKey) {
  if (tabKey === 'all') return true;
  if (tabKey === 'completed') {
    return booking.status === 'completed' || booking.status === 'checked_in';
  }
  if (tabKey === 'closed') {
    return booking.status === 'cancelled' || booking.status === 'declined';
  }
  return booking.status === tabKey;
}

export default function OwnerBookingsPage() {
  const { account } = useAuth();
  const [farm, setFarm] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [busyAction, setBusyAction] = useState('');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');

  const [messageBooking, setMessageBooking] = useState(null);
  const [activeTemplateId, setActiveTemplateId] = useState('confirm');
  const [messageSubject, setMessageSubject] = useState('');
  const [messageBody, setMessageBody] = useState('');
  const [toast, setToast] = useState('');
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const showToast = useCallback((text) => {
    setToast(text);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(''), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!messageBooking) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMessageBooking(null);
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [messageBooking]);

  const loadWorkspace = useCallback(async () => {
    if (!account?.id) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await fetchOwnerWorkspace(account.id);
    if (!isMountedRef.current) return;
    if (error) {
      setLoadError(sanitizeErrorMessage(error, 'We could not load your farm bookings right now.'));
      setLoading(false);
      return;
    }

    setFarm(data.farm);
    setRows(data.bookings || []);
    setSelectedId((current) => {
      if (current && data.bookings.some((item) => item.id === current)) return current;
      return data.bookings[0]?.id || null;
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
        setLoadError(sanitizeErrorMessage(error, 'We could not load your farm bookings right now.'));
        setLoading(false);
        return;
      }

      setFarm(data.farm);
      setRows(data.bookings || []);
      setSelectedId((current) => {
        if (current && data.bookings.some((item) => item.id === current)) return current;
        return data.bookings[0]?.id || null;
      });
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [account?.id]);

  const shown = rows.filter((booking) => matchesTab(booking, filter));
  const selected = shown.find((booking) => booking.id === selectedId) || shown[0] || null;

  const pendingCount = rows.filter((booking) => booking.status === 'pending').length;
  const confirmedCount = rows.filter((booking) => booking.status === 'confirmed').length;
  const completedCount = rows.filter(
    (booking) => booking.status === 'completed' || booking.status === 'checked_in'
  ).length;
  const activeGuestCount = rows
    .filter((booking) => booking.status !== 'cancelled' && booking.status !== 'declined')
    .reduce((sum, booking) => sum + booking.guests, 0);

  function openMessageModal(booking) {
    if (!booking) return;
    const templates = buildMessageTemplates(booking, farm);
    setMessageBooking(booking);
    setActiveTemplateId(templates[0].id);
    setMessageSubject(templates[0].subject);
    setMessageBody(templates[0].body);
  }

  function applyTemplate(template) {
    setActiveTemplateId(template.id);
    setMessageSubject(template.subject);
    setMessageBody(template.body);
  }

  function handleSendEmail() {
    if (!messageBooking) return;
    const email = messageBooking.guestEmail || '';
    const mailtoHref = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(
      messageSubject.trim() || `Booking ${messageBooking.ref}`
    )}&body=${encodeURIComponent(messageBody.trim())}`;
    window.location.href = mailtoHref;
    showToast(`Opened email composer for ${messageBooking.guestName} (${messageBooking.ref}).`);
  }

  async function handleCopyMessageAndPhone() {
    if (!messageBooking) return;
    const summaryLines = [
      `Guest: ${messageBooking.guestName}`,
      `Booking Ref: ${messageBooking.ref}`,
      messageBooking.guestPhone ? `Phone: ${messageBooking.guestPhone}` : null,
      messageBooking.guestEmail ? `Email: ${messageBooking.guestEmail}` : null,
      `Subject: ${messageSubject.trim()}`,
      '',
      messageBody.trim(),
    ]
      .filter((line) => line !== null)
      .join('\n');

    try {
      await navigator.clipboard.writeText(summaryLines);
      showToast(`Copied message & contact details for ${messageBooking.guestName}.`);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = summaryLines;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      showToast(`Copied message & contact details for ${messageBooking.guestName}.`);
    }
  }

  async function handleConfirm(booking) {
    if (busyAction) return;
    setBusyAction('confirm');
    setNotice('');
    setActionError('');

    const { data, error } = await confirmOwnerBooking(booking.id, { farmId: farm?.id });
    if (!isMountedRef.current) return;
    if (error) {
      setActionError(
        sanitizeErrorMessage(error, 'Could not confirm this booking. Please try again.')
      );
      setBusyAction('');
      return;
    }

    await loadWorkspace();
    if (!isMountedRef.current) return;
    setNotice(
      data?.ticket?.code
        ? `Booking ${booking.ref} confirmed and QR pass ${data.ticket.code} issued.`
        : `Booking ${booking.ref} confirmed.`
    );
    setBusyAction('');
  }

  async function handleDecline(booking) {
    if (busyAction) return;
    setBusyAction('decline');
    setNotice('');
    setActionError('');

    const { error } = await declineOwnerBooking(booking.id, { farmId: farm?.id });
    if (!isMountedRef.current) return;
    if (error) {
      setActionError(
        sanitizeErrorMessage(error, 'Could not decline this booking. Please try again.')
      );
      setBusyAction('');
      return;
    }

    await loadWorkspace();
    if (!isMountedRef.current) return;
    setNotice(`Booking ${booking.ref} declined and session slots released.`);
    setBusyAction('');
  }

  async function handleComplete(booking) {
    if (busyAction) return;
    setBusyAction('complete');
    setNotice('');
    setActionError('');

    const { error } = await completeBooking(booking.id, farm?.id);
    if (!isMountedRef.current) return;
    if (error) {
      setActionError(sanitizeErrorMessage(error, 'Could not mark this booking completed.'));
      setBusyAction('');
      return;
    }

    await loadWorkspace();
    if (!isMountedRef.current) return;
    setNotice(`Booking ${booking.ref} marked as checked in and completed.`);
    setBusyAction('');
  }

  const activeTemplates = messageBooking ? buildMessageTemplates(messageBooking, farm) : [];

  return (
    <OwnerLayout title="Bookings">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">Bookings</h1>
        </div>
        <span className="owner-bookings-summary">
          {rows.length} {rows.length === 1 ? 'booking' : 'bookings'}
        </span>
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
          Loading farm bookings…
        </p>
      )}

      {!loading && !loadError && !farm && (
        <article className="console-card">
          <h2 className="console-card__title">Set up your farm profile first</h2>
          <p className="console-card__text">
            Once your farm listing is created and approved, guest booking requests will appear here.
          </p>
          <div>
            <Link className="button button--primary" to="/owner/farm-profile">
              Create farm profile
            </Link>
          </div>
        </article>
      )}

      {!loading && !loadError && farm && (
        <>
          <section className="owner-kpi-grid" aria-label="Booking summary">
            <article>
              <span>Awaiting reply</span>
              <strong>{pendingCount}</strong>
            </article>
            <article>
              <span>Confirmed</span>
              <strong>{confirmedCount}</strong>
            </article>
            <article>
              <span>Checked in</span>
              <strong>{completedCount}</strong>
            </article>
            <article>
              <span>Active guests</span>
              <strong>{activeGuestCount}</strong>
            </article>
          </section>

          <div className="booking-tabs" role="tablist" aria-label="Owner booking filters">
            {TABS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={filter === tab.key}
                className={`booking-tabs__tab${filter === tab.key ? ' is-active' : ''}`}
                onClick={() => setFilter(tab.key)}
              >
                {tab.label}
                <span className="booking-tabs__count">
                  {rows.filter((booking) => matchesTab(booking, tab.key)).length}
                </span>
              </button>
            ))}
          </div>

          <div className="owner-bookings-workspace">
            <section className="owner-queue" aria-label="Booking queue">
              <h2 className="console-card__title">Booking queue</h2>
              {shown.length === 0 && (
                <p className="owner-queue__empty">No bookings in this view.</p>
              )}
              {shown.map((booking) => (
                <button
                  key={booking.id}
                  type="button"
                  className={`owner-queue-row${selected?.id === booking.id ? ' is-selected' : ''}`}
                  onClick={() => {
                    setSelectedId(booking.id);
                    setNotice('');
                    setActionError('');
                  }}
                >
                  <span className="owner-queue-row__identity">
                    <strong>{booking.guestName}</strong>
                    <small>{booking.ref}</small>
                  </span>
                  <span className="owner-queue-row__visit">
                    {booking.slotDateLabel}
                    {booking.slotTimeLabel ? ` · ${booking.slotTimeLabel}` : ''}
                    <small>
                      {booking.guests} {booking.guests === 1 ? 'guest' : 'guests'} ·{' '}
                      {booking.experienceName}
                    </small>
                  </span>
                  <span
                    className={`booking-status booking-status--${
                      booking.status === 'declined'
                        ? 'cancelled'
                        : booking.status === 'checked_in'
                          ? 'checked-in'
                          : booking.status
                    }`}
                  >
                    {STATUS_LABEL[booking.status] || booking.status}
                  </span>
                  <strong className="owner-queue-row__total">{formatPeso(booking.total)}</strong>
                </button>
              ))}
            </section>

            {selected && (
              <aside className="owner-booking-inspector">
                <p className="owner-booking-inspector__eyebrow">Selected booking detail</p>
                <h2>{selected.guestName}</h2>
                <p className="owner-booking-inspector__ref">{selected.ref}</p>
                <span
                  className={`booking-status booking-status--${
                    selected.status === 'declined'
                      ? 'cancelled'
                      : selected.status === 'checked_in'
                        ? 'checked-in'
                        : selected.status
                  }`}
                >
                  {STATUS_LABEL[selected.status] || selected.status}
                </span>
                <dl className="owner-detail-list">
                  <div>
                    <dt>Contact</dt>
                    <dd>
                      {selected.guestEmail}
                      <br />
                      {selected.guestPhone}
                    </dd>
                  </div>
                  <div>
                    <dt>Visit</dt>
                    <dd>
                      {selected.slotDateLabel}
                      {selected.slotTimeRange ? ` · ${selected.slotTimeRange}` : ''}
                      <br />
                      {selected.experienceName}
                    </dd>
                  </div>
                  <div>
                    <dt>Group &amp; payment</dt>
                    <dd>
                      {selected.guests} {selected.guests === 1 ? 'guest' : 'guests'} ·{' '}
                      {selected.totalLabel}
                      <br />
                      {selected.paymentMethodLabel} (
                      {PAYMENT_STATUS_LABEL[selected.payment?.status] || 'Pending'})
                    </dd>
                  </div>
                  <div>
                    <dt>QR gate pass</dt>
                    <dd>
                      {selected.ticket?.code
                        ? `${selected.ticket.code}${selected.ticket.usedAt ? ' · Used' : ' · Active'}`
                        : 'Not issued yet'}
                    </dd>
                  </div>
                  {selected.cancellationReason && (
                    <div>
                      <dt>Note</dt>
                      <dd>{selected.cancellationReason}</dd>
                    </div>
                  )}
                </dl>

                {selected.status === 'pending' && (
                  <div className="owner-inspector-actions">
                    <button
                      className="button button--primary"
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleConfirm(selected)}
                    >
                      {busyAction === 'confirm' ? 'Confirming…' : 'Confirm'}
                    </button>
                    <button
                      className="button button--ghost"
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleDecline(selected)}
                    >
                      {busyAction === 'decline' ? 'Declining…' : 'Decline'}
                    </button>
                    <button
                      className="button button--ghost"
                      type="button"
                      onClick={() => openMessageModal(selected)}
                    >
                      <MessageSquare size={15} strokeWidth={1.9} aria-hidden="true" />
                      Message guest
                    </button>
                  </div>
                )}

                {selected.status === 'confirmed' && (
                  <div className="owner-inspector-actions">
                    <button
                      className="button button--primary"
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => handleComplete(selected)}
                    >
                      {busyAction === 'complete' ? 'Completing…' : 'Complete & check in'}
                    </button>
                    <button
                      className="button button--ghost"
                      type="button"
                      onClick={() => openMessageModal(selected)}
                    >
                      <MessageSquare size={15} strokeWidth={1.9} aria-hidden="true" />
                      Message guest
                    </button>
                  </div>
                )}

                {selected.status !== 'pending' && selected.status !== 'confirmed' && (
                  <div className="owner-inspector-actions">
                    <button
                      className="button button--ghost"
                      type="button"
                      onClick={() => openMessageModal(selected)}
                    >
                      <MessageSquare size={15} strokeWidth={1.9} aria-hidden="true" />
                      Message guest
                    </button>
                  </div>
                )}

                {actionError && (
                  <div className="auth-alert auth-alert--error" role="alert">
                    <span>{actionError}</span>
                  </div>
                )}

                {notice && (
                  <p className="owner-action-notice" role="status">
                    {notice}
                  </p>
                )}
              </aside>
            )}
          </div>
        </>
      )}

      {messageBooking &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="guest-msg-backdrop"
            role="presentation"
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                setMessageBooking(null);
              }
            }}
          >
            <section
              className="guest-msg-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="guest-msg-title"
            >
              <header className="guest-msg-modal__head">
                <div>
                  <p className="guest-msg-modal__eyebrow">Guest messaging</p>
                  <h2 className="guest-msg-modal__title" id="guest-msg-title">
                    Message {messageBooking.guestName}
                  </h2>
                </div>
                <button
                  type="button"
                  className="guest-msg-modal__close"
                  aria-label="Close message composer"
                  onClick={() => setMessageBooking(null)}
                >
                  <X size={18} strokeWidth={2} aria-hidden="true" />
                </button>
              </header>

              <div className="guest-msg-modal__meta">
                <span className="guest-msg-chip guest-msg-chip--ref">{messageBooking.ref}</span>
                {messageBooking.guestEmail && (
                  <span className="guest-msg-chip">
                    <Mail size={13} strokeWidth={2} aria-hidden="true" />
                    {messageBooking.guestEmail}
                  </span>
                )}
                {messageBooking.guestPhone && (
                  <span className="guest-msg-chip">
                    <Phone size={13} strokeWidth={2} aria-hidden="true" />
                    {messageBooking.guestPhone}
                  </span>
                )}
              </div>

              <div className="guest-msg-templates">
                <span className="guest-msg-templates__label">Quick templates</span>
                <div className="guest-msg-templates__list">
                  {activeTemplates.map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      className={`guest-msg-template${
                        activeTemplateId === template.id ? ' is-active' : ''
                      }`}
                      onClick={() => applyTemplate(template)}
                    >
                      {template.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="guest-msg-modal__fields">
                <div className="form-field">
                  <label className="form-field__label" htmlFor="guest-msg-subject">
                    Subject
                  </label>
                  <input
                    id="guest-msg-subject"
                    className="input__control"
                    type="text"
                    value={messageSubject}
                    onChange={(event) => setMessageSubject(event.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label className="form-field__label" htmlFor="guest-msg-body">
                    Message
                  </label>
                  <textarea
                    id="guest-msg-body"
                    className="input__control guest-msg-modal__textarea"
                    rows={7}
                    value={messageBody}
                    onChange={(event) => setMessageBody(event.target.value)}
                  />
                </div>
              </div>

              <footer className="guest-msg-modal__actions">
                <button
                  type="button"
                  className="button button--primary"
                  onClick={handleSendEmail}
                  disabled={!messageBooking.guestEmail}
                >
                  <Mail size={15} strokeWidth={2} aria-hidden="true" />
                  Send via Email
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={handleCopyMessageAndPhone}
                >
                  <Copy size={15} strokeWidth={2} aria-hidden="true" />
                  Copy message &amp; phone
                </button>
                <button
                  type="button"
                  className="button button--ghost guest-msg-modal__cancel"
                  onClick={() => setMessageBooking(null)}
                >
                  Close
                </button>
              </footer>
            </section>
          </div>,
          document.body
        )}

      {toast && (
        <div className="owner-toast" role="status" aria-live="polite">
          <Check size={16} strokeWidth={2.4} aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
    </OwnerLayout>
  );
}
