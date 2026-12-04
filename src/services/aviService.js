import { formatPeso } from '../lib/catalog.js';
import { fetchOwnerWorkspace } from '../lib/owner.js';
import { computeRatingSummary, fetchFarmReviews } from '../lib/reviews.js';
import { supabase } from '../lib/supabase.js';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];

function isValidApiKey(key) {
  return Boolean(key && key !== 'your_key_here' && key !== 'your-gemini-api-key');
}

async function resolveOwnerId(farmContext) {
  if (farmContext?.ownerId) return farmContext.ownerId;
  if (farmContext?.owner_id) return farmContext.owner_id;
  try {
    const { data } = await supabase.auth.getUser();
    return data?.user?.id || null;
  } catch {
    return null;
  }
}

async function resolveLiveContext(farmContext) {
  const base = farmContext && typeof farmContext === 'object' ? { ...farmContext } : {};

  let experiences = Array.isArray(base.experiences) ? base.experiences : null;
  let bookings = Array.isArray(base.bookings) ? base.bookings : null;
  let openingDays = Array.isArray(base.openingDays) ? base.openingDays : null;
  let categories = Array.isArray(base.categories) ? base.categories : null;
  let reviews = Array.isArray(base.reviews) ? base.reviews : null;
  let ratingSummary = base.ratingSummary || null;

  const hasProvidedContext = Boolean(
    base.id ||
      base.name ||
      (experiences && experiences.length > 0) ||
      (bookings && bookings.length > 0) ||
      (categories && categories.length > 0),
  );

  if (!hasProvidedContext) {
    const ownerId = await resolveOwnerId(base);
    if (ownerId) {
      try {
        const { data } = await fetchOwnerWorkspace(ownerId);
        if (data) {
          if (data.farm) {
            Object.assign(base, {
              ...data.farm,
              ...base,
              id: base.id || data.farm.id,
              ownerId: base.ownerId || data.farm.ownerId || ownerId,
              name: base.name || data.farm.name,
              city: base.city || data.farm.city,
              province: base.province || data.farm.province,
              intro: base.intro || data.farm.intro,
              status: base.status || data.farm.status,
            });
          }
          if (!experiences) experiences = data.experiences || [];
          if (!bookings) bookings = data.bookings || [];
          if (!openingDays) openingDays = data.openingDays || [];
          if (!categories) categories = data.categories || [];
        }
      } catch {
        // Keep available partial context if workspace lookup fails
      }
    }

    if (!reviews && base.id) {
      try {
        const { data: revData } = await fetchFarmReviews(base.id);
        if (revData) {
          reviews = revData.reviews || [];
          ratingSummary = ratingSummary || {
            averageRating: revData.averageRating,
            reviewCount: revData.reviewCount,
            distribution: revData.distribution,
          };
        }
      } catch {
        // Keep empty reviews on failure
      }
    }
  }

  const finalReviews = reviews || [];
  const finalRatingSummary =
    ratingSummary ||
    (finalReviews.length > 0
      ? computeRatingSummary(finalReviews)
      : { averageRating: null, reviewCount: 0, distribution: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } });

  return {
    farm: {
      id: base.id || null,
      ownerId: base.ownerId || null,
      owner: base.owner || 'Farm owner',
      name: base.name || 'your farm',
      city: base.city || '',
      province: base.province || '',
      intro: base.intro || '',
      status: base.status || 'pending',
    },
    experiences: experiences || [],
    bookings: bookings || [],
    openingDays: openingDays || [],
    categories: categories || [],
    reviews: finalReviews,
    ratingSummary: finalRatingSummary,
  };
}

