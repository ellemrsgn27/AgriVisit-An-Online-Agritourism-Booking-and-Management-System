import { farm, bookings, reviews, openingDays, monthlyIncome, peso } from '../data/ownerData.js';

const SIMULATED_DELAY_MS = 450;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function resolveFarmContext(farmContext) {
  return {
    ...farm,
    ...(farmContext || {}),
    experiences: farmContext?.experiences?.length ? farmContext.experiences : farm.experiences,
  };
}

export async function askAviAssistant({ prompt = '', farmContext } = {}) {
  await wait(SIMULATED_DELAY_MS);

  const activeFarm = resolveFarmContext(farmContext);
  const query = prompt.trim().toLowerCase();
  const topExperience = activeFarm.experiences[0] || farm.experiences[0];
  const breakfastExperience = activeFarm.experiences[1] || farm.experiences[1];
  const latestMonth = monthlyIncome[monthlyIncome.length - 1];
  const previousMonth = monthlyIncome[monthlyIncome.length - 2];
  const growthPercent = previousMonth
    ? Math.round(((latestMonth.amount - previousMonth.amount) / previousMonth.amount) * 100)
    : 12;
  const confirmedCount = bookings.filter((item) => item.status === 'confirmed').length;
  const pendingCount = bookings.filter((item) => item.status === 'pending').length;
  const totalGuests = bookings.reduce((sum, item) => sum + item.guests, 0);

  if (query.includes('price') || query.includes('pricing') || query.includes('weekend') || query.includes('rate')) {
    const weekendPeak = topExperience.price + 100;
    const bundlePrice = topExperience.price + breakfastExperience.price - 120;
    return {
      reply: `Saturday morning slots at ${activeFarm.name} fill fastest in ${activeFarm.city}. Raising ${topExperience.name} from ${peso(topExperience.price)} to ${peso(weekendPeak)} on peak Saturday 9:00 AM slots—and pairing it with ${breakfastExperience.name} as a ${peso(bundlePrice)} weekend bundle—protects margins while keeping family groups converting.`,
      actionLabel: 'Weekend pricing note',
      suggestedCopy: `Weekend Harvest Rate (${activeFarm.city}): ${topExperience.name} at ${peso(weekendPeak)}/guest on Saturdays (9:00 AM peak) or save ₱120 with the Orchard + Farm Breakfast Bundle at ${peso(bundlePrice)}/guest. Includes fresh calamansi take-home basket and instant QR gate pass.`,
    };
  }

  if (query.includes('weekday') || query.includes('promo') || query.includes('discount') || query.includes('campaign')) {
    const closedWeekdays = openingDays.find((day) => day.day.toLowerCase().includes('monday'))?.hours === 'Closed';
    const weekdayRate = Math.max(350, topExperience.price - 100);
    return {
      reply: closedWeekdays
        ? `${activeFarm.name} is currently closed Monday to Friday. Opening a single Friday morning harvest slot for Lipa and Metro Manila day-trippers at ${peso(weekdayRate)}/guest (minimum 4 guests) lets you capture school and remote-work groups without full weekday staffing.`
        : `Midweek demand in Batangas responds best to small-group bundles. Offering ${topExperience.name} at ${peso(weekdayRate)}/guest for groups of 4+ on Thursdays and Fridays smooths out weekend crowding.`,
      actionLabel: 'Weekday promo copy',
      suggestedCopy: `Skip the weekend rush in ${activeFarm.city}. Book a Friday Morning Harvest at ${activeFarm.name} for ${peso(weekdayRate)}/guest (4+ guests)—includes guided orchard walk, fresh calamansi picking, and complimentary welcome calamansi juice. Reserve on AgriVisit for instant QR entry.`,
    };
  }

  if (query.includes('trend') || query.includes('booking') || query.includes('summary') || query.includes('summarize') || query.includes('revenue')) {
    return {
      reply: `${latestMonth.month} revenue reached ${peso(latestMonth.amount)} (+${growthPercent}% vs. ${previousMonth.month}'s ${peso(previousMonth.amount)}). You have ${confirmedCount} confirmed bookings and ${pendingCount} pending requests covering ${totalGuests} guests—led by ${topExperience.name} on Saturday mornings. Confirming Paolo Reyes (5 guests) and Lena Cruz (2 guests) adds ${peso(3250 + 840)} immediately.`,
      actionLabel: 'Weekly team brief',
      suggestedCopy: `${activeFarm.name} Weekly Snapshot: ${peso(latestMonth.amount)} in ${latestMonth.month} (+${growthPercent}% MoM), ${confirmedCount} confirmed and ${pendingCount} pending bookings (${totalGuests} total guests). Priority action: confirm Sat 21 Nov citrus-allergy pickup note and Sun 22 Nov vegetarian breakfast request.`,
    };
  }

  if (query.includes('review') || query.includes('rating') || query.includes('guest')) {
    const waitingCount = reviews.filter((item) => item.status === 'waiting').length;
    return {
      reply: `${activeFarm.name} holds a 4.9 rating across recent Batangas visitors, with guests praising Kuya Ramon's guided picking and fast QR gate check-in. You have ${waitingCount} review awaiting moderation that mentions wearing proper shoes on steeper orchard paths—worth adding to your pre-arrival reminder.`,
      actionLabel: 'Pre-arrival tip copy',
      suggestedCopy: `Arrival tip for ${activeFarm.name} (${activeFarm.city}): Please wear closed-toe walking shoes for the hillside orchard rows and keep your AgriVisit QR ticket ready at the main gate for quick check-in.`,
    };
  }

  return {
    reply: `For ${activeFarm.name} in ${activeFarm.city}, your strongest lever this week is publishing your draft "${activeFarm.experiences[2]?.name || 'Seedling workshop for families'}" for Sunday afternoons and confirming your ${pendingCount} pending weekend bookings (${peso(4090)} total value). Ask me about pricing, promos, or guest messaging anytime.`,
    actionLabel: 'Guest announcement draft',
    suggestedCopy: `New weekend slots are now open at ${activeFarm.name} in ${activeFarm.city}. Enjoy guided calamansi picking, farm-to-table Batangas breakfasts, and family workshops—book directly on AgriVisit with instant QR gate check-in.`,
  };
}

