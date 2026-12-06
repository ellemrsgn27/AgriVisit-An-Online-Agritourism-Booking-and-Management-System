import { sanitizeErrorMessage, supabase } from './supabase.js';
import { formatPeso, formatSlotDate, formatTime } from './catalog.js';
import { resolveExperiencePhoto } from './media.js';

export const BOOKING_FEE = 100;

export const PAYMENT_OPTIONS = [
  {
    value: 'gcash',
    name: 'GCash',
    note: 'Pay online now. Your QR gate pass is issued once the host confirms.',
  },
  {
    value: 'maya',
    name: 'Maya',
    note: 'Pay online with Maya for fast host confirmation.',
  },
  {
    value: 'cash',
    name: 'Pay at the farm',
    note: 'The host holds your slot until 30 minutes after opening.',
  },
];

const PAYMENT_LABELS = {
  gcash: 'GCash',
  maya: 'Maya',
  cash: 'Pay at the farm',
};

export function getPaymentMethodLabel(method) {
  return PAYMENT_LABELS[method] || 'GCash';
}

export function normalizePhilippineMobile(rawValue = '') {
  const cleaned = String(rawValue).trim().replace(/[\s()-]+/g, '');
  if (/^\+639\d{9}$/.test(cleaned)) {
    return `0${cleaned.slice(3)}`;
  }
  if (/^639\d{9}$/.test(cleaned)) {
    return `0${cleaned.slice(2)}`;
  }
  if (/^09\d{9}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^9\d{9}$/.test(cleaned)) {
    return `0${cleaned}`;
  }
  return null;
}

export function validatePhilippineMobile(rawValue = '') {
  return normalizePhilippineMobile(rawValue) !== null;
}

export function isValidGuestName(rawValue = '') {
  const trimmed = String(rawValue || '').trim();
  return trimmed.length >= 2 && trimmed.length <= 60 && /\p{L}/u.test(trimmed);
}