function summarizeWorkspaceForAi(ctx) {
  const confirmed = ctx.bookings.filter((b) => b.status === 'confirmed');
  const completed = ctx.bookings.filter((b) => b.status === 'completed');
  const pending = ctx.bookings.filter((b) => b.status === 'pending');
  const revenueBookings = ctx.bookings.filter(
    (b) => b.status === 'confirmed' || b.status === 'completed',
  );
  const totalRevenue = revenueBookings.reduce((sum, b) => sum + Number(b.total || 0), 0);
  const pendingValue = pending.reduce((sum, b) => sum + Number(b.total || 0), 0);
  const totalGuests = revenueBookings.reduce((sum, b) => sum + Number(b.guests || 0), 0);

  return {
    farm: ctx.farm,
    openingDays: ctx.openingDays.map((d) => ({
      day: d.dayName || d.day || '',
      hours: d.hoursLabel || d.hours || (d.isClosed ? 'Closed' : ''),
      isClosed: Boolean(d.isClosed),
    })),
    categories: ctx.categories.map((c) => c.name).filter(Boolean),
    experiences: ctx.experiences.slice(0, 12).map((e) => ({
      name: e.name,
      category: e.categoryName || e.category || '',
      pricePerGuest: Number(e.pricePerGuest ?? e.price ?? 0),
      durationMinutes: Number(e.durationMinutes ?? 60),
      maxGuests: Number(e.maxGuests ?? 0),
      status: e.status || 'draft',
      openSlotCount: Array.isArray(e.openSlots) ? e.openSlots.length : 0,
      totalSlotsLeft: Number(e.totalSlotsLeft ?? 0),
      totalBooked: Number(e.totalBooked ?? 0),
    })),
    bookingMetrics: {
      totalBookings: ctx.bookings.length,
      confirmedCount: confirmed.length,
      completedCount: completed.length,
      pendingCount: pending.length,
      pendingValuePhp: pendingValue,
      confirmedAndCompletedRevenuePhp: totalRevenue,
      totalConfirmedAndCompletedGuests: totalGuests,
      recentBookings: ctx.bookings.slice(0, 8).map((b) => ({
        guestName: b.guestName,
        experienceName: b.experienceName,
        slotDate: b.slotDate,
        slotTime: b.slotTimeLabel,
        guests: b.guests,
        totalPhp: b.total,
        status: b.status,
      })),
    },
    reviewsSummary: {
      averageRating: ctx.ratingSummary?.averageRating ?? null,
      reviewCount: ctx.ratingSummary?.reviewCount ?? 0,
      recentReviews: ctx.reviews.slice(0, 5).map((r) => ({
        reviewerName: r.reviewerName || r.name || 'Verified visitor',
        rating: r.rating,
        comment: String(r.comment || r.text || '').slice(0, 220),
        date: r.dateLabel || '',
      })),
    },
  };
}

async function callGeminiJson({ systemInstruction, contents }) {
  const key = String(import.meta.env.VITE_GEMINI_API_KEY || '').trim();
  if (!isValidApiKey(key)) {
    throw new Error('missing-key');
  }

  const requestBody = JSON.stringify({
    systemInstruction: { parts: [{ text: systemInstruction }] },
    contents,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.4,
      maxOutputTokens: 512,
      thinkingConfig: { thinkingLevel: 'LOW' },
    },
  });

  let lastError = null;
  for (const model of GEMINI_MODELS) {
    try {
      const res = await fetch(
        `${GEMINI_BASE_URL}/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: requestBody,
        },
      );
      if (!res.ok) {
        console.warn(`AVI: Gemini model "${model}" failed with HTTP ${res.status}`);
        lastError = new Error(`gemini-${model}-${res.status}`);
        continue;
      }

      const data = await res.json();
      const text = (data.candidates?.[0]?.content?.parts || [])
        .filter((p) => !p.thought)
        .map((p) => p.text || '')
        .join('');
      const cleaned = text.replace(/^```json|^```|```$/gm, '').trim();
      return JSON.parse(cleaned);
    } catch (err) {
      console.warn(`AVI: Gemini model "${model}" request failed:`, err?.message || err);
      lastError = err;
    }
  }

  throw lastError || new Error('gemini-unavailable');
}

