import { supabase } from './supabase.js';
import {
  formatDuration,
  formatPeso,
  formatSlotDate,
  formatTime,
  slugifyCategory,
} from './catalog.js';
import { getPaymentMethodLabel } from './bookings.js';
import {
  createDocumentSignedUrl,
  fetchFarmVerificationMetadata,
  listSubmittedFarmDocuments,
} from './storage.js';
import { resolveExperiencePhoto, resolveFarmPhoto } from './media.js';

export const ACCOUNT_STATUSES = ['active', 'pending', 'suspended'];

export const EXPERIENCE_STATUSES = ['published', 'draft'];

export const FARM_STATUSES = [
  'pending',
  'approved',
  'documents_missing',
  'visit_due',
  'suspended',
];

export const REVIEW_STATUSES = ['published', 'hidden'];

const ADMIN_ACTIVITY_STORAGE_KEY = 'agrivisit:admin:activity_logs';

function isMissingRelationOrColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const message = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    message.includes('does not exist') ||
    message.includes('could not find')
  );
}

function readLocalActivityLogs() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ADMIN_ACTIVITY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalActivityLogs(entries = []) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      ADMIN_ACTIVITY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, 40))
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function normalizeActivityLog(row, accountMap = new Map()) {
  const adminId = row.admin_id ?? row.adminId ?? null;
  const adminAccount = adminId ? accountMap.get(adminId) || null : null;
  return {
    id: row.id || `${row.action}-${row.target_id || row.targetId || ''}-${row.created_at || row.createdAt || ''}`,
    adminId,
    adminName: row.adminName || adminAccount?.fullName || 'Administrator',
    action: row.action || 'moderation_update',
    targetType: row.target_type ?? row.targetType ?? 'review',
    targetId: row.target_id ?? row.targetId ?? null,
    summary: row.summary || 'Moderation action recorded',
    details: row.details || {},
    createdAt: row.created_at ?? row.createdAt ?? new Date().toISOString(),
  };
}

export async function recordAdminActivityLog({
  adminId = null,
  action,
  targetType = 'review',
  targetId = null,
  summary,
  details = {},
}) {
  const createdAt = new Date().toISOString();
  const localEntry = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    admin_id: adminId || null,
    action: action || 'moderation_update',
    target_type: targetType,
    target_id: targetId ? String(targetId) : null,
    summary: summary || 'Moderation action recorded',
    details,
    created_at: createdAt,
  };

  const existingLocal = readLocalActivityLogs();
  writeLocalActivityLogs([localEntry, ...existingLocal]);

  try {
    const { data, error } = await supabase
      .from('admin_activity_logs')
      .insert({
        admin_id: adminId || null,
        action: localEntry.action,
        target_type: localEntry.target_type,
        target_id: localEntry.target_id,
        summary: localEntry.summary,
        details: localEntry.details,
      })
      .select('id, admin_id, action, target_type, target_id, summary, details, created_at')
      .single();

    if (!error && data) {
      return { data: normalizeActivityLog(data), error: null };
    }
    if (error && !isMissingRelationOrColumnError(error)) {
      return { data: normalizeActivityLog(localEntry), error: null };
    }
  } catch {
    // Fallback cleanly to local activity audit trail
  }

  return { data: normalizeActivityLog(localEntry), error: null };
}

const APPROVAL_AUDIT_STORAGE_KEY = 'agrivisit_admin_approval_logs';

const APPROVAL_ACTION_META = {
  approved: { action: 'Approved farm', tone: 'valid', slug: 'farm_approved' },
  documents_missing: { action: 'Requested documents', tone: 'warning', slug: 'farm_documents_requested' },
  visit_due: { action: 'Marked visit due', tone: 'warning', slug: 'farm_visit_due' },
  suspended: { action: 'Suspended / rejected', tone: 'danger', slug: 'farm_suspended' },
  pending: { action: 'Returned to pending', tone: 'pending', slug: 'farm_pending' },
  owner_approved: { action: 'Approved owner account', tone: 'valid', slug: 'owner_approved' },
  owner_suspended: { action: 'Suspended owner account', tone: 'danger', slug: 'owner_suspended' },
};

function readLocalApprovalAuditLogs() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(APPROVAL_AUDIT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalApprovalAuditLogs(entries = []) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      APPROVAL_AUDIT_STORAGE_KEY,
      JSON.stringify(entries.slice(0, 120))
    );
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function inferApprovalTone(action = '', status = '') {
  const normalizedStatus = String(status || '').toLowerCase();
  const normalizedAction = String(action || '').toLowerCase();
  if (normalizedStatus === 'approved' || normalizedStatus === 'active' || normalizedAction.includes('approved')) {
    return 'valid';
  }
  if (normalizedStatus === 'suspended' || normalizedStatus === 'rejected' || normalizedAction.includes('suspend') || normalizedAction.includes('reject')) {
    return 'danger';
  }
  if (normalizedStatus === 'documents_missing' || normalizedStatus === 'visit_due' || normalizedAction.includes('document') || normalizedAction.includes('visit')) {
    return 'warning';
  }
  return 'pending';
}