export async function draftExperienceListing({ keywords = '', farmContext } = {}) {
  await wait(SIMULATED_DELAY_MS);

  const activeFarm = resolveFarmContext(farmContext);
  const input = keywords.trim().toLowerCase();

  if (input.includes('coffee') || input.includes('barako') || input.includes('tablea') || input.includes('cacao') || input.includes('breakfast') || input.includes('lunch') || input.includes('table') || input.includes('merienda')) {
    return {
      title: input.includes('barako') || input.includes('coffee')
        ? 'Kapeng Barako Roasting & Orchard Merienda'
        : 'Batangas Harvest Table & Garden Merienda',
      category: 'Farm-to-table',
      duration: '2 hours',
      price: 580,
      description: `Gather under the shade trees at ${activeFarm.name} in ${activeFarm.city} for freshly brewed Lipa Kapeng Barako, warm native kakanin, and seasonal orchard produce harvested that morning. Guests tour the herb beds before sitting down with our host family.`,
    };
  }

  if (input.includes('workshop') || input.includes('seedling') || input.includes('pot') || input.includes('herb') || input.includes('compost') || input.includes('kids')) {
    return {
      title: 'Backyard Herb & Calamansi Seedling Workshop',
      category: 'Workshops',
      duration: '90 minutes',
      price: 480,
      description: `A hands-on propagation session at ${activeFarm.name} tailored for families and first-time growers. Learn soil blending, organic pest care, and pruning tips from our Lipa farm team, then take home two potted calamansi or culinary herb seedlings.`,
    };
  }

  if (input.includes('tour') || input.includes('sunrise') || input.includes('sunset') || input.includes('walk') || input.includes('bee') || input.includes('honey')) {
    return {
      title: input.includes('sunset')
        ? 'Golden Hour Hillside Farm Walk'
        : 'Morning Hillside Trail & Grower Walk',
      category: 'Farm tours',
      duration: '90 minutes',
      price: 380,
      description: `Walk the terraced ridges of ${activeFarm.name} in ${activeFarm.city} with our three-generation host family. Discover how we intercrop calamansi, kitchen greens, and native pollinators, followed by chilled farm-pressed calamansi juice at the lookout.`,
    };
  }

  if (input) {
    const cleanTopic = keywords.trim().replace(/\s+/g, ' ');
    const formattedTopic = cleanTopic.charAt(0).toUpperCase() + cleanTopic.slice(1);
    return {
      title: `${formattedTopic} at ${activeFarm.name}`,
      category: 'Fruit picking',
      duration: '2 hours',
      price: 650,
      description: `Experience ${cleanTopic.toLowerCase()} firsthand on the cool slopes of ${activeFarm.city}. Guided by the ${activeFarm.name} growers, guests explore working plots, harvest seasonal produce to bring home, and enjoy light farm refreshments with fast QR gate check-in.`,
    };
  }

  return {
    title: 'Seasonal Calamansi Harvest & Orchard Tasting',
    category: 'Fruit picking',
    duration: '2 hours',
    price: 650,
    description: `Spend a relaxed morning picking tree-ripened calamansi and fresh culinary herbs at ${activeFarm.name} in ${activeFarm.city}. Includes a woven harvest basket (up to 1.5 kg take-home), guided grower walk, and freshly squeezed calamansi juice.`,
  };
}