export function buildLocationLabel(farm) {
  const city = String(farm?.city || '').trim();
  const province = String(farm?.province || '').trim();
  if (!city) return province;
  if (!province) return city;
  const normalizedCity = city.toLowerCase();
  const normalizedProvince = province.toLowerCase();
  if (normalizedCity === normalizedProvince || normalizedCity.endsWith(normalizedProvince)) {
    return city;
  }
  return `${city}, ${province}`;
}

function localAskFallback(prompt, ctx) {
  const query = prompt.trim().toLowerCase();
  const farmName = ctx.farm.name || 'your farm';
  const location = buildLocationLabel(ctx.farm);
  const locationPhrase = location ? ` in ${location}` : '';

  const published = ctx.experiences.filter((e) => e.status === 'published');
  const sortedByBooked = [...(published.length ? published : ctx.experiences)].sort(
    (a, b) => Number(b.totalBooked || 0) - Number(a.totalBooked || 0),
  );
  const topExperience = sortedByBooked[0] || null;
  const secondExperience = sortedByBooked[1] || null;
  const draftExperience = ctx.experiences.find((e) => e.status === 'draft') || null;

  const confirmedCount = ctx.bookings.filter((b) => b.status === 'confirmed').length;
  const completedCount = ctx.bookings.filter((b) => b.status === 'completed').length;
  const pendingBookings = ctx.bookings.filter((b) => b.status === 'pending');
  const pendingCount = pendingBookings.length;
  const pendingValue = pendingBookings.reduce((sum, b) => sum + Number(b.total || 0), 0);
  const confirmedAndCompleted = ctx.bookings.filter(
    (b) => b.status === 'confirmed' || b.status === 'completed',
  );
  const totalRevenue = confirmedAndCompleted.reduce((sum, b) => sum + Number(b.total || 0), 0);
  const totalGuests = confirmedAndCompleted.reduce((sum, b) => sum + Number(b.guests || 0), 0);

  if (query.includes('price') || query.includes('pricing') || query.includes('weekend') || query.includes('rate')) {
    if (!topExperience) {
      return {
        reply: `${farmName}${locationPhrase} does not have any published experiences yet. Add your first experience in the Experiences tab with a clear per-guest rate, then ask me to review weekend or bundle pricing.`,
        actionLabel: 'Starter listing tip',
        suggestedCopy: `Visit ${farmName}${locationPhrase} for an authentic guided farm experience. Book your slot online via AgriVisit for instant QR gate check-in.`,
      };
    }
    const basePrice = Number(topExperience.pricePerGuest ?? topExperience.price ?? 500);
    const weekendPeak = basePrice + 100;
    if (secondExperience) {
      const secondPrice = Number(secondExperience.pricePerGuest ?? secondExperience.price ?? 450);
      const bundlePrice = Math.max(basePrice, basePrice + secondPrice - 120);
      return {
        reply: `${topExperience.name} is your lead listing at ${formatPeso(basePrice)}/guest. Testing a ${formatPeso(weekendPeak)} peak weekend rate on high-demand morning slots—or pairing it with ${secondExperience.name} as a ${formatPeso(bundlePrice)} bundle—helps lift per-booking revenue while keeping groups converting.`,
        actionLabel: 'Weekend pricing note',
        suggestedCopy: `Weekend Rate at ${farmName}${locationPhrase}: ${topExperience.name} at ${formatPeso(weekendPeak)}/guest on peak morning slots, or bundle with ${secondExperience.name} for ${formatPeso(bundlePrice)}/guest (save ₱120). Instant QR gate pass included on AgriVisit.`,
      };
    }
    return {
      reply: `${topExperience.name} is currently priced at ${formatPeso(basePrice)}/guest. You can test a ${formatPeso(weekendPeak)}/guest peak weekend slot while keeping weekday or afternoon slots at ${formatPeso(basePrice)} to balance demand.`,
      actionLabel: 'Weekend pricing note',
      suggestedCopy: `Book ${topExperience.name} at ${farmName}${locationPhrase}—${formatPeso(weekendPeak)}/guest on peak weekend mornings or ${formatPeso(basePrice)}/guest on standard slots. Reserve on AgriVisit for instant QR entry.`,
    };
  }

  if (query.includes('weekday') || query.includes('promo') || query.includes('discount') || query.includes('campaign')) {
    const monday = ctx.openingDays.find((d) =>
      String(d.dayName || d.day || '').toLowerCase().includes('monday'),
    );
    const closedMonday = monday ? Boolean(monday.isClosed || monday.hours === 'Closed') : false;
    const basePrice = Number(topExperience?.pricePerGuest ?? topExperience?.price ?? 500);
    const weekdayRate = Math.max(300, basePrice - 100);
    const expLabel = topExperience?.name || 'guided farm visit';

    return {
      reply: closedMonday
        ? `${farmName} currently shows closed weekday hours on Mondays. Opening a targeted Friday morning ${expLabel} slot at ${formatPeso(weekdayRate)}/guest (4+ guests minimum) lets you capture school and small-group day-trippers without full weekday staffing.`
        : `Midweek demand${locationPhrase} responds well to small-group incentives. Offering ${expLabel} at ${formatPeso(weekdayRate)}/guest for groups of 4+ on Thursdays and Fridays helps smooth out weekend crowding.`,
      actionLabel: 'Weekday promo copy',
      suggestedCopy: `Skip the weekend rush at ${farmName}${locationPhrase}. Book a midweek ${expLabel} session at ${formatPeso(weekdayRate)}/guest for groups of 4+—reserve directly on AgriVisit for instant QR gate check-in.`,
    };
  }

  if (query.includes('trend') || query.includes('booking') || query.includes('summary') || query.includes('summarize') || query.includes('revenue')) {
    if (ctx.bookings.length === 0) {
      return {
        reply: `${farmName} has no bookings recorded yet. Publishing at least one active experience with open weekend time slots will make your farm bookable to tourists right away.`,
        actionLabel: 'Launch announcement',
        suggestedCopy: `Now open for bookings: visit ${farmName}${locationPhrase} for hands-on farm experiences. Choose your preferred time slot and receive your QR gate pass on AgriVisit.`,
      };
    }
    const nextPending = pendingBookings[0];
    const pendingHighlight = nextPending
      ? ` Next pending request: ${nextPending.guestName} for ${nextPending.experienceName} (${nextPending.guests} guest${nextPending.guests === 1 ? '' : 's'}, ${formatPeso(nextPending.total)}).`
      : '';
    return {
      reply: `${farmName} currently has ${confirmedCount} confirmed, ${completedCount} completed, and ${pendingCount} pending bookings (${totalGuests} confirmed/completed guests, ${formatPeso(totalRevenue)} confirmed & completed revenue, plus ${formatPeso(pendingValue)} pending).${pendingHighlight}`,
      actionLabel: 'Weekly team brief',
      suggestedCopy: `${farmName} Snapshot: ${confirmedCount} confirmed, ${completedCount} completed, and ${pendingCount} pending bookings (${formatPeso(totalRevenue)} confirmed/completed revenue, ${formatPeso(pendingValue)} awaiting confirmation).`,
    };
  }

  if (query.includes('review') || query.includes('rating') || query.includes('guest')) {
    const count = ctx.ratingSummary?.reviewCount || 0;
    const avg = ctx.ratingSummary?.averageRating;
    if (count === 0) {
      return {
        reply: `${farmName} does not have visitor reviews yet. Once guests complete their QR check-in and visit, their ratings and written feedback will appear in your Reviews tab.`,
        actionLabel: 'Post-visit message',
        suggestedCopy: `Thank you for visiting ${farmName}${locationPhrase}! We hope you enjoyed your time on the farm—feel free to share a quick rating on AgriVisit so future guests know what to expect.`,
      };
    }
    const latest = ctx.reviews[0];
    const latestSnippet = latest?.comment
      ? ` Latest feedback from ${latest.reviewerName || 'a visitor'}: "${String(latest.comment).slice(0, 110)}".`
      : '';
    return {
      reply: `${farmName} holds a ${Number(avg).toFixed(1)} average rating across ${count} verified ${count === 1 ? 'review' : 'reviews'}.${latestSnippet}`,
      actionLabel: 'Pre-arrival tip copy',
      suggestedCopy: `Arrival tip for ${farmName}${locationPhrase}: Please wear comfortable walking shoes suitable for farm paths and keep your AgriVisit QR ticket ready at the gate for quick check-in.`,
    };
  }

  if (draftExperience) {
    return {
      reply: `For ${farmName}${locationPhrase}, your next quick win is publishing your draft "${draftExperience.name}"${pendingCount > 0 ? ` and reviewing your ${pendingCount} pending booking${pendingCount === 1 ? '' : 's'} (${formatPeso(pendingValue)} total)` : ''}. Ask me about pricing, weekday promos, or booking trends anytime.`,
      actionLabel: 'Guest announcement draft',
      suggestedCopy: `New slots are open at ${farmName}${locationPhrase}! Book ${topExperience?.name || draftExperience.name} directly on AgriVisit with instant QR gate check-in.`,
    };
  }

  return {
    reply: `${farmName}${locationPhrase} currently has ${published.length} published experience${published.length === 1 ? '' : 's'} and ${pendingCount} pending booking${pendingCount === 1 ? '' : 's'} (${formatPeso(totalRevenue)} confirmed/completed revenue). Ask me about weekend pricing, weekday promos, or booking trends anytime.`,
    actionLabel: 'Guest announcement draft',
    suggestedCopy: `Plan a farm day at ${farmName}${locationPhrase}. Explore our hands-on farm experiences and reserve your slot online via AgriVisit.`,
  };
}