function normalizeApprovalAuditEntry(row, accountMap = new Map(), farmMap = new Map()) {
  const details = row?.details && typeof row.details === 'object' ? row.details : {};
  const farmId = row.farm_id ?? row.farmId ?? details.farm_id ?? (row.target_type === 'farm' ? row.target_id : null) ?? null;
  const accountId =
    row.account_id ??
    row.accountId ??
    details.account_id ??
    (row.target_type === 'owner_account' ? row.target_id : null) ??
    null;
  const adminId = row.admin_id ?? row.adminId ?? details.admin_id ?? null;

  const farm = farmId ? farmMap.get(farmId) || null : null;
  const ownerAccount = accountId ? accountMap.get(accountId) || null : null;
  const actorAccount = adminId ? accountMap.get(adminId) || null : null;

  const rawAction =
    details.action_label ||
    row.action_label ||
    row.action ||
    'Updated verification status';

  const status = row.status ?? details.status ?? '';
  const tone = row.tone ?? details.tone ?? inferApprovalTone(rawAction, status);
  const createdAt = row.created_at ?? row.createdAt ?? new Date().toISOString();

  return {
    id:
      row.id ||
      `${rawAction}-${farmId || accountId || 'target'}-${createdAt}`,
    farmId,
    farmName: row.farm_name ?? row.farmName ?? details.farm_name ?? farm?.name ?? '',
    accountId,
    ownerName:
      row.owner_name ??
      row.ownerName ??
      details.owner_name ??
      farm?.ownerName ??
      ownerAccount?.fullName ??
      '',
    action: rawAction,
    status,
    tone,
    reviewerNote: row.reviewer_note ?? row.reviewerNote ?? details.reviewer_note ?? '',
    adminId,
    actorName:
      row.actor_name ??
      row.actorName ??
      details.actor_name ??
      actorAccount?.fullName ??
      'Administrator',
    actorEmail:
      row.actor_email ??
      row.actorEmail ??
      details.actor_email ??
      actorAccount?.email ??
      '',
    createdAt,
  };
}

