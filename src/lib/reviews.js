import { supabase } from './supabase.js';

export function formatReviewDate(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-PH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function isReviewVisible(row) {
  if (!row) return false;
  if (row.status === 'hidden' || row.is_visible === false) return false;
  return true;
}

function normalizeReviewRow(row, reviewerNameMap = null) {
  const mappedName = reviewerNameMap?.get(row.id) || '';
  return {
    id: row.id,
    bookingId: row.booking_id,
    farmId: row.farm_id,
    touristId: row.tourist_id,
    reviewerName: mappedName || 'Verified visitor',
    rating: Number(row.rating ?? 0),
    comment: row.comment || '',
    isVisible: isReviewVisible(row),
    status: isReviewVisible(row) ? 'published' : 'hidden',
    createdAt: row.created_at,
    dateLabel: formatReviewDate(row.created_at),
  };
}

export function computeRatingSummary(rows = []) {
  const distribution = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  let count = 0;

  rows.forEach((row) => {
    const rating = Number(row.rating ?? 0);
    if (rating >= 1 && rating <= 5) {
      const rounded = Math.round(rating);
      distribution[rounded] = (distribution[rounded] || 0) + 1;
      sum += rating;
      count += 1;
    }
  });

  const averageRating = count > 0 ? Math.round((sum / count) * 10) / 10 : null;
  return {
    averageRating,
    reviewCount: count,
    distribution,
  };
}

export async function fetchFarmReviews(farmId) {
  if (!farmId) {
    return {
      data: {
        reviews: [],
        averageRating: null,
        reviewCount: 0,
        distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
      },
      error: null,
    };
  }

  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('farm_id', farmId)
    .order('created_at', { ascending: false });

  if (error) {
    return { data: null, error };
  }

  const rows = (data || []).filter(isReviewVisible);
  const reviewerNameMap = new Map();

  if (rows.length > 0) {
    try {
      const { data: nameRows } = await supabase.rpc('get_farm_reviewer_names', {
        target_farm_id: farmId,
      });
      (nameRows || []).forEach((item) => {
        if (item.review_id && item.reviewer_name) {
          reviewerNameMap.set(item.review_id, item.reviewer_name);
        }
      });
    } catch {
      // Fallback to 'Verified visitor' if RPC is unavailable
    }
  }

  const reviews = rows.map((row) => normalizeReviewRow(row, reviewerNameMap));
  const summary = computeRatingSummary(rows);

  return {
    data: {
      reviews,
      ...summary,
    },
    error: null,
  };
}

export async function fetchFarmRatingSummaries(farmIds = null) {
  let query = supabase.from('reviews').select('*');

  if (Array.isArray(farmIds) && farmIds.length > 0) {
    query = query.in('farm_id', farmIds);
  }

  const { data, error } = await query;

  if (error) {
    return { data: {}, error };
  }

  const grouped = new Map();
  (data || []).filter(isReviewVisible).forEach((row) => {
    if (!row.farm_id) return;
    if (!grouped.has(row.farm_id)) grouped.set(row.farm_id, []);
    grouped.get(row.farm_id).push(row);
  });

  const summaries = {};
  grouped.forEach((rows, farmId) => {
    const { averageRating, reviewCount } = computeRatingSummary(rows);
    summaries[farmId] = { averageRating, reviewCount };
  });

  return { data: summaries, error: null };
}

export async function fetchTouristReviews(touristId) {
  if (!touristId) {
    return { data: {}, error: null };
  }

  const { data, error } = await supabase
    .from('reviews')
    .select('id, booking_id, farm_id, tourist_id, rating, comment, created_at')
    .eq('tourist_id', touristId)
    .order('created_at', { ascending: false });

  if (error) {
    return { data: {}, error };
  }

  const byBookingId = {};
  (data || []).forEach((row) => {
    if (row.booking_id) {
      byBookingId[row.booking_id] = normalizeReviewRow(row);
    }
  });

  return { data: byBookingId, error: null };
}

export async function submitTouristReview({ bookingId, farmId, touristId, rating, comment = '' }) {
  if (!bookingId || !farmId || !touristId) {
    return {
      data: null,
      error: new Error('Missing booking or account information to submit a review.'),
    };
  }

  const numericRating = Number(rating);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    return {
      data: null,
      error: new Error('Please choose a star rating from 1 to 5.'),
    };
  }

  const trimmedComment = String(comment || '').trim();
  if (trimmedComment.length > 1000) {
    return {
      data: null,
      error: new Error('Please keep your review under 1,000 characters.'),
    };
  }

  const { data, error } = await supabase
    .from('reviews')
    .insert({
      booking_id: bookingId,
      farm_id: farmId,
      tourist_id: touristId,
      rating: numericRating,
      comment: trimmedComment || null,
    })
    .select('id, booking_id, farm_id, tourist_id, rating, comment, created_at')
    .single();

  if (error) {
    if (error.code === '23505') {
      return {
        data: null,
        error: new Error('You have already submitted a review for this visit.'),
      };
    }
    if (error.code === '42501') {
      return {
        data: null,
        error: new Error('Only completed visits belonging to your account can be reviewed.'),
      };
    }
    return { data: null, error };
  }

  return {
    data: normalizeReviewRow(data),
    error: null,
  };
}