export async function askAviAssistant({ prompt = '', farmContext, history = [] } = {}) {
  const ctx = await resolveLiveContext(farmContext);
  const summary = summarizeWorkspaceForAi(ctx);

  const systemInstruction = [
    'You are AVI, the AI co-pilot for farm owners on AgriVisit (a Philippine agritourism booking platform).',
    'Base every number, farm name, city, experience, booking count, revenue figure, and review ONLY on the WORKSPACE JSON below. Never invent bookings, people, locations, or reviews.',
    'If a list is empty (e.g., 0 bookings or 0 reviews), acknowledge that honestly and give practical next-step guidance.',
    'Keep "reply" concise, warm, and actionable (2-4 sentences). Keep "actionLabel" to 2-4 words. Keep "suggestedCopy" ready to paste for guests or internal notes (1-3 sentences).',
    'Reply with strict JSON only in this exact schema: {"reply": string, "actionLabel": string, "suggestedCopy": string}.',
    `WORKSPACE: ${JSON.stringify(summary)}`,
  ].join('\n');

  const priorTurns = Array.isArray(history)
    ? history
        .filter((m) => m && m.text)
        .slice(-8)
        .map((m) => ({
          role: m.role === 'user' ? 'user' : 'model',
          parts: [{ text: String(m.text) }],
        }))
    : [];

  const trimmedPrompt = prompt.trim();
  const lastTurn = priorTurns[priorTurns.length - 1];
  const contents =
    trimmedPrompt && (!lastTurn || lastTurn.role !== 'user' || lastTurn.parts[0]?.text !== trimmedPrompt)
      ? [...priorTurns, { role: 'user', parts: [{ text: trimmedPrompt }] }]
      : priorTurns.length > 0
        ? priorTurns
        : [{ role: 'user', parts: [{ text: 'Summarize my farm status and suggest one next action.' }] }];

  try {
    const parsed = await callGeminiJson({ systemInstruction, contents });
    if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
      return {
        reply: parsed.reply.trim(),
        actionLabel: String(parsed.actionLabel || 'Suggested copy').trim(),
        suggestedCopy: String(parsed.suggestedCopy || '').trim(),
      };
    }
  } catch {
    // Fall back deterministically using live workspace data
  }

  return localAskFallback(prompt, ctx);
}

