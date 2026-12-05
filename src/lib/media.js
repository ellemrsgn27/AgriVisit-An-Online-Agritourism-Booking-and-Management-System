export const FALLBACK_FARM_PHOTO = '/images/story/farm-landscape.jpg';
export const FALLBACK_EXPERIENCE_PHOTO = '/images/story/farm-growers.jpg';

const GENERIC_PLACEHOLDER_PATTERNS = [
  '/images/story/farm-landscape.jpg',
  '/images/story/farm-growers.jpg',
  '/images/admin/countryside.jpg',
  'agrivisit.jpg',
];

export const FARM_STOCK_IMAGES = {
  'hiraya family farm':
    'https://images.unsplash.com/photo-1795286822112-a17385ad8871?auto=format&fit=crop&w=1200&q=80',
  'luntian grove':
    'https://images.unsplash.com/photo-1762686852371-763b689910b2?auto=format&fit=crop&w=1200&q=80',
  'bukid & bloom':
    'https://images.unsplash.com/photo-1696777654525-4d7329e4cc17?auto=format&fit=crop&w=1200&q=80',
  'amihan cacao & mango estate':
    'https://images.unsplash.com/photo-1781673232370-ece15536d3d3?auto=format&fit=crop&w=1200&q=80',
  'tala highland apiaries':
    'https://images.unsplash.com/photo-1777136329498-e309891f5b61?auto=format&fit=crop&w=1200&q=80',
  berrynest:
    'https://images.unsplash.com/photo-1768204042020-b3c0b924e423?auto=format&fit=crop&w=1200&q=80',
};

export const EXPERIENCE_STOCK_IMAGES = {
  'orchard walk & calamansi picking':
    'https://images.unsplash.com/photo-1710425923077-1a7120a69eaa?auto=format&fit=crop&w=1200&q=80',
  'tablea roasting & cacao craft':
    'https://images.unsplash.com/photo-1781453641893-e1f7e08f152a?auto=format&fit=crop&w=1200&q=80',
  'barako shade-grown coffee trail':
    'https://images.unsplash.com/photo-1746623691149-daeff6c67335?auto=format&fit=crop&w=1200&q=80',
  'highland harvest brunch table':
    'https://images.unsplash.com/photo-1758810742561-9d8732eeecd9?auto=format&fit=crop&w=1200&q=80',
  'edible bloom & herb foraging':
    'https://images.unsplash.com/photo-1784800973189-f5007969c947?auto=format&fit=crop&w=1200&q=80',
  'natural botanical dyeing workshop':
    'https://images.unsplash.com/photo-1685540466252-8c21e7c37624?auto=format&fit=crop&w=1200&q=80',
  'farm-to-table breakfast':
    'https://images.unsplash.com/photo-1738034950582-271276c5af7d?auto=format&fit=crop&w=1200&q=80',
  'seedling workshop for families':
    'https://images.unsplash.com/photo-1615053835734-7752878e939e?auto=format&fit=crop&w=1200&q=80',
};

const FARM_FALLBACK_POOL = [
  'https://images.unsplash.com/photo-1606301261162-30cf80286473?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1643956092359-34827ed21937?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1573710661345-610f790e1218?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1516469719856-366b42322c23?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=1200&q=80',
];

const EXPERIENCE_FALLBACK_POOL = [
  'https://images.unsplash.com/photo-1780621752668-8e8a9865dc1e?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1793291234193-962a2bb3dba0?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1746623691157-c4c7a3bad0c4?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1447933601403-0c6688de566e?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1589113705076-ff28f41a2b8b?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1758522966019-01e7b9b39766?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1588085142763-7ae2332f959e?auto=format&fit=crop&w=1200&q=80',
  'https://images.unsplash.com/photo-1535202610320-919f9b13de77?auto=format&fit=crop&w=1200&q=80',
];

function hashSeed(input = '') {
  const str = String(input || 'agrivisit');
  let hash = 0;
  for (let index = 0; index < str.length; index += 1) {
    hash = (hash * 31 + str.charCodeAt(index)) >>> 0;
  }
  return hash;
}

export function isGenericPlaceholderPhoto(url) {
  const normalized = String(url || '').trim().toLowerCase();
  if (!normalized) return true;
  return GENERIC_PLACEHOLDER_PATTERNS.some((pattern) => normalized.includes(pattern));
}

