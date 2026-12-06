import { sanitizeErrorMessage, supabase } from './supabase.js';
import {
  formatDuration,
  formatOpeningHoursSummary,
  formatPeso,
  formatSlotDate,
  formatTime,
  normalizeOpeningDays,
  slugifyCategory,
} from './catalog.js';
import { getPaymentMethodLabel } from './bookings.js';
import {
  createDocumentSignedUrl,
  FARM_DOCUMENTS_BUCKET,
  fetchFarmVerificationMetadata,
  formatVerificationMetadataEntries,
  listSubmittedFarmDocuments,
  normalizeDocumentCategory,
  removeFarmVerificationMetadata,
  saveFarmVerificationMetadata,
  uploadFarmDocument,
} from './storage.js';
import { PHILIPPINE_PROVINCES } from '../data/philippines.js';
import { resolveExperiencePhoto, resolveFarmPhoto } from './media.js';

export const PROVINCES = PHILIPPINE_PROVINCES;

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function buildDefaultOpeningDays(openingDays = []) {
  const byWeekday = new Map();
  openingDays.forEach((row) => {
    byWeekday.set(Number(row.weekday), row);
  });

  return WEEKDAY_NAMES.map((dayName, weekday) => {
    const existing = byWeekday.get(weekday);
    if (existing) {
      const isClosed = Boolean(existing.is_closed || existing.isClosed);
      const opensAt = existing.opens_at ?? existing.opensAt ?? '08:00';
      const closesAt = existing.closes_at ?? existing.closesAt ?? '17:00';
      return {
        id: existing.id || null,
        weekday,
        dayName,
        opensAt: isClosed ? '' : String(opensAt).slice(0, 5),
        closesAt: isClosed ? '' : String(closesAt).slice(0, 5),
        isClosed,
        hoursLabel: isClosed || !opensAt || !closesAt
          ? 'Closed'
          : `${formatTime(opensAt)} – ${formatTime(closesAt)}`,
      };
    }

    const isWeekend = weekday === 0 || weekday === 6;
    return {
      id: null,
      weekday,
      dayName,
      opensAt: isWeekend ? '08:00' : '',
      closesAt: isWeekend ? '17:00' : '',
      isClosed: !isWeekend,
      hoursLabel: isWeekend ? `${formatTime('08:00')} – ${formatTime('17:00')}` : 'Closed',
    };
  });
}

export function generateTicketCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const length = 10;
  let token = '';

  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    const bytes = new Uint32Array(length);
    globalThis.crypto.getRandomValues(bytes);
    for (let index = 0; index < length; index += 1) {
      token += alphabet[bytes[index] % alphabet.length];
    }
  } else {
    for (let index = 0; index < length; index += 1) {
      token += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
  }

  return `TKT-AGV-${token}`;
}

function normalizeOwnerSlot(slot, experienceName = '') {
  const capacity = Number(slot.capacity ?? 0);
  const bookedCount = Number(slot.booked_count ?? 0);
  const slotsLeft = Math.max(0, capacity - bookedCount);
  return {
    id: slot.id,
    experienceId: slot.experience_id,
    experienceName,
    slotDate: slot.slot_date,
    dateLabel: formatSlotDate(slot.slot_date),
    startsAt: String(slot.starts_at || '').slice(0, 5),
    endsAt: String(slot.ends_at || '').slice(0, 5),
    timeLabel: formatTime(slot.starts_at),
    timeRangeLabel:
      slot.starts_at && slot.ends_at
        ? `${formatTime(slot.starts_at)} – ${formatTime(slot.ends_at)}`
        : formatTime(slot.starts_at),
    capacity,
    bookedCount,
    slotsLeft,
    isOpen: Boolean(slot.is_open),
  };
}

function sortSlots(slots) {
  return [...slots].sort((a, b) => {
    const dateCmp = String(a.slotDate || '').localeCompare(String(b.slotDate || ''));
    if (dateCmp !== 0) return dateCmp;
    return String(a.startsAt || '').localeCompare(String(b.startsAt || ''));
  });
}

function normalizeOwnerExperience(row) {
  const slots = sortSlots(
    (row.experience_slots || []).map((slot) => normalizeOwnerSlot(slot, row.name))
  );
  const openSlots = slots.filter((slot) => slot.isOpen);
  const totalSlotsLeft = openSlots.reduce((sum, slot) => sum + slot.slotsLeft, 0);
  const totalBooked = openSlots.reduce((sum, slot) => sum + slot.bookedCount, 0);
  const nextSlot = openSlots.find((slot) => slot.slotsLeft > 0) || openSlots[0] || slots[0] || null;
  const categoryName = row.categories?.name || 'Farm experience';

  return {
    id: row.id,
    farmId: row.farm_id,
    categoryId: row.category_id,
    categoryName,
    categorySlug: slugifyCategory(categoryName),
    name: row.name,
    description: row.description || '',
    durationMinutes: Number(row.duration_minutes ?? 60),
    durationLabel: formatDuration(row.duration_minutes),
    pricePerGuest: Number(row.price_per_guest ?? 0),
    priceLabel: formatPeso(row.price_per_guest),
    maxGuests: Number(row.max_guests ?? 1),
    photoUrl: resolveExperiencePhoto({
      name: row.name,
      id: row.id,
      categoryName,
      photoUrl: row.photo_url,
    }),
    status: row.status || 'draft',
    slots,
    openSlots,
    totalSlotsLeft,
    totalBooked,
    nextSlot,
  };
}