function resolveAllowedCategory(candidate, categories) {
  const available = (categories || []).map((c) => c.name).filter(Boolean);
  if (!available.length) {
    return candidate || 'Farm tours';
  }
  const exact = available.find((name) => name.toLowerCase() === String(candidate || '').toLowerCase());
  if (exact) return exact;
  const partial = available.find((name) =>
    String(candidate || '').toLowerCase().includes(name.toLowerCase()),
  );
  return partial || available[0];
}

function localDraftFallback(keywords, ctx) {
  const input = keywords.trim().toLowerCase();
  const farmName = ctx.farm.name || 'our farm';
  const location = buildLocationLabel(ctx.farm);
  const locationPhrase = location ? ` in ${location}` : '';

  if (
    input.includes('coffee') ||
    input.includes('barako') ||
    input.includes('tablea') ||
    input.includes('cacao') ||
    input.includes('breakfast') ||
    input.includes('lunch') ||
    input.includes('table') ||
    input.includes('merienda')
  ) {
    return {
      title:
        input.includes('barako') || input.includes('coffee')
          ? 'Farm Coffee & Orchard Merienda'
          : 'Farm Harvest Table & Garden Merienda',
      category: resolveAllowedCategory('Farm-to-table', ctx.categories),
      duration: '2 hours',
      price: 580,
      description: `Gather at ${farmName}${locationPhrase} for freshly prepared farm fare, warm local delicacies, and seasonal produce harvested straight from the garden beds before sitting down with our host team.`,
    };
  }

  if (
    input.includes('workshop') ||
    input.includes('seedling') ||
    input.includes('pot') ||
    input.includes('herb') ||
    input.includes('compost') ||
    input.includes('kids')
  ) {
    return {
      title: 'Hands-On Seedling & Herb Workshop',
      category: resolveAllowedCategory('Workshops', ctx.categories),
      duration: '90 minutes',
      price: 480,
      description: `A beginner-friendly propagation session at ${farmName}${locationPhrase} tailored for families and first-time growers. Learn soil mixing, organic care, and take home freshly potted seedlings.`,
    };
  }

  if (
    input.includes('tour') ||
    input.includes('sunrise') ||
    input.includes('sunset') ||
    input.includes('walk') ||
    input.includes('bee') ||
    input.includes('honey')
  ) {
    return {
      title: input.includes('sunset')
        ? 'Golden Hour Farm Walk & Tasting'
        : 'Guided Morning Farm Trail & Grower Walk',
      category: resolveAllowedCategory('Farm tours', ctx.categories),
      duration: '90 minutes',
      price: 380,
      description: `Explore the working plots of ${farmName}${locationPhrase} with our host growers. Learn how seasonal crops and native pollinators thrive together, followed by chilled farm refreshments.`,
    };
  }

  if (input) {
    const cleanTopic = keywords.trim().replace(/\s+/g, ' ');
    const formattedTopic = cleanTopic.charAt(0).toUpperCase() + cleanTopic.slice(1);
    return {
      title: `${formattedTopic} at ${farmName}`,
      category: resolveAllowedCategory('Fruit picking', ctx.categories),
      duration: '2 hours',
      price: 600,
      description: `Experience ${cleanTopic.toLowerCase()} firsthand at ${farmName}${locationPhrase}. Guided by our growers, guests explore working plots, take part in hands-on farm activities, and enjoy light refreshments with QR gate check-in.`,
    };
  }

  return {
    title: `Seasonal Harvest Walk at ${farmName}`,
    category: resolveAllowedCategory('Fruit picking', ctx.categories),
    duration: '2 hours',
    price: 550,
    description: `Spend a relaxed morning exploring ${farmName}${locationPhrase} with our growers. Includes a guided farm walk, hands-on seasonal harvest activity, and fresh farm refreshments.`,
  };
}

