import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import OwnerLayout from '../../components/OwnerLayout.jsx';
import Icon from '../../components/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatPeso } from '../../lib/catalog.js';
import {
  checkInTicket,
  completeBooking,
  fetchOwnerWorkspace,
} from '../../lib/owner.js';

function normalizeLookupInput(rawValue = '') {
  const trimmed = String(rawValue).trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed?.code) return String(parsed.code).trim().toUpperCase();
      if (parsed?.ref) return String(parsed.ref).trim().toUpperCase();
    } catch {
      return trimmed.toUpperCase();
    }
  }
  return trimmed.toUpperCase();
}

function formatCheckedInTime(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-PH', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function OwnerQrCheckinPage() {
  const { account } = useAuth();
  const [farm, setFarm] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [note, setNote] = useState('');
  const [noteTone, setNoteTone] = useState('info');
  const [checkingIn, setCheckingIn] = useState(false);

  const loadWorkspace = useCallback(async () => {
    if (!account?.id) return;
    setLoading(true);
    setLoadError('');
    const { data, error } = await fetchOwnerWorkspace(account.id);
    if (error) {
      setLoadError(error.message || 'We could not load gate passes right now.');
      setLoading(false);
      return;
    }

    setFarm(data.farm);
    const loadedBookings = data.bookings || [];
    setRows(loadedBookings);
    setSelectedId((current) => {
      if (current && loadedBookings.some((item) => item.id === current)) return current;
      const firstActive = loadedBookings.find(
        (item) => item.status === 'confirmed' || item.status === 'completed'
      );
      return firstActive?.id || null;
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
        setLoadError(error.message || 'We could not load gate passes right now.');
        setLoading(false);
        return;
      }

      setFarm(data.farm);
      const loadedBookings = data.bookings || [];
      setRows(loadedBookings);
      const firstActive = loadedBookings.find(
        (item) => item.status === 'confirmed' || item.status === 'completed'
      );
      if (firstActive) {
        setSelectedId(firstActive.id);
        setCode(firstActive.ticket?.code || firstActive.ref);
      }
      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [account?.id]);

  const selected = rows.find((booking) => booking.id === selectedId) || null;
  const gateBookings = rows.filter(
    (booking) => booking.status === 'confirmed' || booking.status === 'completed'
  );
  const checkedInCount = gateBookings.filter(
    (booking) => booking.status === 'completed' || Boolean(booking.ticket?.usedAt)
  ).length;

  function handleLookup(event) {
    event.preventDefault();
    const query = normalizeLookupInput(code);
    if (!query) {
      setNote('Enter a ticket code (TKT-AGV-*) or booking reference (AGV-*).');
      setNoteTone('error');
      return;
    }

    const found = rows.find(
      (booking) =>
        booking.ref.toUpperCase() === query ||
        (booking.ticket?.code && booking.ticket.code.toUpperCase() === query)
    );

    if (!found) {
      setSelectedId(null);
      setNote(`No booking or ticket pass matched "${query}".`);
      setNoteTone('error');
      return;
    }

    setSelectedId(found.id);
    if (found.status === 'completed' || found.ticket?.usedAt) {
      setNote(
        `Already checked in${
          found.checkedInAt || found.ticket?.usedAt
            ? ` on ${formatCheckedInTime(found.checkedInAt || found.ticket?.usedAt)}`
            : ''
        }.`
      );
      setNoteTone('warning');
    } else if (found.status === 'confirmed' && found.ticket) {
      setNote('Valid pass found. Ready for gate check-in.');
      setNoteTone('success');
    } else if (found.status === 'pending') {
      setNote('This booking is still awaiting host confirmation. Confirm it in Bookings first.');
      setNoteTone('warning');
    } else {
      setNote(`Pass is not valid (${found.status}).`);
      setNoteTone('error');
    }
  }

  async function handleCheckIn() {
    if (!selected || checkingIn) return;

    if (selected.status === 'completed' || selected.ticket?.usedAt) {
      setNote(`${selected.guestName} is already checked in.`);
      setNoteTone('warning');
      return;
    }
    if (selected.status !== 'confirmed') {
      setNote(`Only confirmed bookings can be checked in (current status: ${selected.status}).`);
      setNoteTone('error');
      return;
    }

    setCheckingIn(true);
    setNote('');

    const result = selected.ticket?.id
      ? await checkInTicket(selected.ticket.id)
      : await completeBooking(selected.id);

    if (result.error) {
      setNote(result.error.message || 'Check-in failed. Please try again.');
      setNoteTone('error');
      setCheckingIn(false);
      return;
    }

    await loadWorkspace();
    setNote(`${selected.guestName} (${selected.guests} guests) checked in. Welcome to the farm!`);
    setNoteTone('success');
    setCheckingIn(false);
  }

  const isCheckedIn = Boolean(selected && (selected.status === 'completed' || selected.ticket?.usedAt));
  const isValidReady = Boolean(selected && selected.status === 'confirmed' && !isCheckedIn);

  return (
    <OwnerLayout title="QR check-in">
      <div className="console-heading">
        <div>
          <h1 className="console-heading__title">QR check-in</h1>
        </div>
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
          Loading gate passes and arrivals…
        </p>
      )}

      {!loading && !loadError && !farm && (
        <article className="console-card">
          <h2 className="console-card__title">Set up your farm profile first</h2>
          <p className="console-card__text">
            Once your farm accepts bookings and issues QR passes, you can verify and check guests in
            at the gate here.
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
          <div className="gate-station">
            <section className="scanner-card gate-scanner">
              <div>
                <p className="gate-panel__eyebrow">Gate scanner</p>
                <h2 className="console-card__title">Verify QR gate pass</h2>
              </div>
              <div className="scanner-card__viewport" aria-hidden="true">
                <span className="scanner-card__frame"></span>
                <Icon name="scan" className="scanner-card__icon" />
              </div>
              <p className="console-card__text">
                Paste a scanned QR payload or enter the ticket code (`TKT-AGV-*`) or booking
                reference (`AGV-*`) on the right.
              </p>
            </section>

            <section className="console-card gate-ticket-station">
              <div>
                <p className="gate-panel__eyebrow">Gate verification</p>
                <h2 className="console-card__title">Look up pass or booking reference</h2>
              </div>
              <form className="gate-lookup" onSubmit={handleLookup}>
                <div className="form-field">
                  <label className="form-field__label" htmlFor="checkin-ref">
                    Ticket code or booking reference
                  </label>
                  <div className="input">
                    <input
                      className="input__control"
                      id="checkin-ref"
                      type="text"
                      placeholder="TKT-AGV-8F3K92A1 or AGV-261205-001"
                      value={code}
                      onChange={(event) => setCode(event.target.value)}
                    />
                  </div>
                </div>
                <button className="button button--primary" type="submit">
                  Verify pass
                </button>
              </form>

              {note && !selected && (
                <div
                  className={`auth-alert auth-alert--${
                    noteTone === 'error' ? 'error' : noteTone === 'warning' ? 'warning' : 'success'
                  }`}
                  role="status"
                >
                  <span>{note}</span>
                </div>
              )}

              {selected && (
                <div className="selected-ticket-preview">
                  <div className="selected-ticket-preview__head">
                    <div>
                      <p className="gate-panel__eyebrow">Selected pass preview</p>
                      <h3>{selected.guestName}</h3>
                      <p className="ticket-result__ref">
                        {selected.ticket?.code
                          ? `${selected.ticket.code} · ${selected.ref}`
                          : selected.ref}
                      </p>
                    </div>
                    <span
                      className={`booking-status booking-status--${
                        isCheckedIn
                          ? 'checked-in'
                          : isValidReady
                            ? 'not-checked-in'
                            : selected.status === 'pending'
                              ? 'pending'
                              : 'cancelled'
                      }`}
                    >
                      {isCheckedIn
                        ? 'Already checked in'
                        : isValidReady
                          ? 'Valid · Not checked in'
                          : selected.status === 'pending'
                            ? 'Pending confirmation'
                            : selected.status}
                    </span>
                  </div>

                  <dl className="gate-ticket-facts">
                    <div>
                      <dt>Group size</dt>
                      <dd>
                        {selected.guests} {selected.guests === 1 ? 'guest' : 'guests'}
                      </dd>
                    </div>
                    <div>
                      <dt>Experience &amp; session</dt>
                      <dd>
                        {selected.experienceName}
                        <br />
                        {selected.slotDateLabel}
                        {selected.slotTimeRange ? ` · ${selected.slotTimeRange}` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt>Payment</dt>
                      <dd>
                        {formatPeso(selected.total)} · {selected.paymentMethodLabel}
                      </dd>
                    </div>
                  </dl>

                  <button
                    className="button button--primary selected-ticket-preview__action"
                    type="button"
                    onClick={handleCheckIn}
                    disabled={checkingIn || !isValidReady}
                  >
                    {checkingIn
                      ? 'Checking in…'
                      : isCheckedIn
                        ? 'Already checked in'
                        : isValidReady
                          ? 'Confirm check-in'
                          : 'Not ready for check-in'}
                  </button>

                  {note && (
                    <p className="ticket-result__note" role="status">
                      {note}
                    </p>
                  )}
                </div>
              )}
            </section>
          </div>

          <section className="console-card recent-arrivals-card">
            <div className="recent-arrivals-card__heading">
              <div>
                <p className="gate-panel__eyebrow">{farm.name}</p>
                <h2 className="console-card__title">Confirmed &amp; checked-in passes</h2>
              </div>
              <span className="booking-status booking-status--valid">
                {checkedInCount} checked in
              </span>
            </div>

            {gateBookings.length === 0 ? (
              <p className="console-card__text">
                No confirmed passes yet. Confirm pending bookings to issue digital QR passes.
              </p>
            ) : (
              <div className="recent-arrivals-table-wrap">
                <table className="recent-arrivals-table">
                  <thead>
                    <tr>
                      <th>Session</th>
                      <th>Guest</th>
                      <th>Pass code</th>
                      <th>Group</th>
                      <th>Experience</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gateBookings.map((arrival) => {
                      const used = arrival.status === 'completed' || Boolean(arrival.ticket?.usedAt);
                      return (
                        <tr
                          key={arrival.id}
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            setSelectedId(arrival.id);
                            setCode(arrival.ticket?.code || arrival.ref);
                            setNote('');
                          }}
                        >
                          <td>
                            {arrival.slotDateLabel}
                            {arrival.slotTimeLabel ? ` · ${arrival.slotTimeLabel}` : ''}
                          </td>
                          <td>{arrival.guestName}</td>
                          <td>{arrival.ticket?.code || arrival.ref}</td>
                          <td>{arrival.guests}</td>
                          <td>{arrival.experienceName}</td>
                          <td>
                            <span
                              className={`booking-status booking-status--${
                                used ? 'checked-in' : 'not-checked-in'
                              }`}
                            >
                              {used ? 'Checked in' : 'Not checked in'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </OwnerLayout>
  );
}