function normalizeOwnerBooking(row) {
  const experience = row.experiences || {};
  const slot = row.experience_slots || null;
  const paymentList = Array.isArray(row.payments)
    ? row.payments
    : row.payments
      ? [row.payments]
      : [];
  const payment = paymentList[0] || null;
  const ticket = Array.isArray(row.tickets) ? row.tickets[0] || null : row.tickets || null;

  const guestName = `${row.guest_first_name || ''} ${row.guest_last_name || ''}`.trim() || 'Guest';
  const slotDate = slot?.slot_date || null;
  const slotDateLabel = slotDate ? formatSlotDate(slotDate) : 'Unscheduled';
  const slotTimeRange =
    slot?.starts_at && slot?.ends_at
      ? `${formatTime(slot.starts_at)} – ${formatTime(slot.ends_at)}`
      : slot?.starts_at
        ? formatTime(slot.starts_at)
        : '';

  return {
    id: row.id,
    ref: row.ref,
    touristId: row.tourist_id,
    farmId: row.farm_id,
    experienceId: row.experience_id,
    experienceName: experience.name || 'Farm experience',
    slotId: row.slot_id,
    slotDate,
    slotDateLabel,
    slotStartsAt: slot?.starts_at ? String(slot.starts_at).slice(0, 5) : '',
    slotEndsAt: slot?.ends_at ? String(slot.ends_at).slice(0, 5) : '',
    slotTimeLabel: slot?.starts_at ? formatTime(slot.starts_at) : '',
    slotTimeRange,
    guestFirstName: row.guest_first_name || '',
    guestLastName: row.guest_last_name || '',
    guestName,
    guestEmail: row.guest_email || '',
    guestPhone: row.guest_phone || '',
    guests: Number(row.guests ?? 1),
    pricePerGuest: Number(row.price_per_guest ?? 0),
    bookingFee: Number(row.booking_fee ?? 0),
    total: Number(row.total ?? 0),
    totalLabel: formatPeso(row.total),
    paymentMethod: row.payment_method,
    paymentMethodLabel: getPaymentMethodLabel(row.payment_method),
    status: row.status,
    cancellationReason: row.cancellation_reason || '',
    cancelFreeUntil: row.cancel_free_until,
    checkedInAt: row.checked_in_at,
    createdAt: row.created_at,
    payment: payment
      ? {
          id: payment.id,
          bookingId: row.id,
          provider: payment.provider,
          providerRef: payment.provider_ref,
          amount: Number(payment.amount ?? row.total ?? 0),
          status: payment.status,
          paidAt: payment.paid_at,
        }
      : null,
    ticket: ticket
      ? {
          id: ticket.id,
          bookingId: row.id,
          code: ticket.code,
          issuedAt: ticket.issued_at,
          usedAt: ticket.used_at,
        }
      : null,
  };
}

export async function fetchOwnerWorkspace(ownerId) {
  if (!ownerId) {
    return {
      data: {
        farm: null,
        openingDays: buildDefaultOpeningDays([]),
        categories: [],
        experiences: [],
        slots: [],
        bookings: [],
        payments: [],
        tickets: [],
      },
      error: null,
    };
  }

  const [farmRes, categoriesRes] = await Promise.all([
    supabase
      .from('farms')
      .select(
        'id, owner_id, name, intro, city, province, address, pin, main_photo_url, status, rejection_note, approved_at, approved_by, created_at'
      )
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('categories')
      .select('id, name, is_archived')
      .eq('is_archived', false)
      .order('name', { ascending: true }),
  ]);

  if (farmRes.error) {
    return { data: null, error: farmRes.error };
  }

  const categories = (categoriesRes.data || []).map((row) => ({
    id: row.id,
    name: row.name,
    slug: slugifyCategory(row.name),
  }));

  const farmRow = farmRes.data;
  if (!farmRow) {
    return {
      data: {
        farm: null,
        openingDays: buildDefaultOpeningDays([]),
        categories,
        experiences: [],
        slots: [],
        bookings: [],
        payments: [],
        tickets: [],
      },
      error: categoriesRes.error || null,
    };
  }

  const [openingDaysRes, experiencesRes, bookingsRes] = await Promise.all([
    supabase
      .from('opening_days')
      .select('id, farm_id, weekday, opens_at, closes_at, is_closed')
      .eq('farm_id', farmRow.id)
      .order('weekday', { ascending: true }),
    supabase
      .from('experiences')
      .select(`
        id,
        farm_id,
        category_id,
        name,
        description,
        duration_minutes,
        price_per_guest,
        max_guests,
        photo_url,
        status,
        categories (
          id,
          name
        ),
        experience_slots (
          id,
          experience_id,
          slot_date,
          starts_at,
          ends_at,
          capacity,
          booked_count,
          is_open
        )
      `)
      .eq('farm_id', farmRow.id)
      .order('name', { ascending: true }),
    supabase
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
          booked_count,
          is_open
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
      .eq('farm_id', farmRow.id)
      .order('created_at', { ascending: false }),
  ]);

  const firstError =
    openingDaysRes.error || experiencesRes.error || bookingsRes.error || categoriesRes.error;
  if (firstError) {
    return { data: null, error: firstError };
  }

  const rawOpeningDays = openingDaysRes.data || [];
  const openingDays = buildDefaultOpeningDays(rawOpeningDays);
  const experiences = (experiencesRes.data || []).map((row) => normalizeOwnerExperience(row));
  const slots = sortSlots(experiences.flatMap((experience) => experience.slots));
  const bookings = (bookingsRes.data || []).map(normalizeOwnerBooking);
  const payments = bookings.map((booking) => booking.payment).filter(Boolean);
  const tickets = bookings.map((booking) => booking.ticket).filter(Boolean);

  const farm = {
    id: farmRow.id,
    ownerId: farmRow.owner_id,
    name: farmRow.name,
    intro: farmRow.intro || '',
    city: farmRow.city || '',
    province: farmRow.province || 'Batangas',
    address: farmRow.address || '',
    pin: farmRow.pin || '',
    mainPhotoUrl: resolveFarmPhoto({
      name: farmRow.name,
      id: farmRow.id,
      mainPhotoUrl: farmRow.main_photo_url,
    }),
    status: farmRow.status,
    rejectionNote: farmRow.rejection_note || '',
    approvedAt: farmRow.approved_at,
    approvedBy: farmRow.approved_by,
    createdAt: farmRow.created_at,
    openingHoursSummary: formatOpeningHoursSummary(rawOpeningDays),
    openingDaysNormalized: normalizeOpeningDays(rawOpeningDays),
  };

  return {
    data: {
      farm,
      openingDays,
      categories,
      experiences,
      slots,
      bookings,
      payments,
      tickets,
    },
    error: null,
  };
}