export async function draftExperienceListing({ keywords = '', farmContext } = {}) {
  const ctx = await resolveLiveContext(farmContext);
  const categoryList = ctx.categories.map((c) => c.name).filter(Boolean);
  const allowedCategoriesText =
    categoryList.length > 0
      ? categoryList.join(', ')
      : 'Fruit picking, Farm tours, Workshops, Farm-to-table';

  const systemInstruction = [
    'You are AVI, helping a Philippine farm owner draft an experience listing for AgriVisit.',
    `Farm context: ${JSON.stringify({ farm: ctx.farm, existingExperiences: ctx.experiences.slice(0, 6).map((e) => e.name) })}`,
    `Choose "category" strictly from one of: ${allowedCategoriesText}.`,
    'Set "duration" to a clean string like "60 minutes", "90 minutes", or "2 hours".',
    'Set "price" to a realistic integer in Philippine pesos (e.g., 350 to 1200).',
    'Write a vivid, accurate 2-3 sentence "description" grounded in the farm location and topic without inventing unrelated crops or amenities.',
    'Reply with strict JSON only in this exact schema: {"title": string, "category": string, "duration": string, "price": number, "description": string}.',
  ].join('\n');

  const userPrompt = keywords.trim()
    ? `Draft an experience listing based on these keywords/notes: ${keywords.trim()}`
    : `Draft an appealing signature farm experience listing for ${ctx.farm.name}${buildLocationLabel(ctx.farm) ? ` in ${buildLocationLabel(ctx.farm)}` : ''}.`;

  try {
    const parsed = await callGeminiJson({
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    });
    if (parsed && typeof parsed.title === 'string' && parsed.title.trim()) {
      const numericPrice = Number(parsed.price);
      return {
        title: parsed.title.trim(),
        category: resolveAllowedCategory(parsed.category, ctx.categories),
        duration: String(parsed.duration || '90 minutes').trim(),
        price: Number.isFinite(numericPrice) && numericPrice > 0 ? Math.round(numericPrice) : 550,
        description: String(parsed.description || '').trim(),
      };
    }
  } catch {
    // Fall back deterministically using live farm context
  }

  return localDraftFallback(keywords, ctx);
}