export function isValidEmail(rawValue = '') {
  const trimmed = String(rawValue || '').trim().toLowerCase();
  if (!trimmed || trimmed.length > 120 || trimmed.includes('..')) {
    return false;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function isSlotInPast(slotDate, startsAt) {
  if (!slotDate) return true;
  const timePart = String(startsAt || '00:00:00').slice(0, 8);
  const normalizedTime = timePart.length === 5 ? `${timePart}:00` : timePart;
  const slotStart = new Date(`${slotDate}T${normalizedTime}+08:00`);
  if (Number.isNaN(slotStart.getTime())) return true;
  return slotStart.getTime() <= Date.now();
}

export function generateBookingRef(slotDate) {
  const digits = String(slotDate || '')
    .replace(/-/g, '')
    .slice(2, 8);
  const datePart = /^\d{6}$/.test(digits)
    ? digits
    : new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const randomSuffix = String(Math.floor(100 + Math.random() * 900));
  return `AGV-${datePart}-${randomSuffix}`;
}

function generateProviderRef(provider) {
  const randomDigits = String(Math.floor(10000000 + Math.random() * 90000000));
  if (provider === 'gcash') return `GC-${randomDigits}`;
  if (provider === 'maya') return `MY-${randomDigits}`;
  return null;
}

export function computeCancelFreeUntil(slotDate, startsAt) {
  if (!slotDate) {
    return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  }
  const timePart = String(startsAt || '09:00:00').slice(0, 8);
  const normalizedTime = timePart.length === 5 ? `${timePart}:00` : timePart;
  const startDate = new Date(`${slotDate}T${normalizedTime}+08:00`);
  if (Number.isNaN(startDate.getTime())) {
    return new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  }
  const deadline = new Date(startDate.getTime() - 48 * 60 * 60 * 1000);
  return deadline.toISOString();
}

export function formatCancelDeadline(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-PH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatArrivalTime(startsAt) {
  if (!startsAt) return '15 minutes before your session';
  const [rawHours, rawMinutes] = String(startsAt).split(':');
  const hours = Number.parseInt(rawHours, 10);
  const minutes = Number.parseInt(rawMinutes ?? '0', 10);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return formatTime(startsAt);
  const totalMinutes = Math.max(0, hours * 60 + minutes - 15);
  const arrHours = Math.floor(totalMinutes / 60);
  const arrMinutes = totalMinutes % 60;
  return formatTime(`${String(arrHours).padStart(2, '0')}:${String(arrMinutes).padStart(2, '0')}`);
}

function formatPaymentSummary(booking, payment) {
  const totalLabel = formatPeso(booking.total);
  const methodLabel = getPaymentMethodLabel(booking.payment_method);
  const paymentStatus = payment?.status || (booking.payment_method === 'cash' ? 'pending' : 'paid');

  if (booking.status === 'cancelled' || booking.status === 'declined') {
    if (paymentStatus === 'refunded') return `${totalLabel} refunded · ${methodLabel}`;
    if (booking.payment_method === 'cash') return `${totalLabel} · Pay at the farm`;
    return `${totalLabel} · ${methodLabel}`;
  }

  if (paymentStatus === 'paid') {
    return `${totalLabel} paid · ${methodLabel}`;
  }
  if (booking.payment_method === 'cash') {
    return `${totalLabel} due at farm · ${methodLabel}`;
  }
  return `${totalLabel} pending · ${methodLabel}`;
}

function normalizeBookingRow(row) {
  const farm = row.farms || {};
  const experience = row.experiences || {};
  const slot = row.experience_slots || null;
  const paymentList = Array.isArray(row.payments)
    ? row.payments
    : row.payments
      ? [row.payments]
      : [];
  const payment = paymentList[0] || null;
  const ticketRow = Array.isArray(row.tickets) ? row.tickets[0] || null : row.tickets || null;

  const status = row.status || 'pending';
  let tabGroup = 'upcoming';
  let statusClass = 'pending';
  let statusLabel = 'Pending host confirmation';

  if (status === 'confirmed') {
    tabGroup = 'upcoming';
    statusClass = 'confirmed';
    statusLabel = 'Confirmed';
  } else if (status === 'completed') {
    tabGroup = 'past';
    statusClass = 'completed';
    statusLabel = row.checked_in_at ? 'Completed · Checked in' : 'Completed';
  } else if (status === 'checked_in') {
    tabGroup = 'past';
    statusClass = 'checked-in';
    statusLabel = 'Checked in';
  } else if (status === 'cancelled') {
    tabGroup = 'cancelled';
    statusClass = 'cancelled';
    statusLabel = 'Cancelled';
  } else if (status === 'declined') {
    tabGroup = 'cancelled';
    statusClass = 'cancelled';
    statusLabel = 'Declined by host';
  }

  const isCheckedIn = Boolean(row.checked_in_at || ticketRow?.used_at || status === 'checked_in');
  const canCancel = Boolean((status === 'pending' || status === 'confirmed') && !isCheckedIn);

  const slotDateLabel = slot?.slot_date ? formatSlotDate(slot.slot_date) : 'Date to be confirmed';
  const slotTimeRange =
    slot?.starts_at && slot?.ends_at
      ? `${formatTime(slot.starts_at)} – ${formatTime(slot.ends_at)}`
      : slot?.starts_at
        ? formatTime(slot.starts_at)
        : '';
  const guestCount = Number(row.guests ?? 1);
  const guestLabel = `${guestCount} ${guestCount === 1 ? 'guest' : 'guests'}`;
  const detailParts = [slotDateLabel, slotTimeRange, guestLabel].filter(Boolean);

  return {
    id: row.id,
    ref: row.ref,
    status,
    tabGroup,
    statusClass,
    statusLabel,
    canCancel,
    farmId: row.farm_id || farm.id || null,
    farmName: farm.name || 'Verified farm',
    farmCity: farm.city || '',
    farmAddress: farm.address || '',
    experienceId: row.experience_id || experience.id || null,
    experienceName: experience.name || 'Farm experience',
    photo: resolveExperiencePhoto({
      name: experience.name,
      id: experience.id || row.experience_id,
      photoUrl: experience.photo_url,
    }),
    slotId: row.slot_id,
    slotDate: slot?.slot_date || null,
    slotStartsAt: slot?.starts_at || null,
    slotEndsAt: slot?.ends_at || null,
    slotDateLabel,
    slotTimeRange,
    arrivalTimeLabel: formatArrivalTime(slot?.starts_at),
    guests: guestCount,
    guestLabel,
    guestName: `${row.guest_first_name || ''} ${row.guest_last_name || ''}`.trim(),
    guestEmail: row.guest_email || '',
    guestPhone: row.guest_phone || '',
    pricePerGuest: Number(row.price_per_guest ?? 0),
    bookingFee: Number(row.booking_fee ?? 0),
    total: Number(row.total ?? 0),
    totalLabel: formatPeso(row.total),
    paymentMethod: row.payment_method,
    paymentMethodLabel: getPaymentMethodLabel(row.payment_method),
    paymentStatus: payment?.status || 'pending',
    paymentRef: payment?.provider_ref || null,
    paymentSummary: formatPaymentSummary(row, payment),
    detailSummary: detailParts.join(' · '),
    cancelFreeUntil: row.cancel_free_until,
    cancelFreeUntilLabel: formatCancelDeadline(row.cancel_free_until),
    cancellationReason: row.cancellation_reason || '',
    checkedInAt: row.checked_in_at,
    createdAt: row.created_at,
    ticket: ticketRow
      ? {
          id: ticketRow.id,
          code: ticketRow.code,
          issuedAt: ticketRow.issued_at,
          usedAt: ticketRow.used_at,
        }
      : null,
    hasQrPass: status === 'confirmed' && Boolean(ticketRow?.code),
  };
}

export const HARVESTER_LEVEL_2_MIN_VISITS = 3;
export const BOOKINGS_UPDATED_EVENT = 'agrivisit:bookings-updated';

export function isCompletedBookingStatus(status) {
  return status === 'completed' || status === 'checked_in';
}

export function notifyBookingsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(BOOKINGS_UPDATED_EVENT));
  }
}

