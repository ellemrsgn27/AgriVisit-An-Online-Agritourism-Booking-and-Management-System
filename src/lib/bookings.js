import { supabase } from './supabase.js';
import { formatPeso, formatSlotDate, formatTime } from './catalog.js';

const FALLBACK_PHOTO = '/images/story/farm-landscape.jpg';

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
    return `+63 ${cleaned.slice(3, 6)} ${cleaned.slice(6, 9)} ${cleaned.slice(9)}`;
  }
  if (/^09\d{9}$/.test(cleaned)) {
    return `${cleaned.slice(0, 4)} ${cleaned.slice(4, 7)} ${cleaned.slice(7)}`;
  }
  return null;
}

export function validatePhilippineMobile(rawValue = '') {
  return normalizePhilippineMobile(rawValue) !== null;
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
  } else if (status === 'cancelled') {
    tabGroup = 'cancelled';
    statusClass = 'cancelled';
    statusLabel = 'Cancelled';
  } else if (status === 'declined') {
    tabGroup = 'cancelled';
    statusClass = 'cancelled';
    statusLabel = 'Declined by host';
  }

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
    canCancel: status === 'pending' || status === 'confirmed',
    farmId: row.farm_id || farm.id || null,
    farmName: farm.name || 'Verified farm',
    farmCity: farm.city || '',
    farmAddress: farm.address || '',
    experienceId: row.experience_id || experience.id || null,
    experienceName: experience.name || 'Farm experience',
    photo: experience.photo_url || farm.main_photo_url || FALLBACK_PHOTO,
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
    paymentStatus: payment?.status || (row.payment_method === 'cash' ? 'pending' : 'paid'),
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

export async function createTouristBooking({
  userId,
  farmId,
  experienceId,
  slotId,
  slotDate,
  startsAt,
  guestFirstName,
  guestLastName,
  guestEmail,
  guestPhone,
  guests,
  pricePerGuest,
  bookingFee,
  paymentMethod,
}) {
  const { data: liveSlot, error: slotError } = await supabase
    .from('experience_slots')
    .select('id, capacity, booked_count, is_open')
    .eq('id', slotId)
    .maybeSingle();

  if (slotError) {
    return { data: null, error: slotError };
  }

  if (!liveSlot || !liveSlot.is_open) {
    return {
      data: null,
      error: new Error('This time slot is no longer open. Please choose another available session.'),
    };
  }

  const remaining = Math.max(0, Number(liveSlot.capacity) - Number(liveSlot.booked_count));
  if (guests > remaining) {
    return {
      data: null,
      error: new Error(
        remaining === 0
          ? 'This session just filled up. Please choose another available slot.'
          : `Only ${remaining} ${remaining === 1 ? 'slot is' : 'slots are'} left for this session.`
      ),
    };
  }

  const total = Number((guests * pricePerGuest + bookingFee).toFixed(2));
  const cancelFreeUntil = computeCancelFreeUntil(slotDate, startsAt);

  let insertedBooking = null;
  let bookingError = null;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const ref = generateBookingRef(slotDate);
    const { data, error } = await supabase
      .from('bookings')
      .insert({
        ref,
        tourist_id: userId,
        farm_id: farmId,
        experience_id: experienceId,
        slot_id: slotId,
        guest_first_name: guestFirstName.trim(),
        guest_last_name: guestLastName.trim(),
        guest_email: guestEmail.trim(),
        guest_phone: guestPhone.trim(),
        guests,
        price_per_guest: pricePerGuest,
        booking_fee: bookingFee,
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
    return { data: null, error: bookingError || new Error('Could not create booking.') };
  }

  const isCash = paymentMethod === 'cash';
  const { data: insertedPayment, error: paymentError } = await supabase
    .from('payments')
    .insert({
      booking_id: insertedBooking.id,
      provider: paymentMethod,
      provider_ref: generateProviderRef(paymentMethod),
      amount: total,
      status: isCash ? 'pending' : 'paid',
      paid_at: isCash ? null : new Date().toISOString(),
    })
    .select('id, provider, provider_ref, amount, status, paid_at')
    .single();

  if (paymentError) {
    return {
      data: { booking: insertedBooking, payment: null },
      error: paymentError,
    };
  }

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
  const { data, error } = await supabase
    .from('bookings')
    .update({
      status: 'cancelled',
      cancellation_reason: reason,
    })
    .eq('id', bookingId)
    .eq('tourist_id', touristId)
    .in('status', ['pending', 'confirmed'])
    .select('id, status, cancellation_reason')
    .maybeSingle();

  if (error) {
    return { data: null, error };
  }

  if (!data) {
    return {
      data: null,
      error: new Error('This booking can no longer be cancelled.'),
    };
  }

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

export function buildCalendarDataUri(booking) {
  const dtStart = toIcsTimestamp(booking.slotDate, booking.slotStartsAt);
  const dtEnd = toIcsTimestamp(booking.slotDate, booking.slotEndsAt || booking.slotStartsAt);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    `SUMMARY:${booking.farmName} - ${booking.experienceName}`,
    dtStart ? `DTSTART:${dtStart}` : null,
    dtEnd ? `DTEND:${dtEnd}` : null,
    booking.farmAddress ? `LOCATION:${booking.farmAddress}` : null,
    `DESCRIPTION:Booking Ref ${booking.ref}${booking.ticket?.code ? ` | Ticket ${booking.ticket.code}` : ''}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);

  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\n'))}`;
}
