import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  fetchApprovedFarms,
  fetchFarmDetail,
  formatPeso,
} from '../lib/catalog.js';
import {
  BOOKING_FEE,
  PAYMENT_OPTIONS,
  computeCancelFreeUntil,
  createTouristBooking,
  formatCancelDeadline,
  normalizePhilippineMobile,
} from '../lib/bookings.js';

function pickDefaultExperience(farm, preferredExperienceId, preferredSlotId) {
  const experiences = farm?.experiences || [];
  if (experiences.length === 0) return null;
  if (preferredExperienceId) {
    const matched = experiences.find((exp) => exp.id === preferredExperienceId);
    if (matched) return matched;
  }
  if (preferredSlotId) {
    const bySlot = experiences.find((exp) => exp.slots.some((slot) => slot.id === preferredSlotId));
    if (bySlot) return bySlot;
  }
  return experiences.find((exp) => exp.availableSlots.length > 0) || experiences[0];
}

function pickDefaultSlot(experience, preferredSlotId) {
  const slots = experience?.slots || [];
  if (slots.length === 0) return null;
  if (preferredSlotId) {
    const matched = slots.find((slot) => slot.id === preferredSlotId);
    if (matched) return matched;
  }
  return experience.availableSlots[0] || slots[0];
}

export default function CheckoutPage() {
  const { user, account, loading: authLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialFarmId =
    searchParams.get('farmId') || location.state?.farmId || location.state?.farm?.id || null;
  const initialExperienceId =
    searchParams.get('experienceId') ||
    location.state?.experienceId ||
    location.state?.experience?.id ||
    null;
  const initialSlotId =
    searchParams.get('slotId') || location.state?.slotId || location.state?.slot?.id || null;
  const draft = location.state?.checkoutDraft || null;

  const [farm, setFarm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedExperienceId, setSelectedExperienceId] = useState(initialExperienceId || '');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlotId, setSelectedSlotId] = useState(initialSlotId || '');
  const [guests, setGuests] = useState(draft?.guests ?? 2);
  const [payment, setPayment] = useState(draft?.payment || 'gcash');
  const [perkApplied, setPerkApplied] = useState(Boolean(draft?.perkApplied));

  const [firstName, setFirstName] = useState(draft?.firstName || '');
  const [lastName, setLastName] = useState(draft?.lastName || '');
  const [email, setEmail] = useState(draft?.email || '');
  const [phone, setPhone] = useState(draft?.phone || '');

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const prefilledUserRef = useRef(null);

  const loadFarmData = useCallback(
    async ({ preserveSelection = false } = {}) => {
      setLoading(true);
      setLoadError('');

      let resolvedFarm = null;
      let fetchError = null;

      if (initialFarmId) {
        const res = await fetchFarmDetail(initialFarmId);
        resolvedFarm = res.data;
        fetchError = res.error;
      } else {
        const res = await fetchApprovedFarms();
        fetchError = res.error;
        if (!res.error && res.data.length > 0) {
          resolvedFarm =
            res.data.find((candidate) =>
              candidate.experiences.some((exp) => exp.availableSlots.length > 0)
            ) || res.data[0];
        }
      }

      if (fetchError) {
        setLoadError('We could not load live session availability right now. Please try again.');
        setFarm(null);
        setLoading(false);
        return;
      }

      setFarm(resolvedFarm);

      if (resolvedFarm) {
        const preferredExpId = preserveSelection ? selectedExperienceId : initialExperienceId;
        const preferredSlotId = preserveSelection ? selectedSlotId : initialSlotId;
        const chosenExp = pickDefaultExperience(resolvedFarm, preferredExpId, preferredSlotId);
        const chosenSlot = pickDefaultSlot(chosenExp, preferredSlotId);

        setSelectedExperienceId(chosenExp?.id || '');
        setSelectedDate(chosenSlot?.slotDate || '');
        setSelectedSlotId(chosenSlot?.id || '');
      }

      setLoading(false);
    },
    [initialFarmId, initialExperienceId, initialSlotId, selectedExperienceId, selectedSlotId]
  );

  useEffect(() => {
    let active = true;

    async function run() {
      setLoading(true);
      setLoadError('');

      let resolvedFarm = null;
      let fetchError = null;

      if (initialFarmId) {
        const res = await fetchFarmDetail(initialFarmId);
        resolvedFarm = res.data;
        fetchError = res.error;
      } else {
        const res = await fetchApprovedFarms();
        fetchError = res.error;
        if (!res.error && res.data.length > 0) {
          resolvedFarm =
            res.data.find((candidate) =>
              candidate.experiences.some((exp) => exp.availableSlots.length > 0)
            ) || res.data[0];
        }
      }

      if (!active) return;

      if (fetchError) {
        setLoadError('We could not load live session availability right now. Please try again.');
        setFarm(null);
        setLoading(false);
        return;
      }

      setFarm(resolvedFarm);

      if (resolvedFarm) {
        const chosenExp = pickDefaultExperience(resolvedFarm, initialExperienceId, initialSlotId);
        const chosenSlot = pickDefaultSlot(chosenExp, initialSlotId);
        setSelectedExperienceId(chosenExp?.id || '');
        setSelectedDate(chosenSlot?.slotDate || '');
        setSelectedSlotId(chosenSlot?.id || '');
      }

      setLoading(false);
    }

    run();
    return () => {
      active = false;
    };
  }, [initialFarmId, initialExperienceId, initialSlotId]);

  useEffect(() => {
    if (!account || prefilledUserRef.current === account.id) return;
    prefilledUserRef.current = account.id;
    setFirstName((current) => current || account.first_name || '');
    setLastName((current) => current || account.last_name || '');
    setEmail((current) => current || account.email || '');
    setPhone((current) => {
      if (current) return current;
      if (!account.phone) return '';
      return normalizePhilippineMobile(account.phone) || account.phone;
    });
  }, [account]);

  const experiences = farm?.experiences || [];

  const selectedExperience = useMemo(
    () => experiences.find((exp) => exp.id === selectedExperienceId) || experiences[0] || null,
    [experiences, selectedExperienceId]
  );

  const dateOptions = useMemo(() => {
    if (!selectedExperience) return [];
    const seen = new Map();
    selectedExperience.slots.forEach((slot) => {
      if (!seen.has(slot.slotDate)) {
        seen.set(slot.slotDate, {
          slotDate: slot.slotDate,
          dateLabel: slot.dateLabel,
          totalLeft: 0,
        });
      }
      seen.get(slot.slotDate).totalLeft += slot.slotsLeft;
    });
    return Array.from(seen.values());
  }, [selectedExperience]);

  const effectiveDate = useMemo(() => {
    if (dateOptions.some((opt) => opt.slotDate === selectedDate)) {
      return selectedDate;
    }
    return dateOptions.find((opt) => opt.totalLeft > 0)?.slotDate || dateOptions[0]?.slotDate || '';
  }, [dateOptions, selectedDate]);

  const slotsForSelectedDate = useMemo(() => {
    if (!selectedExperience || !effectiveDate) return [];
    return selectedExperience.slots.filter((slot) => slot.slotDate === effectiveDate);
  }, [selectedExperience, effectiveDate]);

  const selectedSlot = useMemo(() => {
    if (slotsForSelectedDate.length === 0) return null;
    return (
      slotsForSelectedDate.find((slot) => slot.id === selectedSlotId) ||
      slotsForSelectedDate.find((slot) => slot.slotsLeft > 0) ||
      slotsForSelectedDate[0]
    );
  }, [slotsForSelectedDate, selectedSlotId]);

  const maxBookableGuests = useMemo(() => {
    if (!selectedSlot) return 0;
    const expMax = selectedExperience?.maxGuests || selectedSlot.slotsLeft;
    return Math.max(0, Math.min(selectedSlot.slotsLeft, expMax));
  }, [selectedSlot, selectedExperience]);

  useEffect(() => {
    if (maxBookableGuests <= 0) {
      setGuests(0);
    } else {
      setGuests((current) => Math.min(maxBookableGuests, Math.max(1, current || 1)));
    }
  }, [maxBookableGuests, selectedSlot?.id]);

  function handleExperienceChange(nextExperienceId) {
    setSelectedExperienceId(nextExperienceId);
    const nextExp = experiences.find((exp) => exp.id === nextExperienceId);
    const nextSlot = pickDefaultSlot(nextExp, null);
    setSelectedDate(nextSlot?.slotDate || '');
    setSelectedSlotId(nextSlot?.id || '');
    setSubmitError('');
  }

  function handleDateChange(nextDate) {
    setSelectedDate(nextDate);
    const matchingSlots = (selectedExperience?.slots || []).filter(
      (slot) => slot.slotDate === nextDate
    );
    const nextSlot = matchingSlots.find((slot) => slot.slotsLeft > 0) || matchingSlots[0] || null;
    setSelectedSlotId(nextSlot?.id || '');
    setSubmitError('');
  }

  function stepGuests(delta) {
    if (maxBookableGuests <= 0) return;
    setGuests((count) => Math.min(maxBookableGuests, Math.max(1, count + delta)));
  }

  const pricePerGuest = selectedExperience?.price ?? 0;
  const bookingFee = perkApplied ? 0 : BOOKING_FEE;
  const total = guests > 0 ? guests * pricePerGuest + bookingFee : 0;
  const cancelDeadlineLabel = selectedSlot
    ? formatCancelDeadline(computeCancelFreeUntil(selectedSlot.slotDate, selectedSlot.startsAt))
    : '';

  function validateForm() {
    const nextErrors = {};
    if (!firstName.trim()) {
      nextErrors.firstName = 'Please enter your first name.';
    }
    if (!lastName.trim()) {
      nextErrors.lastName = 'Please enter your last name.';
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!normalizePhilippineMobile(phone)) {
      nextErrors.phone = 'Enter a valid Philippine mobile number (+63 9XX XXX XXXX or 09XX XXX XXXX).';
    }
    if (!selectedSlot || maxBookableGuests <= 0) {
      nextErrors.slot = 'Please choose an open session with available slots.';
    } else if (guests < 1 || guests > maxBookableGuests) {
      nextErrors.guests = `Choose between 1 and ${maxBookableGuests} guests for this session.`;
    }
    return nextErrors;
  }

  async function handleConfirm(event) {
    event.preventDefault();
    setSubmitError('');

    if (!user) {
      navigate('/login', {
        state: {
          from: {
            pathname: location.pathname,
            search: location.search,
            state: {
              farmId: farm?.id,
              experienceId: selectedExperience?.id,
              slotId: selectedSlot?.id,
              checkoutDraft: {
                guests,
                payment,
                perkApplied,
                firstName,
                lastName,
                email,
                phone,
              },
            },
          },
          preferredRole: 'tourist',
          notice: 'Please log in with your tourist account to complete your booking.',
        },
      });
      return;
    }

    if (account && account.role !== 'tourist') {
      setSubmitError('Bookings can only be submitted from a tourist account.');
      return;
    }

    const errors = validateForm();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    const normalizedPhone = normalizePhilippineMobile(phone);
    setSubmitting(true);

    const { data, error } = await createTouristBooking({
      userId: user.id,
      farmId: farm.id,
      experienceId: selectedExperience.id,
      slotId: selectedSlot.id,
      slotDate: selectedSlot.slotDate,
      startsAt: selectedSlot.startsAt,
      guestFirstName: firstName,
      guestLastName: lastName,
      guestEmail: email,
      guestPhone: normalizedPhone,
      guests,
      pricePerGuest,
      bookingFee,
      paymentMethod: payment,
    });

    if (error) {
      setSubmitting(false);
      setSubmitError(error.message || 'We could not complete your booking. Please try again.');
      if (
        error.message?.toLowerCase().includes('slot') ||
        error.message?.toLowerCase().includes('filled')
      ) {
        loadFarmData({ preserveSelection: true });
      }
      return;
    }

    navigate('/bookings', {
      replace: true,
      state: {
        newBookingId: data.booking.id,
        newBookingRef: data.booking.ref,
      },
    });
  }

  return (
    <Layout>
      <div className="page-shell">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/discovery">Explore farms</Link>
          <span aria-hidden="true">/</span>
          {farm ? (
            <Link to={`/farm/${farm.id}`}>{farm.name}</Link>
          ) : (
            <Link to="/discovery">Farm</Link>
          )}
          <span aria-hidden="true">/</span>
          <span>Checkout</span>
        </nav>
        <h1 className="page-introduction__heading" id="checkout-heading">
          Book your farm day.
        </h1>

        {loadError && (
          <div className="auth-alert auth-alert--error" role="alert">
            <span>{loadError}</span>
            <div className="auth-alert__actions">
              <button
                className="auth-alert__action"
                type="button"
                onClick={() => loadFarmData()}
              >
                Try again
              </button>
              <Link className="auth-alert__action" to="/discovery">
                Browse farms
              </Link>
            </div>
          </div>
        )}

        {loading && (
          <p className="catalog-state" role="status">
            Loading live farm sessions and available slots…
          </p>
        )}

        {!loading && !loadError && (!farm || experiences.length === 0) && (
          <div className="catalog-empty">
            <p>No bookable experiences are available for this farm right now.</p>
            <Link className="button button--primary" to="/discovery">
              Explore verified farms
            </Link>
          </div>
        )}

        {!loading && farm && selectedExperience && (
          <form className="checkout-layout" id="checkout-form" onSubmit={handleConfirm} noValidate>
            <div className="checkout-layout__form">
              {!authLoading && !user && (
                <div className="auth-alert auth-alert--warning" role="status">
                  <span>
                    Sign in to a tourist account to confirm your booking. Your selected slot and
                    guest details will be kept when you return.
                  </span>
                </div>
              )}

              {submitError && (
                <div className="auth-alert auth-alert--error" role="alert">
                  <span>{submitError}</span>
                </div>
              )}

              <section className="checkout-section">
                <h2 className="checkout-section__title">01 · Your visit</h2>

                {experiences.length > 1 && (
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="checkout-experience">
                      Experience
                    </label>
                    <select
                      className="input__control"
                      id="checkout-experience"
                      value={selectedExperience.id}
                      onChange={(event) => handleExperienceChange(event.target.value)}
                      disabled={submitting}
                    >
                      {experiences.map((exp) => (
                        <option key={exp.id} value={exp.id}>
                          {exp.name} · {exp.priceLabel} / guest
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {dateOptions.length > 0 ? (
                  <div className="form-row">
                    <div className="form-field">
                      <label className="form-field__label" htmlFor="checkout-date">
                        Visit date
                      </label>
                      <select
                        className="input__control"
                        id="checkout-date"
                        value={effectiveDate}
                        onChange={(event) => handleDateChange(event.target.value)}
                        disabled={submitting}
                      >
                        {dateOptions.map((option) => (
                          <option key={option.slotDate} value={option.slotDate}>
                            {option.dateLabel}
                            {option.totalLeft <= 0 ? ' (Full)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-field">
                      <label className="form-field__label" htmlFor="checkout-session">
                        Session
                      </label>
                      <select
                        className="input__control"
                        id="checkout-session"
                        value={selectedSlot?.id || ''}
                        onChange={(event) => {
                          setSelectedSlotId(event.target.value);
                          setSubmitError('');
                        }}
                        disabled={submitting || slotsForSelectedDate.length === 0}
                      >
                        {slotsForSelectedDate.map((slot) => (
                          <option
                            key={slot.id}
                            value={slot.id}
                            disabled={slot.slotsLeft <= 0}
                          >
                            {slot.timeRangeLabel} ·{' '}
                            {slot.slotsLeft > 0
                              ? `${slot.slotsLeft} ${slot.slotsLeft === 1 ? 'slot' : 'slots'} left`
                              : 'Fully booked'}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <p className="catalog-state">
                    No open dates are scheduled for this experience yet.
                  </p>
                )}

                {fieldErrors.slot && (
                  <p className="checkout-field-error" role="alert">
                    {fieldErrors.slot}
                  </p>
                )}

                <div className="form-field form-field--guests">
                  <span className="form-field__label">Guests</span>
                  <div className="guest-stepper" id="guest-stepper">
                    <button
                      className="guest-stepper__button"
                      type="button"
                      onClick={() => stepGuests(-1)}
                      disabled={submitting || guests <= 1 || maxBookableGuests <= 0}
                      aria-label="Remove a guest"
                    >
                      −
                    </button>
                    <output className="guest-stepper__value" id="guest-count" aria-live="polite">
                      {guests}
                    </output>
                    <button
                      className="guest-stepper__button"
                      type="button"
                      onClick={() => stepGuests(1)}
                      disabled={submitting || guests >= maxBookableGuests || maxBookableGuests <= 0}
                      aria-label="Add a guest"
                    >
                      +
                    </button>
                    <span className="guest-stepper__note">
                      {selectedSlot
                        ? selectedSlot.slotsLeft > 0
                          ? `${selectedSlot.slotsLeft} ${
                              selectedSlot.slotsLeft === 1 ? 'slot' : 'slots'
                            } left for this session`
                          : 'No slots left for this session'
                        : 'Select an available session'}
                    </span>
                  </div>
                  {fieldErrors.guests && (
                    <p className="checkout-field-error" role="alert">
                      {fieldErrors.guests}
                    </p>
                  )}
                </div>
              </section>

              <section className="checkout-section">
                <h2 className="checkout-section__title">02 · Who is coming</h2>
                <div className="form-row">
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="checkout-first">
                      First name
                    </label>
                    <input
                      className="input__control"
                      id="checkout-first"
                      type="text"
                      autoComplete="given-name"
                      placeholder="Juan"
                      value={firstName}
                      onChange={(event) => {
                        setFirstName(event.target.value);
                        if (fieldErrors.firstName) {
                          setFieldErrors((prev) => ({ ...prev, firstName: '' }));
                        }
                      }}
                      disabled={submitting}
                      required
                    />
                    {fieldErrors.firstName && (
                      <p className="checkout-field-error" role="alert">
                        {fieldErrors.firstName}
                      </p>
                    )}
                  </div>
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="checkout-last">
                      Last name
                    </label>
                    <input
                      className="input__control"
                      id="checkout-last"
                      type="text"
                      autoComplete="family-name"
                      placeholder="Dela Cruz"
                      value={lastName}
                      onChange={(event) => {
                        setLastName(event.target.value);
                        if (fieldErrors.lastName) {
                          setFieldErrors((prev) => ({ ...prev, lastName: '' }));
                        }
                      }}
                      disabled={submitting}
                      required
                    />
                    {fieldErrors.lastName && (
                      <p className="checkout-field-error" role="alert">
                        {fieldErrors.lastName}
                      </p>
                    )}
                  </div>
                </div>
                <div className="form-field">
                  <label className="form-field__label" htmlFor="checkout-email">
                    Email address
                  </label>
                  <input
                    className="input__control"
                    id="checkout-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({ ...prev, email: '' }));
                      }
                    }}
                    disabled={submitting}
                    required
                  />
                  {fieldErrors.email && (
                    <p className="checkout-field-error" role="alert">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>
                <div className="form-field">
                  <label className="form-field__label" htmlFor="checkout-phone">
                    Mobile number
                  </label>
                  <input
                    className="input__control"
                    id="checkout-phone"
                    type="tel"
                    autoComplete="tel"
                    placeholder="+63 917 000 0000 or 0917 000 0000"
                    value={phone}
                    onChange={(event) => {
                      setPhone(event.target.value);
                      if (fieldErrors.phone) {
                        setFieldErrors((prev) => ({ ...prev, phone: '' }));
                      }
                    }}
                    disabled={submitting}
                    required
                  />
                  {fieldErrors.phone && (
                    <p className="checkout-field-error" role="alert">
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>
              </section>

              <section className="checkout-section">
                <h2 className="checkout-section__title">03 · Payment</h2>
                {PAYMENT_OPTIONS.map((option) => (
                  <label
                    className={`payment-option${payment === option.value ? ' is-selected' : ''}`}
                    key={option.value}
                  >
                    <input
                      type="radio"
                      name="payment"
                      value={option.value}
                      checked={payment === option.value}
                      onChange={() => setPayment(option.value)}
                      disabled={submitting}
                    />
                    <span className="payment-option__body">
                      <span className="payment-option__name">{option.name}</span>
                      <span className="payment-option__note">{option.note}</span>
                    </span>
                  </label>
                ))}
              </section>
            </div>

            <aside className="checkout-layout__summary">
              <div className="booking-summary">
                <p className="booking-summary__label">Your farm day</p>
                <div className="booking-summary__farm">
                  <div>
                    <p className="booking-summary__name">{farm.name}</p>
                    <p className="booking-summary__note">{selectedExperience.name}</p>
                  </div>
                </div>
                <dl className="booking-summary__lines">
                  <div>
                    <dt>Date</dt>
                    <dd>{selectedSlot ? selectedSlot.dateLabel : 'No open date'}</dd>
                  </div>
                  <div>
                    <dt>Time</dt>
                    <dd>{selectedSlot ? selectedSlot.timeRangeLabel : '—'}</dd>
                  </div>
                  <div>
                    <dt>Guests</dt>
                    <dd>
                      {guests} {guests === 1 ? 'guest' : 'guests'}
                    </dd>
                  </div>
                  <div>
                    <dt>Price per guest</dt>
                    <dd>{formatPeso(pricePerGuest)}</dd>
                  </div>
                  <div>
                    <dt>Booking fee</dt>
                    <dd>{formatPeso(bookingFee)}</dd>
                  </div>
                  {perkApplied && (
                    <div className="booking-summary__discount-row">
                      <dt>Harvester Level 2 perk</dt>
                      <dd>-{formatPeso(BOOKING_FEE)}</dd>
                    </div>
                  )}
                </dl>
                <label className={`booking-summary__perk${perkApplied ? ' is-applied' : ''}`}>
                  <input
                    type="checkbox"
                    checked={perkApplied}
                    onChange={(event) => setPerkApplied(event.target.checked)}
                    disabled={submitting}
                  />
                  <span>Apply Harvester Level 2 Perk</span>
                </label>
                <div className="booking-summary__total-row">
                  <p>Total</p>
                  <p>{formatPeso(total)}</p>
                </div>
                <button
                  className="button button--primary booking-summary__cta"
                  type="submit"
                  disabled={submitting || !selectedSlot || maxBookableGuests <= 0}
                >
                  {submitting
                    ? 'Submitting booking…'
                    : user
                      ? 'Confirm booking'
                      : 'Log in to confirm booking'}
                </button>
                {cancelDeadlineLabel && (
                  <p className="booking-summary__note">
                    Free cancellation until {cancelDeadlineLabel}.
                  </p>
                )}
              </div>
            </aside>
          </form>
        )}
      </div>
    </Layout>
  );
}