function isMissingRpcError(error) {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const message = String(error.message || '').toLowerCase();
  return (
    code === '42883' ||
    code === 'PGRST202' ||
    message.includes('could not find the function') ||
    (message.includes('function') && message.includes('does not exist'))
  );
}

export async function fetchTouristCompletedVisitCount(touristId) {
  if (!touristId) return { count: 0, error: null };

  const { count, error } = await supabase
    .from('bookings')
    .select('id', { count: 'exact', head: true })
    .eq('tourist_id', touristId)
    .in('status', ['completed', 'checked_in']);

  if (error) {
    return { count: 0, error };
  }

  return { count: Number(count || 0), error: null };
}

export async function createTouristBooking({
  userId,
  farmId,
  experienceId,
  slotId,
  guestFirstName,
  guestLastName,
  guestEmail,
  guestPhone,
  guests,
  applyPerk = false,
  paymentMethod,
}) {
  if (!userId || !farmId || !experienceId || !slotId) {
    return {
      data: null,
      error: new Error('Missing booking details. Please select a session and try again.'),
    };
  }

  const parsedGuests = Number(guests);
  if (!Number.isInteger(parsedGuests) || parsedGuests < 1) {
    return {
      data: null,
      error: new Error('Please choose at least 1 guest for your booking.'),
    };
  }

  const validPaymentMethods = new Set(PAYMENT_OPTIONS.map((option) => option.value));
  if (!validPaymentMethods.has(paymentMethod)) {
    return {
      data: null,
      error: new Error('Please select a valid payment method.'),
    };
  }

  const trimmedFirstName = String(guestFirstName || '').trim();
  const trimmedLastName = String(guestLastName || '').trim();
  const normalizedEmail = String(guestEmail || '').trim().toLowerCase();
  const normalizedPhone = normalizePhilippineMobile(guestPhone);

  if (!isValidGuestName(trimmedFirstName) || !isValidGuestName(trimmedLastName)) {
    return {
      data: null,
      error: new Error('Please enter valid guest first and last names (at least 2 letters).'),
    };
  }

  if (!isValidEmail(normalizedEmail)) {
    return {
      data: null,
      error: new Error('Please enter a valid email address.'),
    };
  }

  if (!normalizedPhone) {
    return {
      data: null,
      error: new Error('Please enter a valid Philippine mobile number.'),
    };
  }

  // Primary path: atomic server-side RPC (enforces capacity lock, pricing, & perk eligibility server-side)
  const { data: rpcResult, error: rpcError } = await supabase.rpc('create_tourist_booking_atomic', {
    p_farm_id: farmId,
    p_experience_id: experienceId,
    p_slot_id: slotId,
    p_guests: parsedGuests,
    p_guest_first_name: trimmedFirstName,
    p_guest_last_name: trimmedLastName,
    p_guest_email: normalizedEmail,
    p_guest_phone: normalizedPhone,
    p_payment_method: paymentMethod,
    p_apply_perk: Boolean(applyPerk),
  });

  if (!rpcError && rpcResult?.booking) {
    notifyBookingsUpdated();
    return {
      data: {
        booking: rpcResult.booking,
        payment: rpcResult.payment || null,
        ticket: rpcResult.ticket || null,
      },
      error: null,
    };
  }

  if (rpcError && !isMissingRpcError(rpcError)) {
    return {
      data: null,
      error: new Error(
        sanitizeErrorMessage(
          rpcError,
          'We could not complete your booking right now. Please try again.'
        )
      ),
    };
  }

  // Backward-compatible fallback if 008_security_hardening.sql has not been executed yet
  const { data: existingActiveBooking } = await supabase
    .from('bookings')
    .select('id, ref, status')
    .eq('tourist_id', userId)
    .eq('slot_id', slotId)
    .in('status', ['pending', 'confirmed'])
    .limit(1)
    .maybeSingle();

  if (existingActiveBooking) {
    return {
      data: null,
      error: new Error(
        `You already have an active booking (${existingActiveBooking.ref}) for this session. Check My bookings to view or manage it.`
      ),
    };
  }

  const { data: liveSlot, error: slotError } = await supabase
    .from('experience_slots')
    .select(`
      id,
      experience_id,
      slot_date,
      starts_at,
      capacity,
      booked_count,
      is_open,
      experiences (
        id,
        farm_id,
        price_per_guest,
        max_guests,
        status,
        farms (
          id,
          status
        )
      )
    `)
    .eq('id', slotId)
    .maybeSingle();

  if (slotError) {
    return {
      data: null,
      error: new Error(
        sanitizeErrorMessage(slotError, 'We could not verify this session right now. Please try again.')
      ),
    };
  }

  if (!liveSlot || !liveSlot.is_open) {
    return {
      data: null,
      error: new Error('This time slot is no longer open. Please choose another available session.'),
    };
  }

  const liveExperience = Array.isArray(liveSlot.experiences)
    ? liveSlot.experiences[0]
    : liveSlot.experiences;
  const liveFarm = Array.isArray(liveExperience?.farms)
    ? liveExperience.farms[0]
    : liveExperience?.farms;

  if (!liveExperience || liveExperience.id !== experienceId || liveExperience.status !== 'published') {
    return {
      data: null,
      error: new Error('This experience is currently unavailable for booking.'),
    };
  }

  if (!liveFarm || liveFarm.id !== farmId || liveFarm.status !== 'approved') {
    return {
      data: null,
      error: new Error('This farm is currently unavailable for booking.'),
    };
  }

  if (isSlotInPast(liveSlot.slot_date, liveSlot.starts_at)) {
    return {
      data: null,
      error: new Error('This session has already started or passed. Please choose an upcoming session.'),
    };
  }

  const liveMaxGuests = Number(liveExperience.max_guests ?? 0);
  if (liveMaxGuests > 0 && parsedGuests > liveMaxGuests) {
    return {
      data: null,
      error: new Error(
        `This experience allows up to ${liveMaxGuests} ${liveMaxGuests === 1 ? 'guest' : 'guests'} per booking.`
      ),
    };
  }

  const remaining = Math.max(0, Number(liveSlot.capacity) - Number(liveSlot.booked_count));
  if (parsedGuests > remaining) {
    return {
      data: null,
      error: new Error(
        remaining === 0
          ? 'This session just filled up. Please choose another available slot.'
          : `Only ${remaining} ${remaining === 1 ? 'slot is' : 'slots are'} left for this session.`
      ),
    };
  }

  const livePricePerGuest = Number(liveExperience.price_per_guest ?? 0);
  if (!Number.isFinite(livePricePerGuest) || livePricePerGuest < 0) {
    return {
      data: null,
      error: new Error('This experience pricing could not be verified. Please try again.'),
    };
  }

  const { count: completedVisits } = await fetchTouristCompletedVisitCount(userId);
  const canWaiveFee = Boolean(applyPerk) && completedVisits >= HARVESTER_LEVEL_2_MIN_VISITS;
  const resolvedBookingFee = canWaiveFee ? 0 : BOOKING_FEE;
  const total = Number((parsedGuests * livePricePerGuest + resolvedBookingFee).toFixed(2));
  const cancelFreeUntil = computeCancelFreeUntil(liveSlot.slot_date, liveSlot.starts_at);

  let insertedBooking = null;
  let bookingError = null;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const ref = generateBookingRef(liveSlot.slot_date);
    const { data, error } = await supabase
      .from('bookings')
      .insert({
        ref,
        tourist_id: userId,
        farm_id: farmId,
        experience_id: experienceId,
        slot_id: slotId,
        guest_first_name: trimmedFirstName,
        guest_last_name: trimmedLastName,
        guest_email: normalizedEmail,
        guest_phone: normalizedPhone,
        guests: parsedGuests,
        price_per_guest: livePricePerGuest,
        booking_fee: resolvedBookingFee,
        total,
        payment_method: paymentMethod,
        status: 'pending',
        cancel_free_until: cancelFreeUntil,
      })
      .select('id, ref, status, total, created_at')
      .single();

    if (!error) {
      insertedBooking = data;
      bookingError = null;
      break;
    }

    bookingError = error;
    if (error.code !== '23505') break;
  }

  if (bookingError || !insertedBooking) {
    if (bookingError?.code === '23514') {
      return {
        data: null,
        error: new Error('Not enough slots remain for this session. Please select another slot or reduce guests.'),
      };
    }
    return {
      data: null,
      error: new Error(
        sanitizeErrorMessage(
          bookingError,
          'We could not complete your booking right now. Please try again.'
        )
      ),
    };
  }

  const { data: insertedPayment, error: paymentError } = await supabase
    .from('payments')
    .insert({
      booking_id: insertedBooking.id,
      provider: paymentMethod,
      provider_ref: null,
      amount: total,
      status: 'pending',
      paid_at: null,
    })
    .select('id, provider, provider_ref, amount, status, paid_at')
    .single();

  if (paymentError) {
    await supabase
      .from('bookings')
      .update({
        status: 'cancelled',
        cancellation_reason: 'Automatic rollback: payment record failed',
      })
      .eq('id', insertedBooking.id)
      .eq('tourist_id', userId)
      .eq('status', 'pending');

    return {
      data: null,
      error: new Error('We could not complete payment setup, so your temporary slot hold was released. Please try again.'),
    };
  }

  notifyBookingsUpdated();
  return {
    data: { booking: insertedBooking, payment: insertedPayment },
    error: null,
  };
}