export async function ensureOwnerAccountRecord({
  userId,
  email = '',
  firstName = '',
  lastName = '',
  phone = '',
} = {}) {
  if (!userId) {
    return { data: null, error: new Error('Missing authenticated user ID.') };
  }

  const { data: existing, error: fetchError } = await supabase
    .from('accounts')
    .select('id, role, status')
    .eq('id', userId)
    .maybeSingle();

  if (existing?.id) {
    return { data: existing, error: null };
  }

  if (fetchError && fetchError.code !== 'PGRST116') {
    console.warn('[OwnerAccount] Failed reading accounts row:', fetchError.message);
  }

  const cleanFirst = String(firstName || '').trim() || 'Farm';
  const cleanLast = String(lastName || '').trim() || 'Owner';
  const cleanEmail = String(email || '').trim();
  const cleanPhone = String(phone || '').trim() || null;

  const { data: inserted, error: insertError } = await supabase
    .from('accounts')
    .insert({
      id: userId,
      first_name: cleanFirst,
      last_name: cleanLast,
      email: cleanEmail,
      phone: cleanPhone,
      role: 'owner',
      status: 'pending',
    })
    .select('id, role, status')
    .maybeSingle();

  if (!insertError && inserted?.id) {
    return { data: inserted, error: null };
  }

  if (insertError?.code === '23505') {
    const { data: rechecked } = await supabase
      .from('accounts')
      .select('id, role, status')
      .eq('id', userId)
      .maybeSingle();
    if (rechecked?.id) {
      return { data: rechecked, error: null };
    }
  }

  return { data: inserted || null, error: insertError || null };
}

let activeOwnerRegistrationCount = 0;

export function beginOwnerRegistration() {
  activeOwnerRegistrationCount += 1;
}

export function endOwnerRegistration() {
  activeOwnerRegistrationCount = Math.max(0, activeOwnerRegistrationCount - 1);
}

export function isOwnerRegistrationActive() {
  return activeOwnerRegistrationCount > 0;
}

const ownerFarmSaveLocks = new Map();