export async function recordApprovalAuditLog({
  farmId = null,
  farmName = '',
  accountId = null,
  ownerName = '',
  action,
  status = '',
  tone = '',
  reviewerNote = '',
  adminId = null,
  actorName = '',
  actorEmail = '',
}) {
  const createdAt = new Date().toISOString();
  const resolvedTone = tone || inferApprovalTone(action, status);
  const trimmedNote = reviewerNote ? String(reviewerNote).trim() : '';

  const localEntry = {
    id: `approval-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    farm_id: farmId || null,
    farm_name: farmName || '',
    account_id: accountId || null,
    owner_name: ownerName || '',
    action: action || 'Updated verification status',
    status: status || '',
    tone: resolvedTone,
    reviewer_note: trimmedNote,
    admin_id: adminId || null,
    actor_name: actorName || 'Administrator',
    actor_email: actorEmail || '',
    created_at: createdAt,
  };

  const existingLocal = readLocalApprovalAuditLogs();
  writeLocalApprovalAuditLogs([localEntry, ...existingLocal]);

  const targetLabel = farmName || ownerName || 'registration';
  const summary = `${localEntry.action} — ${targetLabel}`;
  const dbDetails = {
    farm_id: localEntry.farm_id,
    farm_name: localEntry.farm_name,
    account_id: localEntry.account_id,
    owner_name: localEntry.owner_name,
    action_label: localEntry.action,
    status: localEntry.status,
    tone: localEntry.tone,
    reviewer_note: localEntry.reviewer_note,
    actor_name: localEntry.actor_name,
    actor_email: localEntry.actor_email,
  };

  for (const tableName of ['admin_activity_logs', 'activity_logs']) {
    try {
      const { data, error } = await supabase
        .from(tableName)
        .insert({
          admin_id: adminId || null,
          action: localEntry.action,
          target_type: farmId ? 'farm' : 'owner_account',
          target_id: farmId ? String(farmId) : accountId ? String(accountId) : null,
          summary,
          details: dbDetails,
          created_at: createdAt,
        })
        .select('*')
        .single();

      if (!error && data) {
        return { data: normalizeApprovalAuditEntry(data), error: null };
      }
      if (error && !isMissingRelationOrColumnError(error)) {
        return { data: normalizeApprovalAuditEntry(localEntry), error: null };
      }
    } catch {
      // Try next fallback table or keep local storage audit trail
    }
  }

  return { data: normalizeApprovalAuditEntry(localEntry), error: null };
}

export async function fetchApprovalAuditLogs({
  accountMap = new Map(),
  farmMap = new Map(),
} = {}) {
  let dbRows = [];

  for (const tableName of ['admin_activity_logs', 'activity_logs']) {
    try {
      const { data, error } = await supabase
        .from(tableName)
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && Array.isArray(data)) {
        dbRows = data.filter((row) => {
          const type = String(row.target_type || '').toLowerCase();
          const hasFarm = Boolean(row.farm_id || row.details?.farm_id);
          const actionText = String(row.action || row.details?.action_label || '').toLowerCase();
          return (
            type === 'farm' ||
            type === 'owner_account' ||
            hasFarm ||
            actionText.includes('farm') ||
            actionText.includes('document') ||
            actionText.includes('visit') ||
            actionText.includes('owner')
          );
        });
        break;
      }
      if (error && !isMissingRelationOrColumnError(error)) {
        break;
      }
    } catch {
      // Fallback to localStorage entries cleanly
    }
  }

  const localRows = readLocalApprovalAuditLogs();
  const deduped = new Map();

  [...dbRows, ...localRows].forEach((row) => {
    const normalized = normalizeApprovalAuditEntry(row, accountMap, farmMap);
    const tsBucket = String(normalized.createdAt || '').slice(0, 19);
    const dedupeKey = `${normalized.farmId || normalized.accountId || ''}:${normalized.action}:${tsBucket}`;
    if (!deduped.has(dedupeKey)) {
      deduped.set(dedupeKey, normalized);
    }
  });

  return Array.from(deduped.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 100);
}

function normalizeAccount(row) {
  const fullName = `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.email || 'Account';
  return {
    id: row.id,
    firstName: row.first_name || '',
    lastName: row.last_name || '',
    fullName,
    email: row.email || '',
    phone: row.phone || '',
    role: row.role,
    status: row.status,
    createdAt: row.created_at,
  };
}

function normalizeCategory(row, experienceCount = 0) {
  return {
    id: row.id,
    name: row.name,
    slug: slugifyCategory(row.name),
    isArchived: Boolean(row.is_archived),
    experienceCount,
  };
}

function normalizeSlot(row, experienceMap) {
  const experience = experienceMap.get(row.experience_id) || null;
  const capacity = Number(row.capacity ?? 0);
  const bookedCount = Number(row.booked_count ?? 0);
  return {
    id: row.id,
    experienceId: row.experience_id,
    experienceName: experience?.name || '',
    farmId: experience?.farmId || null,
    slotDate: row.slot_date,
    dateLabel: formatSlotDate(row.slot_date),
    startsAt: String(row.starts_at || '').slice(0, 5),
    endsAt: String(row.ends_at || '').slice(0, 5),
    timeLabel: formatTime(row.starts_at),
    timeRangeLabel:
      row.starts_at && row.ends_at
        ? `${formatTime(row.starts_at)} – ${formatTime(row.ends_at)}`
        : formatTime(row.starts_at),
    capacity,
    bookedCount,
    slotsLeft: Math.max(0, capacity - bookedCount),
    isOpen: Boolean(row.is_open),
  };
}

function normalizePayment(row) {
  return {
    id: row.id,
    bookingId: row.booking_id,
    provider: row.provider,
    providerLabel: getPaymentMethodLabel(row.provider),
    providerRef: row.provider_ref || null,
    amount: Number(row.amount ?? 0),
    amountLabel: formatPeso(row.amount),
    status: row.status,
    paidAt: row.paid_at,
  };
}

function normalizeTicket(row) {
  return {
    id: row.id,
    bookingId: row.booking_id,
    code: row.code,
    issuedAt: row.issued_at,
    usedAt: row.used_at,
  };
}

const FARM_QUEUE_PRIORITY = {
  pending: 0,
  documents_missing: 1,
  visit_due: 2,
  approved: 3,
  suspended: 4,
};

export function sortFarmsForQueue(list = []) {
  return [...list].sort((a, b) => {
    const aPriority = FARM_QUEUE_PRIORITY[a.status] ?? 9;
    const bPriority = FARM_QUEUE_PRIORITY[b.status] ?? 9;
    if (aPriority !== bPriority) return aPriority - bPriority;
    const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return bTime - aTime;
  });
}

export async function fetchAdminApprovalQueue() {
  const [accountsRes, farmsRes, experiencesRes] = await Promise.all([
    supabase
      .from('accounts')
      .select('id, first_name, last_name, email, phone, role, status, created_at')
      .order('created_at', { ascending: false }),
    supabase
      .from('farms')
      .select(
        'id, owner_id, name, intro, city, province, address, pin, main_photo_url, status, rejection_note, approved_at, approved_by, created_at'
      )
      .order('created_at', { ascending: false }),
    supabase.from('experiences').select('id, farm_id'),
  ]);

  const firstError = farmsRes.error || accountsRes.error;
  if (firstError) {
    return { data: null, error: firstError };
  }

  const accounts = (accountsRes.data || []).map(normalizeAccount);
  const accountMap = new Map(accounts.map((account) => [account.id, account]));
  const expCountByFarm = new Map();
  (experiencesRes.data || []).forEach((exp) => {
    expCountByFarm.set(exp.farm_id, (expCountByFarm.get(exp.farm_id) || 0) + 1);
  });

  const farms = sortFarmsForQueue(
    (farmsRes.data || []).map((row) => {
      const owner = accountMap.get(row.owner_id) || null;
      const approver = row.approved_by ? accountMap.get(row.approved_by) || null : null;
      return {
        id: row.id,
        ownerId: row.owner_id,
        owner,
        ownerName: owner?.fullName || 'Unknown owner',
        ownerEmail: owner?.email || '',
        ownerPhone: owner?.phone || '',
        ownerStatus: owner?.status || null,
        name: row.name,
        intro: row.intro || '',
        city: row.city || '',
        province: row.province || '',
        address: row.address || '',
        pin: row.pin || '',
        mainPhotoUrl: resolveFarmPhoto({
          name: row.name,
          id: row.id,
          mainPhotoUrl: row.main_photo_url,
        }),
        status: row.status,
        rejectionNote: row.rejection_note || '',
        approvedAt: row.approved_at,
        approvedBy: row.approved_by,
        approverName: approver?.fullName || '',
        createdAt: row.created_at,
        experienceCount: expCountByFarm.get(row.id) || 0,
      };
    })
  );

  const farmMap = new Map(farms.map((farm) => [farm.id, farm]));
  const approvalLogs = await fetchApprovalAuditLogs({ accountMap, farmMap });

  return { data: { farms, accounts, approvalLogs }, error: null };
}

export async function fetchAdminNotificationSummary() {
  const [farmsRes, ownersRes, bookingsRes] = await Promise.all([
    supabase
      .from('farms')
      .select('id, name, status, created_at')
      .in('status', ['pending', 'documents_missing', 'visit_due'])
      .order('created_at', { ascending: false }),
    supabase
      .from('accounts')
      .select('id, first_name, last_name, email, status, created_at')
      .eq('role', 'owner')
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
    supabase
      .from('bookings')
      .select('id, ref, guest_first_name, guest_last_name, status, created_at')
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  const pendingFarms = farmsRes.data || [];
  const pendingOwners = ownersRes.data || [];
  const allRecentBookings = bookingsRes.data || [];
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recentBookings = allRecentBookings.filter((booking) => {
    const createdMs = booking.created_at ? new Date(booking.created_at).getTime() : 0;
    return booking.status === 'pending' || createdMs >= sevenDaysAgo;
  });

  return {
    data: {
      pendingFarms,
      pendingOwners,
      recentBookings,
    },
    error: farmsRes.error || ownersRes.error || bookingsRes.error || null,
  };
}

export async function fetchAdminWorkspace() {
  const [
    accountsRes,
    farmsRes,
    categoriesRes,
    experiencesRes,
    slotsRes,
    bookingsRes,
    paymentsRes,
    ticketsRes,
    reviewsRes,
    activityRes,
  ] = await Promise.all([
    supabase
      .from('accounts')
      .select('id, first_name, last_name, email, phone, role, status, created_at')
      .order('created_at', { ascending: false }),
    supabase
      .from('farms')
      .select(
        'id, owner_id, name, intro, city, province, address, pin, main_photo_url, status, rejection_note, approved_at, approved_by, created_at'
      )
      .order('created_at', { ascending: false }),
    supabase
      .from('categories')
      .select('id, name, is_archived')
      .order('name', { ascending: true }),
    supabase
      .from('experiences')
      .select(
        'id, farm_id, category_id, name, description, duration_minutes, price_per_guest, max_guests, photo_url, status'
      )
      .order('name', { ascending: true }),
    supabase
      .from('experience_slots')
      .select('id, experience_id, slot_date, starts_at, ends_at, capacity, booked_count, is_open')
      .order('slot_date', { ascending: true }),
    supabase
      .from('bookings')
      .select(
        'id, ref, tourist_id, farm_id, experience_id, slot_id, guest_first_name, guest_last_name, guest_email, guest_phone, guests, price_per_guest, booking_fee, total, payment_method, status, cancellation_reason, cancel_free_until, checked_in_at, created_at'
      )
      .order('created_at', { ascending: false }),
    supabase
      .from('payments')
      .select('id, booking_id, provider, provider_ref, amount, status, paid_at'),
    supabase
      .from('tickets')
      .select('id, booking_id, code, issued_at, used_at')
      .order('issued_at', { ascending: false }),
    supabase
      .from('reviews')
      .select('*')
      .order('created_at', { ascending: false }),
    supabase
      .from('admin_activity_logs')
      .select('id, admin_id, action, target_type, target_id, summary, details, created_at')
      .order('created_at', { ascending: false })
      .limit(25),
  ]);

  const reviewsError =
    reviewsRes.error && !isMissingRelationOrColumnError(reviewsRes.error) ? reviewsRes.error : null;

  const firstError =
    accountsRes.error ||
    farmsRes.error ||
    categoriesRes.error ||
    experiencesRes.error ||
    slotsRes.error ||
    bookingsRes.error ||
    paymentsRes.error ||
    ticketsRes.error ||
    reviewsError;

  if (firstError) {
    return { data: null, error: firstError };
  }

  const accounts = (accountsRes.data || []).map(normalizeAccount);
  const accountMap = new Map(accounts.map((account) => [account.id, account]));

  const rawCategories = categoriesRes.data || [];
  const rawExperiences = experiencesRes.data || [];
  const categoryNameMap = new Map(rawCategories.map((cat) => [cat.id, cat.name]));

  const expCountByCategory = new Map();
  const expCountByFarm = new Map();
  rawExperiences.forEach((exp) => {
    expCountByCategory.set(exp.category_id, (expCountByCategory.get(exp.category_id) || 0) + 1);
    expCountByFarm.set(exp.farm_id, (expCountByFarm.get(exp.farm_id) || 0) + 1);
  });

  const categories = rawCategories.map((row) =>
    normalizeCategory(row, expCountByCategory.get(row.id) || 0)
  );

  const farms = sortFarmsForQueue(
    (farmsRes.data || []).map((row) => {
      const owner = accountMap.get(row.owner_id) || null;
      const approver = row.approved_by ? accountMap.get(row.approved_by) || null : null;
      return {
        id: row.id,
        ownerId: row.owner_id,
        owner,
        ownerName: owner?.fullName || 'Unknown owner',
        ownerEmail: owner?.email || '',
        ownerPhone: owner?.phone || '',
        ownerStatus: owner?.status || null,
        name: row.name,
        intro: row.intro || '',
        city: row.city || '',
        province: row.province || '',
        address: row.address || '',
        pin: row.pin || '',
        mainPhotoUrl: resolveFarmPhoto({
          name: row.name,
          id: row.id,
          mainPhotoUrl: row.main_photo_url,
        }),
        status: row.status,
        rejectionNote: row.rejection_note || '',
        approvedAt: row.approved_at,
        approvedBy: row.approved_by,
        approverName: approver?.fullName || '',
        createdAt: row.created_at,
        experienceCount: expCountByFarm.get(row.id) || 0,
      };
    })
  );
  const farmMap = new Map(farms.map((farm) => [farm.id, farm]));

  const experiences = rawExperiences.map((row) => {
    const farm = farmMap.get(row.farm_id) || null;
    const categoryName = categoryNameMap.get(row.category_id) || 'Uncategorized';
    return {
      id: row.id,
      farmId: row.farm_id,
      farmName: farm?.name || 'Unknown farm',
      farmCity: farm?.city || '',
      categoryId: row.category_id,
      categoryName,
      categorySlug: slugifyCategory(categoryName),
      name: row.name,
      description: row.description || '',
      durationMinutes: Number(row.duration_minutes ?? 0),
      durationLabel: formatDuration(row.duration_minutes),
      pricePerGuest: Number(row.price_per_guest ?? 0),
      priceLabel: formatPeso(row.price_per_guest),
      maxGuests: Number(row.max_guests ?? 0),
      photoUrl: resolveExperiencePhoto({
        name: row.name,
        id: row.id,
        categoryName,
        photoUrl: row.photo_url,
      }),
      status: row.status,
    };
  });
  const experienceMap = new Map(experiences.map((exp) => [exp.id, exp]));

  const slots = (slotsRes.data || []).map((row) => normalizeSlot(row, experienceMap));
  const slotMap = new Map(slots.map((slot) => [slot.id, slot]));

  const payments = (paymentsRes.data || []).map(normalizePayment);
  const paymentByBookingId = new Map();
  payments.forEach((payment) => {
    if (!paymentByBookingId.has(payment.bookingId)) {
      paymentByBookingId.set(payment.bookingId, payment);
    }
  });

  const tickets = (ticketsRes.data || []).map(normalizeTicket);
  const ticketByBookingId = new Map(tickets.map((ticket) => [ticket.bookingId, ticket]));

  const bookings = (bookingsRes.data || []).map((row) => {
    const farm = farmMap.get(row.farm_id) || null;
    const experience = experienceMap.get(row.experience_id) || null;
    const slot = slotMap.get(row.slot_id) || null;
    const tourist = row.tourist_id ? accountMap.get(row.tourist_id) || null : null;
    const payment = paymentByBookingId.get(row.id) || null;
    const ticket = ticketByBookingId.get(row.id) || null;
    const guestName = `${row.guest_first_name || ''} ${row.guest_last_name || ''}`.trim() || 'Guest';

    return {
      id: row.id,
      ref: row.ref,
      touristId: row.tourist_id,
      tourist,
      farmId: row.farm_id,
      farmName: farm?.name || 'Unknown farm',
      farmCity: farm?.city || '',
      experienceId: row.experience_id,
      experienceName: experience?.name || 'Farm experience',
      slotId: row.slot_id,
      slotDate: slot?.slotDate || null,
      slotDateLabel: slot?.dateLabel || 'Unscheduled',
      slotTimeLabel: slot?.timeLabel || '',
      slotTimeRange: slot?.timeRangeLabel || '',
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
      payment,
      ticket,
    };
  });

  const bookingById = new Map(bookings.map((booking) => [booking.id, booking]));

  const reviews = (reviewsRes.data || []).map((row) => {
    const farm = farmMap.get(row.farm_id) || null;
    const reviewer = row.tourist_id ? accountMap.get(row.tourist_id) || null : null;
    const booking = row.booking_id ? bookingById.get(row.booking_id) || null : null;
    const moderator = row.moderated_by ? accountMap.get(row.moderated_by) || null : null;
    const isVisible = row.status !== 'hidden' && row.is_visible !== false;
    const status = isVisible ? 'published' : 'hidden';

    return {
      id: row.id,
      bookingId: row.booking_id,
      bookingRef: booking?.ref || '',
      experienceName: booking?.experienceName || '',
      farmId: row.farm_id,
      farmName: farm?.name || 'Unknown farm',
      farmCity: farm?.city || '',
      touristId: row.tourist_id,
      reviewerName: reviewer?.fullName || booking?.guestName || 'Verified visitor',
      reviewerEmail: reviewer?.email || booking?.guestEmail || '',
      rating: Number(row.rating ?? 0),
      comment: row.comment || '',
      isVisible,
      status,
      moderatedAt: row.moderated_at || null,
      moderatedBy: row.moderated_by || null,
      moderatorName: moderator?.fullName || '',
      createdAt: row.created_at,
    };
  });

  const dbActivityLogs =
    !activityRes.error && Array.isArray(activityRes.data) ? activityRes.data : [];
  const mergedLogsMap = new Map();
  [...dbActivityLogs, ...readLocalActivityLogs()].forEach((row) => {
    const normalized = normalizeActivityLog(row, accountMap);
    const dedupeKey = `${normalized.action}:${normalized.targetId || ''}:${String(
      normalized.createdAt || ''
    ).slice(0, 16)}`;
    if (!mergedLogsMap.has(dedupeKey)) {
      mergedLogsMap.set(dedupeKey, normalized);
    }
  });
  const activityLogs = Array.from(mergedLogsMap.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 25);

  return {
    data: {
      accounts,
      farms,
      categories,
      experiences,
      slots,
      bookings,
      payments,
      tickets,
      reviews,
      activityLogs,
    },
    error: null,
  };
}

export async function updateAccountStatus(accountId, status, actor = {}) {
  if (!accountId || !ACCOUNT_STATUSES.includes(status)) {
    return {
      data: null,
      error: new Error('Invalid account ID or status.'),
    };
  }

  const { data, error } = await supabase
    .from('accounts')
    .update({ status })
    .eq('id', accountId)
    .select('id, first_name, last_name, email, phone, role, status, created_at')
    .single();

  if (error) {
    return { data: null, error };
  }

  const normalized = normalizeAccount(data);

  if (actor?.recordApprovalAudit) {
    const meta =
      status === 'suspended'
        ? APPROVAL_ACTION_META.owner_suspended
        : APPROVAL_ACTION_META.owner_approved;
    await recordApprovalAuditLog({
      farmId: actor.farmId || null,
      farmName: actor.farmName || '',
      accountId: normalized.id,
      ownerName: actor.ownerName || normalized.fullName,
      action: actor.actionLabel || meta.action,
      status,
      tone: meta.tone,
      reviewerNote: actor.reviewerNote || '',
      adminId: actor.adminId || null,
      actorName: actor.actorName || '',
      actorEmail: actor.actorEmail || '',
    });
  }

  return { data: normalized, error: null };
}

export async function approveFarm(farmId, adminId, note = null, actor = {}) {
  if (!farmId || !adminId) {
    return {
      data: null,
      error: new Error('Farm ID and administrator ID are required to approve a farm.'),
    };
  }

  const trimmedNote = note ? String(note).trim() : null;

  const { data, error } = await supabase
    .from('farms')
    .update({
      status: 'approved',
      approved_at: new Date().toISOString(),
      approved_by: adminId,
      rejection_note: trimmedNote,
    })
    .eq('id', farmId)
    .select(
      'id, owner_id, name, intro, city, province, address, pin, main_photo_url, status, rejection_note, approved_at, approved_by, created_at'
    )
    .single();

  if (error) {
    return { data: null, error };
  }

  await recordApprovalAuditLog({
    farmId: data.id,
    farmName: actor?.farmName || data.name,
    accountId: data.owner_id,
    ownerName: actor?.ownerName || '',
    action: APPROVAL_ACTION_META.approved.action,
    status: 'approved',
    tone: APPROVAL_ACTION_META.approved.tone,
    reviewerNote: trimmedNote || '',
    adminId,
    actorName: actor?.actorName || '',
    actorEmail: actor?.actorEmail || '',
  });

  return { data, error: null };
}

export async function approveOwnerAccount(owner, actor = {}) {
  if (!owner?.id) {
    return { data: null, error: new Error('Invalid farm owner account.') };
  }

  const { data: updatedAccount, error: accountError } = await updateAccountStatus(
    owner.id,
    'active'
  );
  if (accountError) {
    return { data: null, error: accountError };
  }

  let { data: ownerFarms, error: farmsError } = await supabase
    .from('farms')
    .select('id, name, status')
    .eq('owner_id', owner.id);

  if (farmsError) {
    return {
      data: { account: updatedAccount, farms: [], createdFarmId: null },
      error: farmsError,
    };
  }

  let createdFarmId = null;

  if (!ownerFarms || ownerFarms.length === 0) {
    const { data: rpcFarmId, error: rpcError } = await supabase.rpc('sync_owner_farm_from_auth', {
      target_owner_id: owner.id,
    });

    if (!rpcError && rpcFarmId) {
      createdFarmId = rpcFarmId;
      const recheck = await supabase
        .from('farms')
        .select('id, name, status')
        .eq('owner_id', owner.id);
      ownerFarms = recheck.data || [];
    }

    if (!ownerFarms || ownerFarms.length === 0) {
      const ownerLabel = String(owner.fullName || '').trim() || owner.email || 'Partner';
      const { data: insertedFarm, error: insertFarmError } = await supabase
        .from('farms')
        .insert({
          owner_id: owner.id,
          name: `${ownerLabel} Farm`,
          intro: `Registered by ${ownerLabel}. Farm details can be completed from the owner profile.`,
          city: 'Pending city',
          province: 'Batangas',
          address: 'Pending verification address',
          pin: null,
          main_photo_url: resolveFarmPhoto({ name: `${ownerLabel} Farm`, id: owner.id }),
          status: 'pending',
          approved_at: null,
          approved_by: null,
          rejection_note: null,
        })
        .select('id, name, status')
        .single();

      if (insertFarmError) {
        return {
          data: { account: updatedAccount, farms: [], createdFarmId: null },
          error: insertFarmError,
        };
      }

      createdFarmId = insertedFarm.id;
      ownerFarms = [insertedFarm];

      await supabase.from('opening_days').insert([
        { farm_id: insertedFarm.id, weekday: 0, opens_at: '08:00', closes_at: '17:00', is_closed: false },
        { farm_id: insertedFarm.id, weekday: 6, opens_at: '08:00', closes_at: '17:00', is_closed: false },
      ]);
    }
  }

  const targetFarm = ownerFarms?.[0] || null;
  const resolvedFarmId = createdFarmId || targetFarm?.id || null;

  await recordApprovalAuditLog({
    farmId: resolvedFarmId,
    farmName: targetFarm?.name || actor?.farmName || '',
    accountId: owner.id,
    ownerName: owner.fullName || updatedAccount.fullName,
    action: APPROVAL_ACTION_META.owner_approved.action,
    status: 'active',
    tone: APPROVAL_ACTION_META.owner_approved.tone,
    reviewerNote: actor?.reviewerNote || '',
    adminId: actor?.adminId || null,
    actorName: actor?.actorName || '',
    actorEmail: actor?.actorEmail || '',
  });

  return {
    data: {
      account: updatedAccount,
      farms: ownerFarms,
      createdFarmId: resolvedFarmId,
    },
    error: null,
  };
}

export async function approveOwnerAccountAndFarm(owner, actor = {}) {
  return approveOwnerAccount(owner, actor);
}

export async function updateFarmStatus(farmId, status, rejectionNote = null, actor = {}) {
  if (!farmId || !FARM_STATUSES.includes(status)) {
    return {
      data: null,
      error: new Error('Invalid farm ID or status.'),
    };
  }

  const trimmedNote = rejectionNote != null ? String(rejectionNote).trim() || null : null;

  const payload = {
    status,
    rejection_note: trimmedNote,
  };

  if (status !== 'approved') {
    payload.approved_at = null;
    payload.approved_by = null;
  }

  const { data, error } = await supabase
    .from('farms')
    .update(payload)
    .eq('id', farmId)
    .select(
      'id, owner_id, name, intro, city, province, address, pin, main_photo_url, status, rejection_note, approved_at, approved_by, created_at'
    )
    .single();

  if (error) {
    return { data: null, error };
  }

  const meta = APPROVAL_ACTION_META[status] || {
    action: `Updated farm (${status})`,
    tone: inferApprovalTone('', status),
  };

  await recordApprovalAuditLog({
    farmId: data.id,
    farmName: actor?.farmName || data.name,
    accountId: data.owner_id,
    ownerName: actor?.ownerName || '',
    action: actor?.actionLabel || meta.action,
    status,
    tone: meta.tone,
    reviewerNote: trimmedNote || '',
    adminId: actor?.adminId || null,
    actorName: actor?.actorName || '',
    actorEmail: actor?.actorEmail || '',
  });

  return { data, error: null };
}

export async function createCategory(name) {
  const trimmed = String(name || '').trim();
  if (!trimmed) {
    return { data: null, error: new Error('Category name is required.') };
  }

  const { data, error } = await supabase
    .from('categories')
    .insert({
      name: trimmed,
      is_archived: false,
    })
    .select('id, name, is_archived')
    .single();

  if (error) {
    if (error.code === '23505') {
      return { data: null, error: new Error('A category with this name already exists.') };
    }
    return { data: null, error };
  }

  return { data: normalizeCategory(data, 0), error: null };
}

export async function updateCategory(categoryId, updates = {}) {
  if (!categoryId) {
    return { data: null, error: new Error('Category ID is required.') };
  }

  const payload = {};
  if (updates.name !== undefined) {
    const trimmed = String(updates.name).trim();
    if (!trimmed) {
      return { data: null, error: new Error('Category name cannot be empty.') };
    }
    payload.name = trimmed;
  }
  if (updates.is_archived !== undefined || updates.isArchived !== undefined) {
    payload.is_archived = Boolean(updates.is_archived ?? updates.isArchived);
  }

  if (Object.keys(payload).length === 0) {
    return { data: null, error: new Error('No category updates provided.') };
  }

  const { data, error } = await supabase
    .from('categories')
    .update(payload)
    .eq('id', categoryId)
    .select('id, name, is_archived')
    .single();

  if (error) {
    if (error.code === '23505') {
      return { data: null, error: new Error('A category with this name already exists.') };
    }
    return { data: null, error };
  }

  return { data: normalizeCategory(data), error: null };
}

export async function updateExperienceStatus(experienceId, status) {
  if (!experienceId || !EXPERIENCE_STATUSES.includes(status)) {
    return {
      data: null,
      error: new Error('Invalid experience ID or status.'),
    };
  }

  const { data, error } = await supabase
    .from('experiences')
    .update({ status })
    .eq('id', experienceId)
    .select(
      'id, farm_id, category_id, name, description, duration_minutes, price_per_guest, max_guests, photo_url, status'
    )
    .single();

  if (error) {
    return { data: null, error };
  }

  return { data, error: null };
}

export async function fetchAdminFarmDocuments(farm) {
  if (!farm?.id && !farm?.ownerId) {
    return { data: [], error: null };
  }

  const storedDocuments =
    Array.isArray(farm?.verificationDocuments) && farm.verificationDocuments.length > 0
      ? farm.verificationDocuments
      : await fetchFarmVerificationMetadata(farm?.id);

  return listSubmittedFarmDocuments({
    ownerId: farm?.ownerId,
    farmId: farm?.id,
    storedDocuments,
  });
}

export async function getAdminFarmDocumentUrl(doc, options = {}) {
  return createDocumentSignedUrl(doc?.path, 3600, options);
}

export async function updateReviewStatus(
  reviewId,
  nextStatus,
  { adminId = null, farmName = '', reviewerName = '' } = {}
) {
  if (!reviewId || !REVIEW_STATUSES.includes(nextStatus)) {
    return {
      data: null,
      error: new Error('Invalid review ID or moderation status.'),
    };
  }

  const nextVisible = nextStatus === 'published';
  const nowIso = new Date().toISOString();
  const payloads = [
    {
      is_visible: nextVisible,
      status: nextStatus,
      moderated_at: nowIso,
      moderated_by: adminId || null,
    },
    {
      is_visible: nextVisible,
      status: nextStatus,
    },
    {
      is_visible: nextVisible,
    },
    {
      status: nextStatus,
    },
  ];

  let updatedRow = null;
  let lastError = null;

  for (const payload of payloads) {
    const { data, error } = await supabase
      .from('reviews')
      .update(payload)
      .eq('id', reviewId)
      .select('*')
      .single();

    if (!error) {
      updatedRow = data;
      lastError = null;
      break;
    }

    lastError = error;
    if (!isMissingRelationOrColumnError(error)) {
      break;
    }
  }

  if (lastError) {
    if (isMissingRelationOrColumnError(lastError)) {
      return {
        data: null,
        error: new Error(
          'Review visibility columns are missing in Supabase. Run supabase/008_review_moderation.sql in Supabase SQL Editor first.'
        ),
      };
    }
    return { data: null, error: lastError };
  }

  const targetFarm = farmName || 'farm';
  const targetReviewer = reviewerName || 'guest';
  await recordAdminActivityLog({
    adminId,
    action: nextVisible ? 'review_restored' : 'review_hidden',
    targetType: 'review',
    targetId: reviewId,
    summary: nextVisible
      ? `Restored review by ${targetReviewer} on ${targetFarm}`
      : `Hid review by ${targetReviewer} on ${targetFarm}`,
    details: {
      status: nextStatus,
      is_visible: nextVisible,
      farm_name: farmName || null,
      reviewer_name: reviewerName || null,
    },
  });

  return { data: updatedRow, error: null };
}

export async function toggleReviewVisibility(review, options = {}) {
  if (!review?.id) {
    return { data: null, error: new Error('Review ID is required.') };
  }
  const nextStatus = review.isVisible ? 'hidden' : 'published';
  return updateReviewStatus(review.id, nextStatus, {
    ...options,
    farmName: options.farmName ?? review.farmName ?? '',
    reviewerName: options.reviewerName ?? review.reviewerName ?? '',
  });
}