export async function fetchTouristBookings(touristId) {
  if (!touristId) return { data: [], error: null };

  const { data, error } = await supabase
    .from('bookings')
    .select(`
      id,
      ref,
      tourist_id,
      farm_id,
      experience_id,
      slot_id,
      guest_first_name,
      guest_last_name,
      guest_email,
      guest_phone,
      guests,
      price_per_guest,
      booking_fee,
      total,
      payment_method,
      status,
      cancellation_reason,
      cancel_free_until,
      checked_in_at,
      created_at,
      farms (
        id,
        name,
        city,
        province,
        address,
        main_photo_url
      ),
      experiences (
        id,
        name,
        duration_minutes,
        photo_url
      ),
      experience_slots (
        id,
        slot_date,
        starts_at,
        ends_at,
        capacity,
        booked_count
      ),
      payments (
        id,
        provider,
        provider_ref,
        amount,
        status,
        paid_at
      ),
      tickets (
        id,
        code,
        issued_at,
        used_at
      )
    `)
    .eq('tourist_id', touristId)
    .order('created_at', { ascending: false });

  if (error) {
    return { data: [], error };
  }

  return {
    data: (data || []).map(normalizeBookingRow),
    error: null,
  };
}

export async function cancelTouristBooking({ bookingId, touristId, reason = 'Cancelled by guest' }) {
  // Primary path: atomic server-side RPC
  const { data: rpcData, error: rpcError } = await supabase.rpc('cancel_tourist_booking_atomic', {
    p_booking_id: bookingId,
    p_reason: reason,
  });

  if (!rpcError && rpcData) {
    notifyBookingsUpdated();
    return { data: rpcData, error: null };
  }

  if (rpcError && !isMissingRpcError(rpcError)) {
    return {
      data: null,
      error: new Error(
        sanitizeErrorMessage(rpcError, 'Could not cancel this booking right now. Please try again.')
      ),
    };
  }

  // Backward-compatible fallback if 008_security_hardening.sql has not been executed yet
  const { data: currentBooking, error: lookupError } = await supabase
    .from('bookings')
    .select('id, status, checked_in_at, tickets (used_at)')
    .eq('id', bookingId)
    .eq('tourist_id', touristId)
    .maybeSingle();

  if (lookupError) {
    return {
      data: null,
      error: new Error(
        sanitizeErrorMessage(lookupError, 'Could not verify booking status right now. Please try again.')
      ),
    };
  }

  const tickets = Array.isArray(currentBooking?.tickets)
    ? currentBooking.tickets
    : currentBooking?.tickets
      ? [currentBooking.tickets]
      : [];
  const hasUsedTicket = tickets.some((ticket) => Boolean(ticket?.used_at));

  if (
    !currentBooking ||
    !['pending', 'confirmed'].includes(currentBooking.status) ||
    currentBooking.checked_in_at ||
    hasUsedTicket
  ) {
    return {
      data: null,
      error: new Error('This booking can no longer be cancelled.'),
    };
  }

  const { data, error } = await supabase
    .from('bookings')
    .update({
      status: 'cancelled',
      cancellation_reason: reason,
    })
    .eq('id', bookingId)
    .eq('tourist_id', touristId)
    .in('status', ['pending', 'confirmed'])
    .is('checked_in_at', null)
    .select('id, status, cancellation_reason')
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: new Error(
        sanitizeErrorMessage(error, 'Could not cancel this booking right now. Please try again.')
      ),
    };
  }

  if (!data) {
    return {
      data: null,
      error: new Error('This booking can no longer be cancelled.'),
    };
  }

  notifyBookingsUpdated();
  return { data, error: null };
}