export async function draftReviewReply({ review, farmContext } = {}) {
  await wait(SIMULATED_DELAY_MS);

  const activeFarm = resolveFarmContext(farmContext);
  const guestFirstName = (review?.name || 'there').split(' ')[0];
  const experience = review?.experience || 'your visit';
  const text = (review?.text || '').toLowerCase();

  if (text.includes('steep') || text.includes('shoe') || text.includes('qr')) {
    return {
      reply: `Maraming salamat, ${guestFirstName}! We're glad the QR check-in made your arrival for the ${experience} smooth and quick. Thank you as well for the helpful note about the hillside paths—we'll highlight closed-toe walking shoes in our pre-visit reminder so future guests arrive comfortable. Hope to welcome you back to ${activeFarm.name} in ${activeFarm.city}!`,
    };
  }

  if (text.includes('ramon') || text.includes('kids') || text.includes('basket') || text.includes('fruit')) {
    return {
      reply: `Thank you so much for visiting ${activeFarm.name}, ${guestFirstName}! Kuya Ramon will be thrilled to hear the kids enjoyed learning how to spot ripe calamansi and filling their baskets during the ${experience}. We'd love to host your family again next harvest season in ${activeFarm.city}.`,
    };
  }

  if (text.includes('breakfast') || text.includes('warm') || text.includes('cousin') || text.includes('food')) {
    return {
      reply: `Salamat, ${guestFirstName}! Hearing that you enjoyed a fresh, warm ${experience} makes our kitchen team's morning. We'll save a cozy table under the trees when you return with your cousins—just let us know ahead of time at ${activeFarm.name}!`,
    };
  }

  if ((review?.rating ?? 5) < 4) {
    return {
      reply: `Thank you for sharing honest feedback about your ${experience}, ${guestFirstName}. We take every guest note seriously at ${activeFarm.name} and are reviewing this with our Lipa farm team so your next visit feels effortless and welcoming.`,
    };
  }

  return {
    reply: `Maraming salamat for spending your day with us during the ${experience}, ${guestFirstName}! Every booking directly supports our family growers here in ${activeFarm.city}, and we can't wait to welcome you back to ${activeFarm.name} soon.`,
  };
}
