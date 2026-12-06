import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout.jsx';
import CustomSelect from '../components/CustomSelect.jsx';
import { normalizeAccountRole, useAuth } from '../context/AuthContext.jsx';
import { sanitizeErrorMessage } from '../lib/supabase.js';
import {
  fetchApprovedFarms,
  fetchFarmDetail,
  formatPeso,
} from '../lib/catalog.js';
import {
  BOOKING_FEE,
  HARVESTER_LEVEL_2_MIN_VISITS,
  PAYMENT_OPTIONS,
  computeCancelFreeUntil,
  createTouristBooking,
  fetchTouristCompletedVisitCount,
  formatCancelDeadline,
  isSlotInPast,
  isValidEmail,
  isValidGuestName,
  normalizePhilippineMobile,
} from '../lib/bookings.js';

function getUpcomingSlots(experience) {
  return (experience?.slots || []).filter(
    (slot) => !isSlotInPast(slot.slotDate, slot.startsAt)
  );
}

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
  return (
    experiences.find((exp) => getUpcomingSlots(exp).some((slot) => slot.slotsLeft > 0)) ||
    experiences[0]
  );
}

function pickDefaultSlot(experience, preferredSlotId, preferredDate = '') {
  const slots = getUpcomingSlots(experience);
  if (slots.length === 0) return null;
  if (preferredSlotId) {
    const matched = slots.find((slot) => slot.id === preferredSlotId);
    if (matched) return matched;
  }
  if (preferredDate) {
    const onDate = slots.filter((slot) => slot.slotDate === preferredDate);
    if (onDate.length > 0) {
      return onDate.find((slot) => slot.slotsLeft > 0) || onDate[0];
    }
  }
  return slots.find((slot) => slot.slotsLeft > 0) || slots[0];
}