function toIcsTimestamp(slotDate, timeValue) {
  if (!slotDate) return '';
  const timePart = String(timeValue || '09:00:00').slice(0, 8);
  const normalizedTime = timePart.length === 5 ? `${timePart}:00` : timePart;
  const parsed = new Date(`${slotDate}T${normalizedTime}+08:00`);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcsText(value = '') {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function buildCalendarDataUri(booking) {
  if (!booking) return '#';
  const dtStart = toIcsTimestamp(booking.slotDate, booking.slotStartsAt);
  const dtEnd = toIcsTimestamp(booking.slotDate, booking.slotEndsAt || booking.slotStartsAt);
  const summary = escapeIcsText(`${booking.farmName || ''} - ${booking.experienceName || ''}`);
  const location = booking.farmAddress ? escapeIcsText(booking.farmAddress) : '';
  const description = escapeIcsText(
    `Booking Ref ${booking.ref || ''}${booking.ticket?.code ? ` | Ticket ${booking.ticket.code}` : ''}`
  );
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `SUMMARY:${summary}`,
    dtStart ? `DTSTART:${dtStart}` : null,
    dtEnd ? `DTEND:${dtEnd}` : null,
    location ? `LOCATION:${location}` : null,
    `DESCRIPTION:${description}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`;
}

export function buildQrPassPayload(ticketCodeOrRef) {
  const code = String(ticketCodeOrRef || '').trim().toUpperCase();
  if (!code) return '';
  return code.startsWith('AGV-PASS:') ? code : `AGV-PASS:${code}`;
}

export function buildCheckinQrUrl(ticketCodeOrRef) {
  return buildQrPassPayload(ticketCodeOrRef);
}