function localReviewReplyFallback(review, ctx) {
  const farmName = ctx.farm.name || 'our farm';
  const location = buildLocationLabel(ctx.farm);
  const locationPhrase = location ? ` in ${location}` : '';
  const guestFirstName = String(review?.reviewerName || review?.name || 'there').split(' ')[0];
  const experience = review?.experienceName || review?.experience || 'your visit';
  const rating = Number(review?.rating ?? 5);

  if (rating < 4) {
    return {
      reply: `Thank you for sharing honest feedback about ${experience}, ${guestFirstName}. We take every guest note seriously at ${farmName} and are reviewing this with our team so your next visit feels effortless and welcoming.`,
    };
  }

  return {
    reply: `Maraming salamat for spending your day with us during ${experience}, ${guestFirstName}! Every visit supports our growers at ${farmName}${locationPhrase}, and we look forward to welcoming you back soon.`,
  };
}

export async function draftReviewReply({ review, farmContext } = {}) {
  const ctx = await resolveLiveContext(farmContext);

  const systemInstruction = [
    'You are AVI, helping a Philippine farm owner write a warm, concise reply to a visitor review on AgriVisit.',
    `Farm context: ${JSON.stringify(ctx.farm)}`,
    'Write 2-3 polite, specific sentences referencing what the guest mentioned without inventing details.',
    'Reply with strict JSON only in this exact schema: {"reply": string}.',
  ].join('\n');

  const userPrompt = `Draft a reply to this guest review: ${JSON.stringify({
    reviewerName: review?.reviewerName || review?.name || 'Verified visitor',
    rating: review?.rating ?? 5,
    experience: review?.experienceName || review?.experience || '',
    comment: review?.comment || review?.text || '',
  })}`;

  try {
    const parsed = await callGeminiJson({
      systemInstruction,
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    });
    if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
      return { reply: parsed.reply.trim() };
    }
  } catch {
    // Fall back deterministically using live farm context
  }

  return localReviewReplyFallback(review, ctx);
}