export async function saveOwnerFarm(ownerId, farmPayload, openingDays = null) {
  if (!ownerId) {
    return { data: null, error: new Error('Missing authenticated owner account.') };
  }

  const previousLock = ownerFarmSaveLocks.get(ownerId) || Promise.resolve();
  const currentOperation = previousLock.catch(() => {}).then(async () => {
    const rawProvince = String(farmPayload.province || '').trim();
    const matchedProvince = PROVINCES.find(
      (item) => item.toLowerCase() === rawProvince.toLowerCase()
    );
    const province = matchedProvince || 'Batangas';
    const baseFields = {
      name: String(farmPayload.name || '').trim(),
      intro: String(farmPayload.intro || '').trim(),
      city: String(farmPayload.city || '').trim(),
      province,
      address: String(farmPayload.address || '').trim(),
      pin: String(farmPayload.pin || '').trim() || null,
      main_photo_url: String(farmPayload.mainPhotoUrl ?? farmPayload.main_photo_url ?? '').trim() || null,
    };

    if (!baseFields.name || !baseFields.intro || !baseFields.city || !baseFields.address) {
      return {
        data: null,
        error: new Error('Farm name, introduction, city, and full address are required.'),
      };
    }

    let targetFarmId = farmPayload.id || null;
    if (!targetFarmId) {
      const { data: existingFarmRow } = await supabase
        .from('farms')
        .select('id')
        .eq('owner_id', ownerId)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();
      if (existingFarmRow?.id) {
        targetFarmId = existingFarmRow.id;
      }
    }

    const rawVerificationDocs =
      farmPayload.verificationDocuments ?? farmPayload.verification_documents ?? null;
    const formattedVerificationDocs = Array.isArray(rawVerificationDocs)
      ? formatVerificationMetadataEntries(rawVerificationDocs)
      : [];

    if (formattedVerificationDocs.length > 0) {
      if (targetFarmId) {
        const existingDocs = await fetchFarmVerificationMetadata(targetFarmId);
        const byPath = new Map();
        [...existingDocs, ...formattedVerificationDocs].forEach((doc) => {
          if (doc?.path) byPath.set(doc.path, doc);
        });
        baseFields.verification_documents = formatVerificationMetadataEntries(
          Array.from(byPath.values())
        );
      } else {
        baseFields.verification_documents = formattedVerificationDocs;
      }
    }

    const isProvinceConstraintError = (err) =>
      Boolean(
        err &&
          (err.code === '23514' ||
            String(err.message || '').toLowerCase().includes('farms_province_check'))
      );

    const isMissingVerificationColumnError = (err) => {
      if (!err) return false;
      const msg = String(err.message || '').toLowerCase();
      return (
        err.code === '42703' ||
        err.code === 'PGRST204' ||
        msg.includes('verification_documents')
      );
    };

    const omitVerificationDocuments = (fields) => {
      const next = { ...fields };
      delete next.verification_documents;
      return next;
    };

    const buildLegacyProvinceFields = (fields) => ({
      ...fields,
      province: 'Batangas',
      address: fields.address.toLowerCase().includes(fields.province.toLowerCase())
        ? fields.address
        : `${fields.address}, ${fields.province}`,
    });

    const FARM_SELECT_COLUMNS =
      'id, owner_id, name, intro, city, province, address, pin, main_photo_url, status, rejection_note, approved_at, approved_by, created_at';

    let savedFarm = null;

    if (targetFarmId) {
      let workingFields = { ...baseFields };
      let { data, error } = await supabase
        .from('farms')
        .update(workingFields)
        .eq('id', targetFarmId)
        .eq('owner_id', ownerId)
        .select(FARM_SELECT_COLUMNS)
        .single();

      if (error && isMissingVerificationColumnError(error)) {
        workingFields = omitVerificationDocuments(workingFields);
        const retry = await supabase
          .from('farms')
          .update(workingFields)
          .eq('id', targetFarmId)
          .eq('owner_id', ownerId)
          .select(FARM_SELECT_COLUMNS)
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error && isProvinceConstraintError(error)) {
        workingFields = buildLegacyProvinceFields(workingFields);
        const retry = await supabase
          .from('farms')
          .update(workingFields)
          .eq('id', targetFarmId)
          .eq('owner_id', ownerId)
          .select(FARM_SELECT_COLUMNS)
          .single();
        data = retry.data;
        error = retry.error;

        if (error && isMissingVerificationColumnError(error)) {
          const retryWithoutDocs = await supabase
            .from('farms')
            .update(omitVerificationDocuments(workingFields))
            .eq('id', targetFarmId)
            .eq('owner_id', ownerId)
            .select(FARM_SELECT_COLUMNS)
            .single();
          data = retryWithoutDocs.data;
          error = retryWithoutDocs.error;
        }
      }

      if (error) {
        return { data: null, error };
      }
      savedFarm = data;
    } else {
      let workingPayload = {
        owner_id: ownerId,
        ...baseFields,
        status: 'pending',
        approved_at: null,
        approved_by: null,
      };

      let { data, error } = await supabase
        .from('farms')
        .insert(workingPayload)
        .select(FARM_SELECT_COLUMNS)
        .single();

      if (error && isMissingVerificationColumnError(error)) {
        workingPayload = omitVerificationDocuments(workingPayload);
        const retry = await supabase
          .from('farms')
          .insert(workingPayload)
          .select(FARM_SELECT_COLUMNS)
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error && isProvinceConstraintError(error)) {
        workingPayload = {
          ...workingPayload,
          ...buildLegacyProvinceFields(baseFields),
        };
        if (!Object.prototype.hasOwnProperty.call(baseFields, 'verification_documents')) {
          workingPayload = omitVerificationDocuments(workingPayload);
        }
        const retry = await supabase
          .from('farms')
          .insert(workingPayload)
          .select(FARM_SELECT_COLUMNS)
          .single();
        data = retry.data;
        error = retry.error;

        if (error && isMissingVerificationColumnError(error)) {
          const retryWithoutDocs = await supabase
            .from('farms')
            .insert(omitVerificationDocuments(workingPayload))
            .select(FARM_SELECT_COLUMNS)
            .single();
          data = retryWithoutDocs.data;
          error = retryWithoutDocs.error;
        }
      }

      if (error) {
        return { data: null, error };
      }
      savedFarm = data;
    }

  let savedOpeningDays = [];

  if (Array.isArray(openingDays)) {
    const { error: deleteError } = await supabase
      .from('opening_days')
      .delete()
      .eq('farm_id', savedFarm.id);

    if (deleteError) {
      return { data: { farm: savedFarm, openingDays: [] }, error: deleteError };
    }

    const rowsToInsert = openingDays
      .map((day) => {
        const weekday = Number(day.weekday);
        const isClosed = Boolean(day.isClosed ?? day.is_closed);
        const opensAt = isClosed ? null : (day.opensAt ?? day.opens_at ?? '08:00') || '08:00';
        const closesAt = isClosed ? null : (day.closesAt ?? day.closes_at ?? '17:00') || '17:00';
        return {
          farm_id: savedFarm.id,
          weekday,
          opens_at: opensAt,
          closes_at: closesAt,
          is_closed: isClosed,
        };
      })
      .filter((day) => Number.isInteger(day.weekday) && day.weekday >= 0 && day.weekday <= 6);

    if (rowsToInsert.length > 0) {
      const { data: insertedDays, error: insertDaysError } = await supabase
        .from('opening_days')
        .insert(rowsToInsert)
        .select('id, farm_id, weekday, opens_at, closes_at, is_closed')
        .order('weekday', { ascending: true });

      if (insertDaysError) {
        return { data: { farm: savedFarm, openingDays: [] }, error: insertDaysError };
      }
      savedOpeningDays = insertedDays || [];
    }
  }

    return {
      data: {
        farm: savedFarm,
        openingDays: buildDefaultOpeningDays(savedOpeningDays),
      },
      error: null,
    };
  });

  ownerFarmSaveLocks.set(ownerId, currentOperation);
  try {
    return await currentOperation;
  } finally {
    if (ownerFarmSaveLocks.get(ownerId) === currentOperation) {
      ownerFarmSaveLocks.delete(ownerId);
    }
  }
}