export default function CheckoutPage() {
  const { user, account, loading: authLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const draft = location.state?.checkoutDraft || null;
  const initialFarmId =
    searchParams.get('farmId') || location.state?.farmId || location.state?.farm?.id || null;
  const initialExperienceId =
    searchParams.get('experienceId') ||
    location.state?.experienceId ||
    location.state?.experience?.id ||
    null;
  const initialDate =
    searchParams.get('date') || location.state?.selectedDate || draft?.selectedDate || '';
  const initialSlotId =
    searchParams.get('slotId') || location.state?.slotId || location.state?.slot?.id || null;

  const [farm, setFarm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [slotNotice, setSlotNotice] = useState('');

  const [selectedExperienceId, setSelectedExperienceId] = useState(initialExperienceId || '');
  const [selectedDate, setSelectedDate] = useState(initialDate || '');
  const [selectedSlotId, setSelectedSlotId] = useState(initialSlotId || '');
  const [guests, setGuests] = useState(draft?.guests ?? 2);
  const [payment, setPayment] = useState(draft?.payment || 'gcash');
  const [perkApplied, setPerkApplied] = useState(Boolean(draft?.perkApplied));
  const [completedVisitCount, setCompletedVisitCount] = useState(0);
  const [checkingPerkEligibility, setCheckingPerkEligibility] = useState(false);

  const [firstName, setFirstName] = useState(draft?.firstName || '');
  const [lastName, setLastName] = useState(draft?.lastName || '');
  const [email, setEmail] = useState(draft?.email || '');
  const [phone, setPhone] = useState(draft?.phone || '');

  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const prefilledUserRef = useRef(null);

  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setCompletedVisitCount(0);
      setPerkApplied(false);
      setCheckingPerkEligibility(false);
      return () => {
        active = false;
      };
    }

    setCheckingPerkEligibility(true);
    fetchTouristCompletedVisitCount(user.id)
      .then(({ count }) => {
        if (!active) return;
        const safeCount = Number(count || 0);
        setCompletedVisitCount(safeCount);
        if (safeCount < HARVESTER_LEVEL_2_MIN_VISITS) {
          setPerkApplied(false);
        }
      })
      .finally(() => {
        if (active) setCheckingPerkEligibility(false);
      });

    return () => {
      active = false;
    };
  }, [user?.id]);

  const loadFarmData = useCallback(
    async ({
      preserveSelection = false,
      previousExperienceId = '',
      previousDate = '',
      previousSlotId = '',
      previousGuests = 0,
    } = {}) => {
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
              candidate.experiences.some((exp) =>
                getUpcomingSlots(exp).some((slot) => slot.slotsLeft > 0)
              )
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

      if (!resolvedFarm) {
        setLoading(false);
        return;
      }

      if (!preserveSelection) {
        const chosenExp = pickDefaultExperience(resolvedFarm, initialExperienceId, initialSlotId);
        const upcoming = getUpcomingSlots(chosenExp);

        if (initialSlotId) {
          const matchedSlot = upcoming.find((slot) => slot.id === initialSlotId) || null;
          setSelectedExperienceId(chosenExp?.id || '');
          if (matchedSlot) {
            setSelectedDate(matchedSlot.slotDate);
            setSelectedSlotId(matchedSlot.id);
            setSlotNotice('');
          } else {
            setSelectedDate(
              upcoming.some((slot) => slot.slotDate === initialDate)
                ? initialDate
                : upcoming[0]?.slotDate || ''
            );
            setSelectedSlotId('');
            setSlotNotice(
              'Your previously selected session is no longer available. Please choose another open session below.'
            );
          }
        } else {
          const chosenSlot = pickDefaultSlot(chosenExp, null, initialDate);
          setSelectedExperienceId(chosenExp?.id || '');
          setSelectedDate(chosenSlot?.slotDate || '');
          setSelectedSlotId(chosenSlot?.id || '');
          setSlotNotice('');
        }
      } else {
        const matchedExp = resolvedFarm.experiences.find(
          (exp) => exp.id === previousExperienceId
        );
        if (!matchedExp) {
          setSelectedExperienceId('');
          setSelectedDate('');
          setSelectedSlotId('');
          setSlotNotice(
            'Your previously selected experience is no longer available. Please select another.'
          );
          setLoading(false);
          return;
        }

        setSelectedExperienceId(matchedExp.id);
        const upcoming = getUpcomingSlots(matchedExp);
        const matchedSlot = upcoming.find((slot) => slot.id === previousSlotId) || null;

        if (!matchedSlot) {
          setSelectedDate(
            upcoming.some((slot) => slot.slotDate === previousDate)
              ? previousDate
              : upcoming[0]?.slotDate || ''
          );
          setSelectedSlotId('');
          setSlotNotice(
            'Your previously selected session closed or is no longer available. Please choose another open session below.'
          );
        } else if (matchedSlot.slotsLeft <= 0) {
          setSelectedDate(matchedSlot.slotDate);
          setSelectedSlotId(matchedSlot.id);
          setSlotNotice(
            'Your previously selected session is now full. Please select another open session.'
          );
        } else if (previousGuests > 0 && matchedSlot.slotsLeft < previousGuests) {
          setSelectedDate(matchedSlot.slotDate);
          setSelectedSlotId(matchedSlot.id);
          setSlotNotice(
            `Live availability updated: only ${matchedSlot.slotsLeft} ${
              matchedSlot.slotsLeft === 1 ? 'slot' : 'slots'
            } remain for this session.`
          );
        } else {
          setSelectedDate(matchedSlot.slotDate);
          setSelectedSlotId(matchedSlot.id);
        }
      }

      setLoading(false);
    },
    [initialFarmId, initialExperienceId, initialDate, initialSlotId]
  );

  useEffect(() => {
    loadFarmData();
  }, [loadFarmData]);

  useEffect(() => {
    if (!account) {
      if (prefilledUserRef.current !== null) {
        prefilledUserRef.current = null;
        setFirstName('');
        setLastName('');
        setEmail('');
        setPhone('');
        setFieldErrors({});
        setSubmitError('');
      }
      return;
    }

    if (prefilledUserRef.current === account.id) return;
    prefilledUserRef.current = account.id;
    setFirstName((current) => current || account.first_name || '');
    setLastName((current) => current || account.last_name || '');
    setEmail((current) => current || account.email || '');
    setPhone((current) => {
      if (current) return normalizePhilippineMobile(current) || current;
      if (!account.phone) return '';
      return normalizePhilippineMobile(account.phone) || account.phone;
    });
  }, [account]);

  const experiences = farm?.experiences || [];

  const selectedExperience = useMemo(
    () => experiences.find((exp) => exp.id === selectedExperienceId) || experiences[0] || null,
    [experiences, selectedExperienceId]
  );

  const upcomingSlots = useMemo(
    () => getUpcomingSlots(selectedExperience),
    [selectedExperience]
  );

  const dateOptions = useMemo(() => {
    if (upcomingSlots.length === 0) return [];
    const seen = new Map();
    upcomingSlots.forEach((slot) => {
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
  }, [upcomingSlots]);

  const effectiveDate = useMemo(() => {
    if (dateOptions.some((opt) => opt.slotDate === selectedDate)) {
      return selectedDate;
    }
    return dateOptions.find((opt) => opt.totalLeft > 0)?.slotDate || dateOptions[0]?.slotDate || '';
  }, [dateOptions, selectedDate]);

  const slotsForSelectedDate = useMemo(() => {
    if (!effectiveDate) return [];
    return upcomingSlots.filter((slot) => slot.slotDate === effectiveDate);
  }, [upcomingSlots, effectiveDate]);

  const selectedSlot = useMemo(() => {
    if (!selectedSlotId || slotsForSelectedDate.length === 0) return null;
    return slotsForSelectedDate.find((slot) => slot.id === selectedSlotId) || null;
  }, [slotsForSelectedDate, selectedSlotId]);

  const maxBookableGuests = useMemo(() => {
    if (!selectedSlot || isSlotInPast(selectedSlot.slotDate, selectedSlot.startsAt)) return 0;
    const expMax = selectedExperience?.maxGuests || selectedSlot.slotsLeft;
    return Math.max(0, Math.min(selectedSlot.slotsLeft, expMax));
  }, [selectedSlot, selectedExperience]);

  useEffect(() => {
    if (loading) return;
    if (maxBookableGuests <= 0) {
      setGuests(0);
    } else {
      setGuests((current) => Math.min(maxBookableGuests, Math.max(1, current || 1)));
    }
  }, [loading, maxBookableGuests, selectedSlot?.id]);

  function clearSelectionErrors() {
    setSubmitError('');
    setFieldErrors((prev) => {
      if (!prev.slot && !prev.guests) return prev;
      return { ...prev, slot: '', guests: '' };
    });
  }

  function handleExperienceChange(nextExperienceId) {
    setSelectedExperienceId(nextExperienceId);
    const nextExp = experiences.find((exp) => exp.id === nextExperienceId);
    const nextSlot = pickDefaultSlot(nextExp, null);
    setSelectedDate(nextSlot?.slotDate || '');
    setSelectedSlotId(nextSlot?.id || '');
    setSlotNotice('');
    clearSelectionErrors();
  }

  function handleDateChange(nextDate) {
    setSelectedDate(nextDate);
    const matchingSlots = upcomingSlots.filter((slot) => slot.slotDate === nextDate);
    const nextSlot = matchingSlots.find((slot) => slot.slotsLeft > 0) || matchingSlots[0] || null;
    setSelectedSlotId(nextSlot?.id || '');
    setSlotNotice('');
    clearSelectionErrors();
  }

  function stepGuests(delta) {
    clearSelectionErrors();
    if (maxBookableGuests <= 0) return;
    setGuests((count) => Math.min(maxBookableGuests, Math.max(1, count + delta)));
  }

  const isPerkEligible = Boolean(
    user?.id && completedVisitCount >= HARVESTER_LEVEL_2_MIN_VISITS
  );
  const effectivePerkApplied = isPerkEligible && perkApplied;
  const pricePerGuest = selectedExperience?.price ?? 0;
  const bookingFee = effectivePerkApplied ? 0 : BOOKING_FEE;
  const total = guests > 0 ? guests * pricePerGuest + bookingFee : 0;
  const cancelDeadlineLabel = selectedSlot
    ? formatCancelDeadline(computeCancelFreeUntil(selectedSlot.slotDate, selectedSlot.startsAt))
    : '';

  function validateForm() {
    const nextErrors = {};
    if (!isValidGuestName(firstName)) {
      nextErrors.firstName = 'Please enter a valid first name (at least 2 letters).';
    }
    if (!isValidGuestName(lastName)) {
      nextErrors.lastName = 'Please enter a valid last name (at least 2 letters).';
    }
    if (!isValidEmail(email)) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!normalizePhilippineMobile(phone)) {
      nextErrors.phone =
        'Enter a valid Philippine mobile number (09XX XXX XXXX or +63 9XX XXX XXXX).';
    }
    if (
      !selectedSlot ||
      isSlotInPast(selectedSlot.slotDate, selectedSlot.startsAt) ||
      maxBookableGuests <= 0
    ) {
      nextErrors.slot = 'Please choose an upcoming open session with available slots.';
    } else if (!Number.isInteger(guests) || guests < 1 || guests > maxBookableGuests) {
      nextErrors.guests = `Choose between 1 and ${maxBookableGuests} guests for this session.`;
    }
    return nextErrors;
  }

  async function handleConfirm(event) {
    event.preventDefault();
    if (submittingRef.current) return;
    setSubmitError('');

    if (authLoading && !user) {
      setSubmitError('Please wait a moment while we verify your session.');
      return;
    }

    if (!user) {
      navigate('/login', {
        state: {
          from: {
            pathname: location.pathname,
            search: location.search,
            state: {
              farmId: farm?.id,
              experienceId: selectedExperience?.id,
              selectedDate: effectiveDate,
              slotId: selectedSlot?.id,
              checkoutDraft: {
                selectedDate: effectiveDate,
                guests,
                payment,
                perkApplied: effectivePerkApplied,
                firstName,
                lastName,
                email,
                phone,
              },
            },
          },
          notice: 'Please log in with your AgriVisit account to complete your booking.',
        },
      });
      return;
    }

    const errors = validateForm();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      return;
    }

    if (!account) {
      setSubmitError(
        'Your account profile is still loading. Please wait a moment and try again.'
      );
      return;
    }

    const accountRole = normalizeAccountRole(account.role);
    if (accountRole !== 'tourist') {
      setSubmitError('Bookings can only be submitted from a tourist account.');
      return;
    }

    if (farm?.ownerId && farm.ownerId === account.id) {
      setSubmitError('You cannot book a visit to your own farm listing.');
      return;
    }

    if (account.status !== 'active') {
      setSubmitError(
        account.status === 'suspended'
          ? 'Your account is suspended and cannot submit new bookings.'
          : 'Your account must be active before submitting a booking.'
      );
      return;
    }

    const normalizedPhone = normalizePhilippineMobile(phone);
    const normalizedEmail = email.trim().toLowerCase();

    submittingRef.current = true;
    setSubmitting(true);

    try {
      const { data, error } = await createTouristBooking({
        userId: user.id,
        farmId: farm.id,
        experienceId: selectedExperience.id,
        slotId: selectedSlot.id,
        guestFirstName: firstName.trim(),
        guestLastName: lastName.trim(),
        guestEmail: normalizedEmail,
        guestPhone: normalizedPhone,
        guests,
        applyPerk: effectivePerkApplied,
        paymentMethod: payment,
      });

      if (error) {
        const message = sanitizeErrorMessage(
          error,
          'We could not complete your booking. Please try again.'
        );
        setSubmitError(message);
        const lower = message.toLowerCase();
        if (
          lower.includes('slot') ||
          lower.includes('filled') ||
          lower.includes('session') ||
          lower.includes('unavailable')
        ) {
          await loadFarmData({
            preserveSelection: true,
            previousExperienceId: selectedExperience.id,
            previousDate: effectiveDate,
            previousSlotId: selectedSlot.id,
            previousGuests: guests,
          });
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
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Layout>
      <div className="page-shell">
        <nav className="breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Explore farms</Link>
          <span aria-hidden="true">/</span>
          {farm ? (
            <Link to={`/farm/${farm.id}`}>{farm.name}</Link>
          ) : (
            <Link to="/">Farm</Link>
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
              <Link className="auth-alert__action" to="/">
                Explore farms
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
            <Link className="button button--primary" to="/">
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
                    Sign in with your AgriVisit account to confirm your booking. Your selected slot
                    and guest details will be kept when you return.
                  </span>
                </div>
              )}

              {submitError && (
                <div className="auth-alert auth-alert--error" role="alert">
                  <span>{submitError}</span>
                </div>
              )}

              {slotNotice && (
                <div className="auth-alert auth-alert--warning" role="status">
                  <span>{slotNotice}</span>
                </div>
              )}

              <section className="checkout-section">
                <h2 className="checkout-section__title">01 · Your visit</h2>

                {experiences.length > 1 && (
                  <div className="form-field">
                    <label className="form-field__label" htmlFor="checkout-experience">
                      Experience
                    </label>
                    <CustomSelect
                      id="checkout-experience"
                      value={selectedExperience.id}
                      options={experiences.map((exp) => ({
                        value: exp.id,
                        label: `${exp.name} · ${exp.priceLabel} / guest`,
                      }))}
                      onChange={(value) => handleExperienceChange(value)}
                      disabled={submitting}
                      ariaLabel="Select experience"
                    />
                  </div>
                )}

                {dateOptions.length > 0 ? (
                  <div className="form-row">
                    <div className="form-field">
                      <label className="form-field__label" htmlFor="checkout-date">
                        Visit date
                      </label>
                      <CustomSelect
                        id="checkout-date"
                        value={effectiveDate}
                        options={dateOptions.map((option) => ({
                          value: option.slotDate,
                          label: `${option.dateLabel}${option.totalLeft <= 0 ? ' (Full)' : ''}`,
                        }))}
                        onChange={(value) => handleDateChange(value)}
                        disabled={submitting}
                        ariaLabel="Select visit date"
                      />
                    </div>

                    <div className="form-field">
                      <label className="form-field__label" htmlFor="checkout-session">
                        Session
                      </label>
                      <CustomSelect
                        id="checkout-session"
                        value={selectedSlot?.id || ''}
                        placeholder="Select an available session"
                        options={slotsForSelectedDate.map((slot) => {
                          const slotUnavailable =
                            slot.slotsLeft <= 0 || isSlotInPast(slot.slotDate, slot.startsAt);
                          return {
                            value: slot.id,
                            disabled: slotUnavailable,
                            label: `${slot.timeRangeLabel} · ${
                              slot.slotsLeft > 0
                                ? `${slot.slotsLeft} ${slot.slotsLeft === 1 ? 'slot' : 'slots'} left`
                                : 'Fully booked'
                            }`,
                          };
                        })}
                        onChange={(value) => {
                          setSelectedSlotId(value);
                          setSlotNotice('');
                          clearSelectionErrors();
                        }}
                        disabled={submitting || slotsForSelectedDate.length === 0}
                        ariaLabel="Select session"
                      />
                    </div>
                  </div>
                ) : (
                  <p className="catalog-state">
                    No upcoming open dates are scheduled for this experience yet.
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
                      maxLength={60}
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
                      maxLength={60}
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
                    maxLength={120}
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
                    maxLength={20}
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
                      onChange={() => {
                        setPayment(option.value);
                        clearSelectionErrors();
                      }}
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
                  {effectivePerkApplied && (
                    <div className="booking-summary__discount-row">
                      <dt>Harvester Level 2 perk</dt>
                      <dd>-{formatPeso(BOOKING_FEE)}</dd>
                    </div>
                  )}
                </dl>
                <label className={`booking-summary__perk${effectivePerkApplied ? ' is-applied' : ''}`}>
                  <input
                    type="checkbox"
                    checked={effectivePerkApplied}
                    onChange={(event) => {
                      if (!isPerkEligible) return;
                      setPerkApplied(event.target.checked);
                      clearSelectionErrors();
                    }}
                    disabled={submitting || !isPerkEligible || checkingPerkEligibility}
                  />
                  <span>Apply Harvester Level 2 Perk</span>
                </label>
                {!isPerkEligible && (
                  <p className="booking-summary__note">
                    {user
                      ? `Complete ${HARVESTER_LEVEL_2_MIN_VISITS} verified farm visits to waive the ₱${BOOKING_FEE} booking fee (${completedVisitCount}/${HARVESTER_LEVEL_2_MIN_VISITS} completed).`
                      : `Log in with ${HARVESTER_LEVEL_2_MIN_VISITS}+ completed farm visits to unlock the ₱${BOOKING_FEE} fee waiver.`}
                  </p>
                )}
                <div className="booking-summary__total-row">
                  <p>Total</p>
                  <p>{formatPeso(total)}</p>
                </div>
                <button
                  className="button button--primary booking-summary__cta"
                  type="submit"
                  disabled={(authLoading && !user) || submitting || !selectedSlot || maxBookableGuests <= 0}
                >
                  {authLoading && !user
                    ? 'Checking session…'
                    : submitting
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