export function resolveFarmPhoto({ name = '', id = '', mainPhotoUrl = '' } = {}) {
  const raw = String(mainPhotoUrl || '').trim();
  if (raw && !isGenericPlaceholderPhoto(raw)) {
    return raw;
  }

  const normalizedName = String(name || '').trim().toLowerCase();
  if (normalizedName && FARM_STOCK_IMAGES[normalizedName]) {
    return FARM_STOCK_IMAGES[normalizedName];
  }

  if (normalizedName.includes('berry') || normalizedName.includes('strawberry')) {
    return FARM_STOCK_IMAGES.berrynest;
  }
  if (normalizedName.includes('bee') || normalizedName.includes('apiar') || normalizedName.includes('honey')) {
    return FARM_STOCK_IMAGES['tala highland apiaries'];
  }
  if (normalizedName.includes('cacao') || normalizedName.includes('mango')) {
    return FARM_STOCK_IMAGES['amihan cacao & mango estate'];
  }
  if (normalizedName.includes('coffee') || normalizedName.includes('luntian') || normalizedName.includes('barako')) {
    return FARM_STOCK_IMAGES['luntian grove'];
  }
  if (normalizedName.includes('bloom') || normalizedName.includes('flower') || normalizedName.includes('herb')) {
    return FARM_STOCK_IMAGES['bukid & bloom'];
  }
  if (normalizedName.includes('hiraya') || normalizedName.includes('calamansi') || normalizedName.includes('citrus')) {
    return FARM_STOCK_IMAGES['hiraya family farm'];
  }

  const key = normalizedName || String(id || 'agrivisit-farm');
  return FARM_FALLBACK_POOL[hashSeed(key) % FARM_FALLBACK_POOL.length];
}

export function resolveExperiencePhoto({
  name = '',
  id = '',
  categoryName = '',
  photoUrl = '',
} = {}) {
  const raw = String(photoUrl || '').trim();
  if (raw && !isGenericPlaceholderPhoto(raw)) {
    return raw;
  }

  const normalizedName = String(name || '').trim().toLowerCase();
  if (normalizedName && EXPERIENCE_STOCK_IMAGES[normalizedName]) {
    return EXPERIENCE_STOCK_IMAGES[normalizedName];
  }

  const combined = `${normalizedName} ${String(categoryName || '').trim().toLowerCase()}`;
  if (combined.includes('calamansi') || combined.includes('citrus')) {
    return EXPERIENCE_STOCK_IMAGES['orchard walk & calamansi picking'];
  }
  if (combined.includes('tablea') || combined.includes('cacao') || combined.includes('chocolate')) {
    return EXPERIENCE_STOCK_IMAGES['tablea roasting & cacao craft'];
  }
  if (combined.includes('coffee') || combined.includes('barako')) {
    return EXPERIENCE_STOCK_IMAGES['barako shade-grown coffee trail'];
  }
  if (combined.includes('brunch')) {
    return EXPERIENCE_STOCK_IMAGES['highland harvest brunch table'];
  }
  if (combined.includes('breakfast') || combined.includes('farm-to-table') || combined.includes('meal')) {
    return EXPERIENCE_STOCK_IMAGES['farm-to-table breakfast'];
  }
  if (combined.includes('forag') || combined.includes('edible') || combined.includes('herb')) {
    return EXPERIENCE_STOCK_IMAGES['edible bloom & herb foraging'];
  }
  if (combined.includes('dye') || combined.includes('indigo') || combined.includes('botanical')) {
    return EXPERIENCE_STOCK_IMAGES['natural botanical dyeing workshop'];
  }
  if (combined.includes('seedling') || combined.includes('potting') || combined.includes('workshop')) {
    return EXPERIENCE_STOCK_IMAGES['seedling workshop for families'];
  }

  const key = normalizedName || String(id || 'agrivisit-experience');
  return EXPERIENCE_FALLBACK_POOL[hashSeed(key) % EXPERIENCE_FALLBACK_POOL.length];
}

export function handleImageFallbackError(event, fallbackUrl = FALLBACK_FARM_PHOTO) {
  const img = event?.currentTarget;
  if (!img || img.dataset.fallbackApplied === '1') return;
  img.dataset.fallbackApplied = '1';
  img.src = fallbackUrl || FALLBACK_FARM_PHOTO;
}