const PENDING_FARM_DRAFT_PREFIX = 'agrivisit:pending-owner-farm:';

function getPendingFarmDraftKey(email) {
  const normalized = String(email || '').trim().toLowerCase();
  return normalized ? `${PENDING_FARM_DRAFT_PREFIX}${normalized}` : '';
}

export function savePendingOwnerFarmDraft(email, payload) {
  const key = getPendingFarmDraftKey(email);
  if (!key || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify({
        name: String(payload?.name || '').trim(),
        intro: String(payload?.intro || '').trim(),
        city: String(payload?.city || '').trim(),
        province: String(payload?.province || 'Batangas').trim() || 'Batangas',
        address: String(payload?.address || '').trim(),
        pin: String(payload?.pin || '').trim(),
        mainPhotoUrl: resolveFarmPhoto({
          name: String(payload?.name || '').trim(),
          mainPhotoUrl: String(payload?.mainPhotoUrl || '').trim(),
        }),
        savedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function readPendingOwnerFarmDraft(email) {
  const key = getPendingFarmDraftKey(email);
  if (!key || typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function clearPendingOwnerFarmDraft(email) {
  const key = getPendingFarmDraftKey(email);
  if (!key || typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

const ownerFarmSyncLocks = new Map();

export async function ensureOwnerFarmSynced(user, account) {
  const ownerId = user?.id || account?.id;
  if (!ownerId || account?.role !== 'owner') {
    return { data: null, error: null };
  }

  if (isOwnerRegistrationActive()) {
    return { data: null, error: null };
  }

  if (ownerFarmSaveLocks.has(ownerId)) {
    const pendingSave = await ownerFarmSaveLocks.get(ownerId).catch(() => null);
    if (pendingSave?.data?.farm?.id) {
      return { data: pendingSave.data.farm, error: null };
    }
  }

  if (ownerFarmSyncLocks.has(ownerId)) {
    return ownerFarmSyncLocks.get(ownerId);
  }

  const runSync = (async () => {
    const email = user?.email || account?.email || '';

    const { data: existingFarm, error: checkError } = await supabase
      .from('farms')
      .select('id, owner_id, name, status')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (!checkError && existingFarm?.id) {
      clearPendingOwnerFarmDraft(email);
      return { data: existingFarm, error: null };
    }

    if (isOwnerRegistrationActive()) {
      return { data: null, error: null };
    }

    const draft = readPendingOwnerFarmDraft(email);
    const meta = user?.user_metadata || {};

    const farmName = String(draft?.name || meta.farm_name || '').trim();
    const farmCity = String(draft?.city || meta.farm_city || meta.city || '').trim();
    const farmProvince = String(draft?.province || meta.farm_province || meta.province || 'Batangas').trim();
    const farmAddress = String(draft?.address || meta.farm_address || meta.address || '').trim();
    const farmPin = String(draft?.pin || meta.farm_pin || '').trim();
    const farmIntro = String(
      draft?.intro ||
        meta.farm_intro ||
        (farmName ? `${farmName} in ${farmCity || farmProvince}, ${farmProvince}` : '')
    ).trim();
    const mainPhotoUrl = resolveFarmPhoto({
      name: farmName,
      id: ownerId,
      mainPhotoUrl: String(draft?.mainPhotoUrl || meta.farm_photo_url || '').trim(),
    });

    if (farmName && farmCity && farmAddress) {
      const { data: savedData, error: saveError } = await saveOwnerFarm(
        ownerId,
        {
          name: farmName,
          intro: farmIntro || `${farmName} in ${farmCity}, ${farmProvince}`,
          city: farmCity,
          province: farmProvince,
          address: farmAddress,
          pin: farmPin,
          mainPhotoUrl,
        },
        buildDefaultOpeningDays([])
      );

      if (!saveError && savedData?.farm?.id) {
        clearPendingOwnerFarmDraft(email);
        return { data: savedData.farm, error: null };
      }
    }

    const { data: recheckedFarm } = await supabase
      .from('farms')
      .select('id, owner_id, name, status')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (recheckedFarm?.id) {
      clearPendingOwnerFarmDraft(email);
      return { data: recheckedFarm, error: null };
    }

    const { data: syncedFarmId, error: rpcError } = await supabase.rpc('sync_owner_farm_from_auth', {
      target_owner_id: ownerId,
    });

    if (!rpcError && syncedFarmId) {
      clearPendingOwnerFarmDraft(email);
      return { data: { id: syncedFarmId }, error: null };
    }

    return { data: null, error: rpcError || null };
  })();

  ownerFarmSyncLocks.set(ownerId, runSync);
  try {
    return await runSync;
  } finally {
    ownerFarmSyncLocks.delete(ownerId);
  }
}

export async function uploadVerificationDocument({
  file,
  farmId,
  ownerId = null,
  docType = 'document',
} = {}) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const activeOwnerId = ownerId || user?.id || null;

  if (!activeOwnerId && !farmId) {
    return {
      data: null,
      error: new Error('[auth] Sign in before uploading verification documents.'),
    };
  }

  const targetCategory = normalizeDocumentCategory(docType);
  if (farmId && (targetCategory === 'business_permit' || targetCategory === 'owner_id')) {
    const storedDocuments = await fetchFarmVerificationMetadata(farmId);
    const { data: existingDocs } = await listSubmittedFarmDocuments({
      ownerId: activeOwnerId,
      farmId,
      storedDocuments,
    });
    const duplicate = (existingDocs || []).find(
      (doc) => normalizeDocumentCategory(doc) === targetCategory
    );
    if (duplicate) {
      return {
        data: null,
        error: new Error(
          'Only 1 file is allowed per document type. Remove the existing file before uploading a new one.'
        ),
      };
    }
  }

  const primaryFolder = farmId || activeOwnerId;
  let uploadResult = await uploadFarmDocument(file, primaryFolder, docType);

  if (uploadResult.error && farmId && activeOwnerId && primaryFolder !== activeOwnerId) {
    const errText = String(uploadResult.error.message || '').toLowerCase();
    if (errText.includes('row-level security') || errText.includes('policy')) {
      console.warn(
        `[VerificationUpload] storage.upload retry via owner folder (${activeOwnerId}) after farm folder denial:`,
        uploadResult.error.message
      );
      const fallbackResult = await uploadFarmDocument(file, activeOwnerId, docType);
      if (!fallbackResult.error) {
        uploadResult = fallbackResult;
      }
    }
  }

  if (uploadResult.error) {
    console.error(
      `[VerificationUpload] step="storage.upload" bucket="${FARM_DOCUMENTS_BUCKET}" folder="${primaryFolder}" error:`,
      uploadResult.error
    );
    return {
      data: null,
      error: new Error(
        `[storage.upload · bucket "${FARM_DOCUMENTS_BUCKET}"] ${uploadResult.error.message}`
      ),
    };
  }

  const uploadedDoc = uploadResult.data;

  if (farmId) {
    const { error: metaError } = await saveFarmVerificationMetadata(farmId, [uploadedDoc], {
      ownerId: activeOwnerId,
      merge: true,
    });

    if (metaError) {
      console.error(
        `[VerificationUpload] step="db.update" table="public.farms" column="verification_documents" farmId="${farmId}" error:`,
        metaError
      );
      return {
        data: uploadedDoc,
        error: new Error(`[db.update · table "public.farms"] ${metaError.message}`),
      };
    }
  }

  return { data: uploadedDoc, error: null };
}

export async function getVerificationDocumentUrl(doc, options = {}) {
  const path = typeof doc === 'string' ? doc : doc?.path;
  if (!path) {
    return { data: null, error: new Error('Missing verification document path.') };
  }
  if (doc?.signedUrl) {
    return { data: { signedUrl: doc.signedUrl }, error: null };
  }
  return createDocumentSignedUrl(path, 3600, options);
}

export async function removeVerificationDocument(farmId, doc, { ownerId = null } = {}) {
  const path = typeof doc === 'string' ? doc : String(doc?.path || '').trim();
  const bucket = doc?.bucket || FARM_DOCUMENTS_BUCKET;

  if (!farmId && !path) {
    return { data: null, error: new Error('Missing farm ID and verification document path.') };
  }

  let activeOwnerId = ownerId;
  if (!activeOwnerId) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    activeOwnerId = user?.id || null;
  }

  if (path) {
    const { error: storageError } = await supabase.storage.from(bucket).remove([path]);
    if (storageError) {
      console.error(
        `[VerificationRemove] step="storage.remove" bucket="${bucket}" path="${path}" error:`,
        storageError
      );
      return {
        data: null,
        error: new Error(`[storage.remove · bucket "${bucket}"] ${storageError.message}`),
      };
    }
  }

  if (farmId) {
    const { data: remainingDocs, error: metaError } = await removeFarmVerificationMetadata(
      farmId,
      doc || path,
      { ownerId: activeOwnerId }
    );
    if (metaError) {
      console.error(
        `[VerificationRemove] step="db.update" table="public.farms" column="verification_documents" farmId="${farmId}" error:`,
        metaError
      );
      return {
        data: remainingDocs || [],
        error: new Error(`[db.update · table "public.farms"] ${metaError.message}`),
      };
    }
    return { data: remainingDocs || [], error: null };
  }

  return { data: [], error: null };
}

export async function saveOwnerExperience(farmId, experiencePayload) {
  if (!farmId) {
    return { data: null, error: new Error('Create your farm profile before adding experiences.') };
  }

  const fields = {
    category_id: experiencePayload.categoryId ?? experiencePayload.category_id,
    name: String(experiencePayload.name || '').trim(),
    description: String(experiencePayload.description || '').trim() || null,
    duration_minutes: Math.max(15, Number(experiencePayload.durationMinutes ?? experiencePayload.duration_minutes ?? 90)),
    price_per_guest: Math.max(0, Number(experiencePayload.pricePerGuest ?? experiencePayload.price_per_guest ?? 0)),
    max_guests: Math.max(1, Number(experiencePayload.maxGuests ?? experiencePayload.max_guests ?? 10)),
    photo_url: String(experiencePayload.photoUrl ?? experiencePayload.photo_url ?? '').trim() || null,
    status: experiencePayload.status === 'published' ? 'published' : 'draft',
  };

  if (!fields.name || !fields.category_id) {
    return {
      data: null,
      error: new Error('Experience name and category are required.'),
    };
  }

  if (experiencePayload.id) {
    const { data, error } = await supabase
      .from('experiences')
      .update(fields)
      .eq('id', experiencePayload.id)
      .eq('farm_id', farmId)
      .select(`
        id,
        farm_id,
        category_id,
        name,
        description,
        duration_minutes,
        price_per_guest,
        max_guests,
        photo_url,
        status,
        categories (id, name),
        experience_slots (id, experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
      `)
      .single();

    if (error) return { data: null, error };
    return { data: normalizeOwnerExperience(data), error: null };
  }

  const { data, error } = await supabase
    .from('experiences')
    .insert({
      farm_id: farmId,
      ...fields,
    })
    .select(`
      id,
      farm_id,
      category_id,
      name,
      description,
      duration_minutes,
      price_per_guest,
      max_guests,
      photo_url,
      status,
      categories (id, name),
      experience_slots (id, experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open)
    `)
    .single();

  if (error) return { data: null, error };
  return { data: normalizeOwnerExperience(data), error: null };
}

export async function saveExperienceSlot(experienceId, slotPayload) {
  if (!experienceId) {
    return { data: null, error: new Error('Select an experience before managing slots.') };
  }

  const capacity = Math.max(1, Number(slotPayload.capacity ?? 1));
  const fields = {
    slot_date: slotPayload.slotDate ?? slotPayload.slot_date,
    starts_at: slotPayload.startsAt ?? slotPayload.starts_at,
    ends_at: slotPayload.endsAt ?? slotPayload.ends_at,
    capacity,
    is_open: slotPayload.isOpen ?? slotPayload.is_open ?? true,
  };

  if (!fields.slot_date || !fields.starts_at || !fields.ends_at) {
    return {
      data: null,
      error: new Error('Slot date, start time, and end time are required.'),
    };
  }

  if (slotPayload.id) {
    const { data, error } = await supabase
      .from('experience_slots')
      .update(fields)
      .eq('id', slotPayload.id)
      .eq('experience_id', experienceId)
      .select('id, experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open')
      .single();

    if (error) {
      if (error.code === '23514') {
        return {
          data: null,
          error: new Error('Capacity cannot be less than the number of already booked guests.'),
        };
      }
      return { data: null, error };
    }

    return { data: normalizeOwnerSlot(data), error: null };
  }

  const { data, error } = await supabase
    .from('experience_slots')
    .insert({
      experience_id: experienceId,
      ...fields,
      booked_count: 0,
    })
    .select('id, experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open')
    .single();

  if (error) return { data: null, error };
  return { data: normalizeOwnerSlot(data), error: null };
}

export async function toggleSlotOpen(slotId, isOpen) {
  const { data, error } = await supabase
    .from('experience_slots')
    .update({ is_open: Boolean(isOpen) })
    .eq('id', slotId)
    .select('id, experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open')
    .single();

  if (error) return { data: null, error };
  return { data: normalizeOwnerSlot(data), error: null };
}

export async function deleteExperienceSlot(slotId) {
  if (!slotId) {
    return { error: new Error('Missing slot ID.') };
  }

  const { data: existing, error: fetchError } = await supabase
    .from('experience_slots')
    .select('id, booked_count')
    .eq('id', slotId)
    .maybeSingle();

  if (fetchError) return { error: fetchError };
  if (!existing) return { error: new Error('Session slot not found.') };
  if ((existing.booked_count ?? 0) > 0) {
    return {
      error: new Error(
        'This slot already has booked guests. Close it to new bookings instead of removing it.'
      ),
    };
  }

  const { error } = await supabase.from('experience_slots').delete().eq('id', slotId);
  if (error) {
    if (error.code === '23503') {
      return {
        error: new Error(
          'This slot is linked to an existing booking record. Close it to new bookings instead.'
        ),
      };
    }
    return { error };
  }

  return { error: null };
}

export async function confirmOwnerBooking(bookingId, { markCashPaid = true } = {}) {
  const { data: existing, error: fetchError } = await supabase
    .from('bookings')
    .select(`
      id,
      ref,
      status,
      payment_method,
      payments (
        id,
        provider,
        status,
        paid_at
      ),
      tickets (
        id,
        booking_id,
        code,
        issued_at,
        used_at
      )
    `)
    .eq('id', bookingId)
    .maybeSingle();

  if (fetchError) {
    return { data: null, error: fetchError };
  }
  if (!existing) {
    return { data: null, error: new Error('Booking not found.') };
  }

  const { data: updatedBooking, error: updateError } = await supabase
    .from('bookings')
    .update({ status: 'confirmed' })
    .eq('id', bookingId)
    .select('id, ref, status')
    .single();

  if (updateError) {
    return { data: null, error: updateError };
  }

  const payments = Array.isArray(existing.payments)
    ? existing.payments
    : existing.payments
      ? [existing.payments]
      : [];
  const pendingCashPayment = payments.find(
    (payment) => payment.provider === 'cash' && payment.status === 'pending'
  );

  let updatedPayment = payments[0] || null;
  if (markCashPaid && pendingCashPayment) {
    const { data: paidRow, error: paymentError } = await supabase
      .from('payments')
      .update({
        status: 'paid',
        paid_at: new Date().toISOString(),
      })
      .eq('id', pendingCashPayment.id)
      .select('id, provider, provider_ref, amount, status, paid_at')
      .single();

    if (paymentError) {
      return { data: { booking: updatedBooking, payment: null, ticket: null }, error: paymentError };
    }
    updatedPayment = paidRow;
  }

  const existingTicket = Array.isArray(existing.tickets)
    ? existing.tickets[0] || null
    : existing.tickets || null;

  let issuedTicket = existingTicket;
  if (!issuedTicket) {
    let ticketError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const code = generateTicketCode();
      const { data: ticketRow, error } = await supabase
        .from('tickets')
        .insert({
          booking_id: bookingId,
          code,
        })
        .select('id, booking_id, code, issued_at, used_at')
        .single();

      if (!error) {
        issuedTicket = ticketRow;
        ticketError = null;
        break;
      }
      ticketError = error;
      if (error.code !== '23505') break;
    }

    if (ticketError) {
      return {
        data: { booking: updatedBooking, payment: updatedPayment, ticket: null },
        error: ticketError,
      };
    }
  }

  return {
    data: {
      booking: updatedBooking,
      payment: updatedPayment,
      ticket: issuedTicket,
    },
    error: null,
  };
}

export async function declineOwnerBooking(bookingId, reason = 'Declined by farm owner') {
  const { data: existing, error: fetchError } = await supabase
    .from('bookings')
    .select('id, status, payment_method, payments (id, provider, status)')
    .eq('id', bookingId)
    .maybeSingle();

  if (fetchError) {
    return { data: null, error: fetchError };
  }
  if (!existing) {
    return { data: null, error: new Error('Booking not found.') };
  }

  const { data: updatedBooking, error: updateError } = await supabase
    .from('bookings')
    .update({
      status: 'declined',
      cancellation_reason: reason,
    })
    .eq('id', bookingId)
    .select('id, status, cancellation_reason')
    .single();

  if (updateError) {
    return { data: null, error: updateError };
  }

  const payments = Array.isArray(existing.payments)
    ? existing.payments
    : existing.payments
      ? [existing.payments]
      : [];
  const payment = payments[0];

  if (payment) {
    const nextPaymentStatus =
      payment.status === 'paid' ? 'refunded' : payment.status === 'pending' ? 'failed' : null;
    if (nextPaymentStatus) {
      await supabase
        .from('payments')
        .update({ status: nextPaymentStatus })
        .eq('id', payment.id);
    }
  }

  return { data: updatedBooking, error: null };
}

export async function checkInTicket(ticketId, farmId = null) {
  const nowIso = new Date().toISOString();

  if (farmId) {
    const { data: ticketLookup, error: lookupError } = await supabase
      .from('tickets')
      .select('id, booking_id, bookings (id, farm_id)')
      .eq('id', ticketId)
      .maybeSingle();

    if (lookupError) {
      return {
        data: null,
        error: new Error(sanitizeErrorMessage(lookupError, 'Check-in failed. Please try again.')),
      };
    }

    const linkedBooking = Array.isArray(ticketLookup?.bookings)
      ? ticketLookup.bookings[0]
      : ticketLookup?.bookings;

    if (!ticketLookup || !linkedBooking || linkedBooking.farm_id !== farmId) {
      return {
        data: null,
        error: new Error('Invalid ticket for this farm.'),
      };
    }
  }

  const { data: ticketRow, error: ticketError } = await supabase
    .from('tickets')
    .update({ used_at: nowIso })
    .eq('id', ticketId)
    .select('id, booking_id, code, issued_at, used_at')
    .single();

  if (ticketError) {
    return {
      data: null,
      error: new Error(sanitizeErrorMessage(ticketError, 'Check-in failed. Please try again.')),
    };
  }

  let bookingQuery = supabase
    .from('bookings')
    .update({
      status: 'completed',
      checked_in_at: nowIso,
    })
    .eq('id', ticketRow.booking_id);

  if (farmId) {
    bookingQuery = bookingQuery.eq('farm_id', farmId);
  }

  const { data: bookingRow, error: bookingError } = await bookingQuery
    .select('id, ref, status, checked_in_at')
    .maybeSingle();

  if (bookingError || !bookingRow) {
    return {
      data: { ticket: ticketRow, booking: null },
      error: new Error(
        bookingError
          ? sanitizeErrorMessage(bookingError, 'Check-in failed. Please try again.')
          : 'Invalid ticket for this farm.'
      ),
    };
  }

  await supabase
    .from('payments')
    .update({ status: 'paid', paid_at: nowIso })
    .eq('booking_id', ticketRow.booking_id)
    .eq('provider', 'cash')
    .eq('status', 'pending');

  return {
    data: { ticket: ticketRow, booking: bookingRow },
    error: null,
  };
}

export async function completeBooking(bookingId, farmId = null) {
  const nowIso = new Date().toISOString();

  let bookingQuery = supabase
    .from('bookings')
    .update({
      status: 'completed',
      checked_in_at: nowIso,
    })
    .eq('id', bookingId);

  if (farmId) {
    bookingQuery = bookingQuery.eq('farm_id', farmId);
  }

  const { data: bookingRow, error: bookingError } = await bookingQuery
    .select('id, ref, status, checked_in_at')
    .maybeSingle();

  if (bookingError || !bookingRow) {
    return {
      data: null,
      error: new Error(
        bookingError
          ? sanitizeErrorMessage(bookingError, 'Check-in failed. Please try again.')
          : 'Invalid ticket for this farm.'
      ),
    };
  }

  const { data: ticketRow } = await supabase
    .from('tickets')
    .update({ used_at: nowIso })
    .eq('booking_id', bookingId)
    .is('used_at', null)
    .select('id, booking_id, code, issued_at, used_at')
    .maybeSingle();

  await supabase
    .from('payments')
    .update({ status: 'paid', paid_at: nowIso })
    .eq('booking_id', bookingId)
    .eq('provider', 'cash')
    .eq('status', 'pending');

  return {
    data: { booking: bookingRow, ticket: ticketRow || null },
    error: null,
  };
}
