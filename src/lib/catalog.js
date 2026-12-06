import { supabase } from './supabase.js';
import { PROVINCE_COORDINATES } from '../data/philippines.js';
import { resolveExperiencePhoto, resolveFarmPhoto } from './media.js';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function slugifyCategory(name = '') {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const FALLBACK_CATEGORY_ICONS = ['sprout', 'sun', 'tractor', 'leaf-check', 'tags'];

export function getCategoryIcon(slugOrName = '') {
  const normalized = slugifyCategory(slugOrName);

  if (
    !normalized ||
    normalized === 'all' ||
    normalized === 'all-experiences' ||
    normalized === 'all-categories'
  ) {
    return 'layout-grid';
  }
  if (
    normalized === 'farm-tours' ||
    normalized === 'tours' ||
    normalized.includes('tour') ||
    normalized.includes('walk') ||
    normalized.includes('trail')
  ) {
    return 'compass';
  }
  if (
    normalized === 'farm-to-table' ||
    normalized === 'dining' ||
    normalized.includes('table') ||
    normalized.includes('dining') ||
    normalized.includes('meal') ||
    normalized.includes('food') ||
    normalized.includes('culinary') ||
    normalized.includes('tasting')
  ) {
    return 'utensils';
  }
  if (
    normalized === 'fruit-picking' ||
    normalized === 'harvest' ||
    normalized.includes('fruit') ||
    normalized.includes('pick') ||
    normalized.includes('harvest') ||
    normalized.includes('orchard') ||
    normalized.includes('berry')
  ) {
    return 'fruit';
  }
  if (
    normalized === 'workshops' ||
    normalized === 'workshop' ||
    normalized === 'craft' ||
    normalized.includes('workshop') ||
    normalized.includes('craft') ||
    normalized.includes('class') ||
    normalized.includes('cooking') ||
    normalized.includes('herb')
  ) {
    return 'mortar';
  }

  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_CATEGORY_ICONS[hash % FALLBACK_CATEGORY_ICONS.length];
}

export function formatPeso(value) {
  const amount = Number(value ?? 0);
  const formatted = amount.toLocaleString('en-PH', {
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `₱${formatted}`;
}

export function formatDuration(minutes) {
  const total = Number(minutes ?? 0);
  if (!total) return '';
  if (total < 60) return `${total} minutes`;
  if (total === 60) return '1 hour';
  if (total === 90) return '90 minutes';
  if (total % 60 === 0) return `${total / 60} hours`;
  const hrs = Math.floor(total / 60);
  const mins = total % 60;
  return `${hrs} hr${hrs > 1 ? 's' : ''} ${mins} min`;
}

export function formatTime(timeValue) {
  if (!timeValue) return '';
  const [rawHours, rawMinutes] = String(timeValue).split(':');
  const hours = Number.parseInt(rawHours, 10);
  const minutes = Number.parseInt(rawMinutes ?? '0', 10);
  if (Number.isNaN(hours)) return '';
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 || 12;
  const displayMinutes = String(Number.isNaN(minutes) ? 0 : minutes).padStart(2, '0');
  return `${displayHour}:${displayMinutes} ${period}`;
}

export function formatSlotDate(dateValue) {
  if (!dateValue) return '';
  const parts = String(dateValue).split('-').map((part) => Number.parseInt(part, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) return String(dateValue);
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  return date.toLocaleDateString('en-PH', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatFarmLocation(city = '', province = '') {
  const cleanCity = String(city || '').trim();
  const cleanProvince = String(province || '').trim();
  if (!cleanCity) return cleanProvince;
  if (!cleanProvince) return cleanCity;
  const escapedProvince = cleanProvince.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const endsWithProvince = new RegExp(`(?:,|\\s|·|-)+${escapedProvince}$`, 'i').test(cleanCity);
  if (cleanCity.toLowerCase() === cleanProvince.toLowerCase() || endsWithProvince) {
    return cleanCity;
  }
  return `${cleanCity}, ${cleanProvince}`;
}

export function toIsoDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function matchesDateFilter(openSlots = [], dateFilter = '') {
  const query = String(dateFilter || '').trim().toLowerCase();
  if (!query || query === 'any date') return true;
  if (!Array.isArray(openSlots) || openSlots.length === 0) return false;

  if (query === 'this-weekend') {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const dayOfWeek = today.getDay();
    const weekendDates = new Set();
    if (dayOfWeek === 6) {
      weekendDates.add(toIsoDateString(today));
      const sun = new Date(today);
      sun.setDate(today.getDate() + 1);
      weekendDates.add(toIsoDateString(sun));
    } else if (dayOfWeek === 0) {
      weekendDates.add(toIsoDateString(today));
    } else {
      const daysUntilSat = 6 - dayOfWeek;
      const sat = new Date(today);
      sat.setDate(today.getDate() + daysUntilSat);
      const sun = new Date(sat);
      sun.setDate(sat.getDate() + 1);
      weekendDates.add(toIsoDateString(sat));
      weekendDates.add(toIsoDateString(sun));
    }
    return openSlots.some((slot) => weekendDates.has(slot.slotDate));
  }

  if (query === 'next-7-days') {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(today);
    end.setDate(today.getDate() + 7);
    const startIso = toIsoDateString(today);
    const endIso = toIsoDateString(end);
    return openSlots.some((slot) => slot.slotDate >= startIso && slot.slotDate <= endIso);
  }

  return openSlots.some((slot) =>
    `${slot.slotDate} ${slot.dateLabel}`.toLowerCase().includes(query)
  );
}

export function isValidPhotoUrl(url) {
  const cleaned = String(url || '').trim();
  if (!cleaned) return true;
  if (/^\/(?!\/)[^\s]+$/.test(cleaned)) return true;
  try {
    const parsed = new URL(cleaned);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseCoordinates(pin, province) {
  if (pin) {
    const dmsMatch = String(pin).match(
      /(-?\d+(?:\.\d+)?)\s*°?\s*([NS])?\s*,\s*(-?\d+(?:\.\d+)?)\s*°?\s*([EW])?/i
    );
    if (dmsMatch) {
      let latitude = Number.parseFloat(dmsMatch[1]);
      let longitude = Number.parseFloat(dmsMatch[3]);
      if (dmsMatch[2]?.toUpperCase() === 'S') latitude = -Math.abs(latitude);
      if (dmsMatch[4]?.toUpperCase() === 'W') longitude = -Math.abs(longitude);
      if (
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180
      ) {
        return { latitude, longitude };
      }
    }
  }
  const coords = PROVINCE_COORDINATES[province];
  if (Array.isArray(coords) && coords.length === 2) {
    return { latitude: coords[0], longitude: coords[1] };
  }
  // Neutral geographic center of the Philippines when province is unknown
  return { latitude: 12.8797, longitude: 121.774 };
}

export function formatOpeningHoursSummary(openingDays = []) {
  const openDays = [...openingDays]
    .filter((day) => !day.is_closed && day.opens_at && day.closes_at)
    .sort((a, b) => a.weekday - b.weekday);

  if (openDays.length === 0) return 'By appointment';

  const groups = new Map();
  openDays.forEach((day) => {
    const range = `${formatTime(day.opens_at)} – ${formatTime(day.closes_at)}`;
    if (!groups.has(range)) groups.set(range, []);
    groups.get(range).push(WEEKDAY_SHORT[day.weekday] ?? '');
  });

  return Array.from(groups.entries())
    .map(([range, days]) => {
      const dayLabel =
        days.length > 1
          ? `${days.slice(0, -1).join(', ')} & ${days[days.length - 1]}`
          : days[0];
      return `${dayLabel}, ${range}`;
    })
    .join(' · ');
}

export function normalizeOpeningDays(openingDays = []) {
  return [...openingDays]
    .sort((a, b) => a.weekday - b.weekday)
    .map((day) => ({
      id: day.id,
      weekday: day.weekday,
      dayName: WEEKDAY_LONG[day.weekday] || '',
      dayShort: WEEKDAY_SHORT[day.weekday] || '',
      opensAt: day.opens_at,
      closesAt: day.closes_at,
      isClosed: Boolean(day.is_closed),
      hoursLabel:
        day.is_closed || !day.opens_at || !day.closes_at
          ? 'Closed'
          : `${formatTime(day.opens_at)} – ${formatTime(day.closes_at)}`,
    }));
}

function normalizeSlot(slot) {
  const capacity = Number(slot.capacity ?? 0);
  const bookedCount = Number(slot.booked_count ?? 0);
  const slotsLeft = Math.max(0, capacity - bookedCount);
  return {
    id: slot.id,
    experienceId: slot.experience_id,
    slotDate: slot.slot_date,
    dateLabel: formatSlotDate(slot.slot_date),
    startsAt: slot.starts_at,
    endsAt: slot.ends_at,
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

function normalizeExperience(exp, farmFallback = null) {
  const farm = exp.farms || farmFallback;
  const categoryName = exp.categories?.name || 'Farm experience';
  const categorySlug = slugifyCategory(categoryName);
  const openSlots = sortSlots(
    (exp.experience_slots || [])
      .filter((slot) => slot.is_open)
      .map(normalizeSlot)
  );
  const availableSlots = openSlots.filter((slot) => slot.slotsLeft > 0);
  const totalSlotsLeft = availableSlots.reduce((sum, slot) => sum + slot.slotsLeft, 0);
  const nextSlot = availableSlots[0] || openSlots[0] || null;

  return {
    id: exp.id,
    farmId: exp.farm_id || farm?.id || null,
    farmName: farm?.name || '',
    farmCity: farm?.city || '',
    farmProvince: farm?.province || '',
    farmAddress: farm?.address || '',
    categoryId: exp.category_id,
    categoryLabel: categoryName,
    categorySlug,
    name: exp.name,
    description: exp.description || '',
    durationMinutes: Number(exp.duration_minutes ?? 0),
    durationLabel: formatDuration(exp.duration_minutes),
    price: Number(exp.price_per_guest ?? 0),
    priceLabel: formatPeso(exp.price_per_guest),
    maxGuests: Number(exp.max_guests ?? 0),
    photo: resolveExperiencePhoto({
      name: exp.name,
      id: exp.id,
      categoryName,
      photoUrl: exp.photo_url,
    }),
    status: exp.status,
    slots: openSlots,
    availableSlots,
    totalSlotsLeft,
    nextSlot,
  };
}

function normalizeFarm(row) {
  const publishedExperiences = (row.experiences || [])
    .filter((exp) => exp.status === 'published')
    .map((exp) => normalizeExperience(exp, row))
    .sort((a, b) => a.price - b.price);

  const allOpenSlots = sortSlots(
    publishedExperiences.flatMap((exp) =>
      exp.slots.map((slot) => ({
        ...slot,
        experienceName: exp.name,
        experiencePrice: exp.price,
      }))
    )
  );
  const availableSlots = allOpenSlots.filter((slot) => slot.slotsLeft > 0);
  const nextSlot = availableSlots[0] || allOpenSlots[0] || null;
  const totalSlotsLeft = availableSlots.reduce((sum, slot) => sum + slot.slotsLeft, 0);
  const maxAvailableSlotCapacity = availableSlots.reduce(
    (max, slot) => Math.max(max, slot.slotsLeft),
    0
  );
  const maxGroupSize = publishedExperiences.reduce(
    (max, exp) => Math.max(max, exp.maxGuests),
    0
  );

  const primaryExperience = publishedExperiences[0] || null;
  const categoryLabels = Array.from(
    new Set(publishedExperiences.map((exp) => exp.categoryLabel))
  );
  const categorySlugs = Array.from(
    new Set(publishedExperiences.map((exp) => exp.categorySlug))
  );
  const { latitude, longitude } = parseCoordinates(row.pin, row.province);
  const openingDays = normalizeOpeningDays(row.opening_days || []);

  return {
    id: row.id,
    name: row.name,
    intro: row.intro || '',
    city: row.city || '',
    province: row.province || '',
    address: row.address || '',
    pin: row.pin || '',
    photo: resolveFarmPhoto({
      name: row.name,
      id: row.id,
      mainPhotoUrl: row.main_photo_url,
    }),
    status: row.status,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
    latitude,
    longitude,
    openingDays,
    openingHoursSummary: formatOpeningHoursSummary(row.opening_days || []),
    experiences: publishedExperiences,
    experienceCount: publishedExperiences.length,
    primaryExperience,
    category: categoryLabels[0] || 'Farm experience',
    categories: categoryLabels,
    categoryKeys: categorySlugs,
    price: primaryExperience ? primaryExperience.price : null,
    priceLabel: primaryExperience ? primaryExperience.priceLabel : null,
    totalSlotsLeft,
    maxAvailableSlotCapacity,
    maxGroupSize,
    nextSlot,
    openSlots: allOpenSlots,
  };
}

const FARM_CATALOG_SELECT = `
  id,
  name,
  intro,
  city,
  province,
  address,
  pin,
  main_photo_url,
  status,
  approved_at,
  created_at,
  opening_days (
    id,
    weekday,
    opens_at,
    closes_at,
    is_closed
  ),
  experiences (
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
  )
`;

export async function fetchCategories() {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name, is_archived')
    .eq('is_archived', false)
    .order('name', { ascending: true });

  if (error) {
    return { data: [], error };
  }

  const normalized = (data || []).map((row) => {
    const slug = slugifyCategory(row.name);
    return {
      id: row.id,
      name: row.name,
      slug,
      icon: getCategoryIcon(slug),
    };
  });

  return { data: normalized, error: null };
}

export async function fetchApprovedFarms() {
  const { data, error } = await supabase
    .from('farms')
    .select(FARM_CATALOG_SELECT)
    .eq('status', 'approved')
    .order('approved_at', { ascending: true });

  if (error) {
    return { data: [], error };
  }

  return {
    data: (data || []).map(normalizeFarm),
    error: null,
  };
}

export async function fetchPublishedExperiences() {
  const { data, error } = await supabase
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
      farms (
        id,
        name,
        city,
        province,
        address,
        pin,
        main_photo_url,
        status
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
    .eq('status', 'published')
    .order('price_per_guest', { ascending: true });

  if (error) {
    return { data: [], error };
  }

  const normalized = (data || [])
    .filter((exp) => exp.status === 'published' && exp.farms?.status === 'approved')
    .map((exp) => normalizeExperience(exp));

  return { data: normalized, error: null };
}

export async function fetchFarmDetail(farmId) {
  let query = supabase
    .from('farms')
    .select(FARM_CATALOG_SELECT)
    .eq('status', 'approved');

  if (farmId) {
    query = query.eq('id', farmId);
  } else {
    query = query.order('approved_at', { ascending: true }).limit(1);
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    return { data: null, error };
  }

  return {
    data: data ? normalizeFarm(data) : null,
    error: null,
  };
}
