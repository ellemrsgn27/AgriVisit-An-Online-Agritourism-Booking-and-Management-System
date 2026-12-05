import { supabase } from './supabase.js';

export const FARM_PHOTOS_BUCKET = 'farm-photos';
export const EXPERIENCE_PHOTOS_BUCKET = 'experience-photos';
export const FARM_DOCUMENTS_BUCKET = 'farm-documents';

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

const IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const DOCUMENT_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp']);

function getFileExtension(fileName = '') {
  const parts = String(fileName).toLowerCase().split('.');
  return parts.length > 1 ? parts.pop() : '';
}

export function formatFileSize(bytes) {
  const value = Number(bytes ?? 0);
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${Math.round(value / 102.4) / 10} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function validateImageFile(file) {
  if (!file) {
    return { valid: false, error: 'Please select an image file.' };
  }
  const ext = getFileExtension(file.name);
  const typeValid = file.type ? IMAGE_MIME_TYPES.has(file.type) : IMAGE_EXTENSIONS.has(ext);
  if (!typeValid && !IMAGE_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: 'Unsupported image format. Please choose a JPG, PNG, or WebP file.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'Selected image file is empty.' };
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return {
      valid: false,
      error: `Image is too large (${formatFileSize(file.size)}). Maximum size is 5 MB.`,
    };
  }
  return { valid: true, error: null };
}

export function validateDocumentFile(file) {
  if (!file) {
    return { valid: false, error: 'Please select a verification document.' };
  }
  const ext = getFileExtension(file.name);
  const typeValid = file.type ? DOCUMENT_MIME_TYPES.has(file.type) : DOCUMENT_EXTENSIONS.has(ext);
  if (!typeValid && !DOCUMENT_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: 'Unsupported document format. Please upload a PDF, JPG, PNG, or WebP file.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, error: 'Selected document file is empty.' };
  }
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return {
      valid: false,
      error: `Document is too large (${formatFileSize(file.size)}). Maximum size is 10 MB.`,
    };
  }
  return { valid: true, error: null };
}

function sanitizeSegment(value = '') {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'file';
}

function buildStoragePath(folder, prefix, file) {
  const cleanFolder = String(folder || '').replace(/^\/+|\/+$/g, '');
  const cleanPrefix = sanitizeSegment(prefix);
  const ext = getFileExtension(file?.name) || 'bin';
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${cleanFolder}/${cleanPrefix}-${Date.now()}-${suffix}.${ext}`;
}

export function getPublicStorageUrl(bucket, path) {
  if (!bucket || !path) return '';
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data?.publicUrl || '';
}

async function uploadToBucket({ bucket, file, folder, prefix, validator }) {
  if (!folder) {
    return {
      data: null,
      error: new Error('Missing owner or farm storage folder path.'),
    };
  }

  const check = validator(file);
  if (!check.valid) {
    return {
      data: null,
      error: new Error(check.error),
    };
  }

  const path = buildStoragePath(folder, prefix, file);
  const { data, error } = await supabase.storage.from(bucket).upload(path, file, {
    cacheControl: '3600',
    upsert: true,
    contentType: file.type || undefined,
  });

  if (error) {
    return { data: null, error };
  }

  const storedPath = data?.path || path;
  return {
    data: {
      bucket,
      path: storedPath,
      name: file.name,
      size: file.size,
      mimeType: file.type || '',
    },
    error: null,
  };
}

export async function uploadFarmPhoto(file, ownerOrFarmFolder, prefix = 'farm-cover') {
  const result = await uploadToBucket({
    bucket: FARM_PHOTOS_BUCKET,
    file,
    folder: ownerOrFarmFolder,
    prefix,
    validator: validateImageFile,
  });

  if (result.error) return result;

  return {
    data: {
      ...result.data,
      publicUrl: getPublicStorageUrl(FARM_PHOTOS_BUCKET, result.data.path),
    },
    error: null,
  };
}

export async function uploadExperiencePhoto(file, ownerOrFarmFolder, prefix = 'experience') {
  const result = await uploadToBucket({
    bucket: EXPERIENCE_PHOTOS_BUCKET,
    file,
    folder: ownerOrFarmFolder,
    prefix,
    validator: validateImageFile,
  });

  if (result.error) return result;

  return {
    data: {
      ...result.data,
      publicUrl: getPublicStorageUrl(EXPERIENCE_PHOTOS_BUCKET, result.data.path),
    },
    error: null,
  };
}

export async function uploadFarmDocument(file, ownerOrFarmFolder, docType = 'document') {
  const result = await uploadToBucket({
    bucket: FARM_DOCUMENTS_BUCKET,
    file,
    folder: ownerOrFarmFolder,
    prefix: docType,
    validator: validateDocumentFile,
  });

  if (result.error) return result;

  return {
    data: {
      ...result.data,
      type: docType,
      label: formatDocumentLabel(docType || result.data.name),
      uploaded_at: new Date().toISOString(),
    },
    error: null,
  };
}

export async function createDocumentSignedUrl(path, expiresInSeconds = 3600, options = {}) {
  if (!path) {
    return { data: null, error: new Error('Missing document path.') };
  }

  const { data, error } = await supabase.storage
    .from(FARM_DOCUMENTS_BUCKET)
    .createSignedUrl(path, expiresInSeconds, options);

  if (!error && data?.signedUrl) {
    return {
      data: { signedUrl: data.signedUrl },
      error: null,
    };
  }

  const fallbackUrl = getPublicStorageUrl(FARM_DOCUMENTS_BUCKET, path);
  if (!error && fallbackUrl) {
    return {
      data: { signedUrl: fallbackUrl },
      error: null,
    };
  }

  return {
    data: null,
    error: error || new Error('Could not generate a signed URL for this document.'),
  };
}

export function normalizeDocumentCategory(docOrType) {
  if (!docOrType) return 'other';
  if (typeof docOrType === 'string') {
    const lower = docOrType.toLowerCase();
    if (
      lower.includes('business-permit') ||
      lower.includes('business_permit') ||
      lower.includes('business permit') ||
      lower.includes('permit')
    ) {
      return 'business_permit';
    }
    if (
      lower.includes('owner-id') ||
      lower.includes('owner_id') ||
      lower.includes('owner identification') ||
      /(?:^|[/\-_\s])owner[-_\s]?id(?:$|[\-.\s])/.test(lower) ||
      lower.trim() === 'id'
    ) {
      return 'owner_id';
    }
    return 'other';
  }

  const candidates = [
    docOrType.type,
    docOrType.label,
    docOrType.path,
    docOrType.name,
  ].filter(Boolean);

  for (const candidate of candidates) {
    const resolved = normalizeDocumentCategory(String(candidate));
    if (resolved !== 'other') {
      return resolved;
    }
  }
  return 'other';
}

function formatDocumentLabel(fileNameOrType = '') {
  const category = normalizeDocumentCategory(fileNameOrType);
  if (category === 'business_permit') return 'Business permit';
  if (category === 'owner_id') return 'Owner identification';
  return 'Verification document';
}

function normalizeStoredDocumentEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const path = String(entry.path || '').trim();
  if (!path) return null;
  const fallbackName = path.split('/').pop() || 'document';
  const name = String(entry.name || fallbackName).trim();
  const type = String(entry.type || '').trim();
  return {
    id: entry.id || path,
    name,
    type: type || undefined,
    label: entry.label || formatDocumentLabel(type || name),
    path,
    size: entry.size ?? null,
    mimeType: entry.mimeType || entry.mime_type || '',
    createdAt: entry.uploaded_at || entry.uploadedAt || entry.created_at || entry.createdAt || null,
  };
}

export async function fetchFarmVerificationMetadata(farmId) {
  if (!farmId) return [];
  try {
    const { data, error } = await supabase
      .from('farms')
      .select('id, verification_documents')
      .eq('id', farmId)
      .maybeSingle();

    if (error || !data || !Array.isArray(data.verification_documents)) {
      return [];
    }

    return data.verification_documents.map(normalizeStoredDocumentEntry).filter(Boolean);
  } catch {
    return [];
  }
}

export function formatVerificationMetadataEntries(docs = []) {
  return (Array.isArray(docs) ? docs : [])
    .map(normalizeStoredDocumentEntry)
    .filter(Boolean)
    .map((doc) => ({
      name: doc.name,
      path: doc.path,
      type: doc.type || null,
      label: doc.label,
      size: doc.size ?? null,
      mimeType: doc.mimeType || null,
      uploaded_at: doc.createdAt || new Date().toISOString(),
    }));
}

export async function saveFarmVerificationMetadata(
  farmId,
  newDocs = [],
  { ownerId = null, merge = true } = {}
) {
  if (!farmId) return { data: [], error: null };
  const normalizedIncoming = (Array.isArray(newDocs) ? newDocs : [])
    .map(normalizeStoredDocumentEntry)
    .filter(Boolean);

  if (normalizedIncoming.length === 0) {
    return { data: [], error: null };
  }

  let combined = normalizedIncoming;
  if (merge) {
    const existing = await fetchFarmVerificationMetadata(farmId);
    const byPath = new Map();
    [...existing, ...normalizedIncoming].forEach((doc) => {
      if (doc?.path) byPath.set(doc.path, doc);
    });
    combined = Array.from(byPath.values());
  }

  try {
    let query = supabase
      .from('farms')
      .update({
        verification_documents: formatVerificationMetadataEntries(combined),
      })
      .eq('id', farmId);

    if (ownerId) {
      query = query.eq('owner_id', ownerId);
    }

    const { error } = await query;

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (
        error.code === '42703' ||
        error.code === 'PGRST204' ||
        msg.includes('verification_documents')
      ) {
        return { data: combined, error: null };
      }
      return { data: combined, error };
    }

    return { data: combined, error: null };
  } catch (err) {
    return { data: combined, error: err };
  }
}

export async function removeFarmVerificationMetadata(
  farmId,
  targetDoc,
  { ownerId = null } = {}
) {
  if (!farmId) return { data: [], error: null };

  const targetPath = typeof targetDoc === 'string' ? targetDoc : String(targetDoc?.path || '').trim();
  const targetId = typeof targetDoc === 'object' ? targetDoc?.id : null;
  const existing = await fetchFarmVerificationMetadata(farmId);

  const remaining = existing.filter((entry) => {
    if (targetPath && entry.path === targetPath) return false;
    if (targetId && entry.id === targetId) return false;
    return true;
  });

  try {
    let query = supabase
      .from('farms')
      .update({
        verification_documents: formatVerificationMetadataEntries(remaining),
      })
      .eq('id', farmId);

    if (ownerId) {
      query = query.eq('owner_id', ownerId);
    }

    const { error } = await query;

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (
        error.code === '42703' ||
        error.code === 'PGRST204' ||
        msg.includes('verification_documents')
      ) {
        return { data: remaining, error: null };
      }
      return { data: remaining, error };
    }

    return { data: remaining, error: null };
  } catch (err) {
    return { data: remaining, error: err };
  }
}

export async function listSubmittedFarmDocuments({
  ownerId,
  farmId,
  storedDocuments = [],
} = {}) {
  const cleanFarmId = farmId ? String(farmId).trim() : '';
  const cleanOwnerId = ownerId ? String(ownerId).trim() : '';

  const candidateFolders = Array.from(
    new Set(
      [
        cleanFarmId || null,
        cleanFarmId ? `${cleanFarmId}/business-permit` : null,
        cleanFarmId ? `${cleanFarmId}/owner-id` : null,
        cleanFarmId ? `${cleanFarmId}/business_permit` : null,
        cleanFarmId ? `${cleanFarmId}/owner_id` : null,
        cleanOwnerId || null,
        cleanOwnerId ? `${cleanOwnerId}/business-permit` : null,
        cleanOwnerId ? `${cleanOwnerId}/owner-id` : null,
        cleanOwnerId ? `${cleanOwnerId}/business_permit` : null,
        cleanOwnerId ? `${cleanOwnerId}/owner_id` : null,
        cleanOwnerId && cleanFarmId ? `${cleanOwnerId}/${cleanFarmId}` : null,
        cleanFarmId && cleanOwnerId ? `${cleanFarmId}/${cleanOwnerId}` : null,
      ].filter(Boolean)
    )
  );

  const normalizedStored = (Array.isArray(storedDocuments) ? storedDocuments : [])
    .map(normalizeStoredDocumentEntry)
    .filter(Boolean);

  if (candidateFolders.length === 0 && normalizedStored.length === 0) {
    return { data: [], error: null };
  }

  const folderResults = await Promise.all(
    candidateFolders.map(async (folder) => {
      const { data, error } = await supabase.storage.from(FARM_DOCUMENTS_BUCKET).list(folder, {
        limit: 50,
        sortBy: { column: 'created_at', order: 'desc' },
      });

      if (error) {
        return { folder, items: [], error };
      }

      const files = (data || [])
        .filter((item) => item.name && !item.name.startsWith('.') && (item.id || item.metadata))
        .map((item) => ({
          id: item.id || `${folder}/${item.name}`,
          name: item.name,
          label: formatDocumentLabel(`${folder}/${item.name}`),
          path: `${folder}/${item.name}`,
          size: item.metadata?.size ?? null,
          mimeType: item.metadata?.mimetype ?? '',
          createdAt: item.created_at || item.updated_at || null,
        }));

      return { folder, items: files, error: null };
    })
  );

  // Also check root-level objects prefixed with farmId or ownerId
  let rootItems = [];
  const prefixes = [cleanFarmId, cleanOwnerId].filter(Boolean);
  if (prefixes.length > 0) {
    const { data: rootData } = await supabase.storage.from(FARM_DOCUMENTS_BUCKET).list('', {
      limit: 100,
      sortBy: { column: 'created_at', order: 'desc' },
    });
    rootItems = (rootData || [])
      .filter(
        (item) =>
          item.name &&
          !item.name.startsWith('.') &&
          (item.id || item.metadata) &&
          prefixes.some((prefix) => item.name.startsWith(prefix))
      )
      .map((item) => ({
        id: item.id || item.name,
        name: item.name,
        label: formatDocumentLabel(item.name),
        path: item.name,
        size: item.metadata?.size ?? null,
        mimeType: item.metadata?.mimetype ?? '',
        createdAt: item.created_at || item.updated_at || null,
      }));
  }

  const results = [...folderResults, { folder: '', items: rootItems, error: null }];
  const firstError = folderResults.find((res) => res.error)?.error || null;
  const byPath = new Map();

  results.forEach((res) => {
    res.items.forEach((item) => {
      if (!byPath.has(item.path)) {
        byPath.set(item.path, item);
      }
    });
  });

  normalizedStored.forEach((item) => {
    if (!byPath.has(item.path)) {
      byPath.set(item.path, item);
    } else {
      const existing = byPath.get(item.path);
      byPath.set(item.path, {
        ...existing,
        name: item.name || existing.name,
        type: item.type || existing.type,
        label: item.label || existing.label,
        size: existing.size ?? item.size ?? null,
        mimeType: existing.mimeType || item.mimeType || '',
        createdAt: existing.createdAt || item.createdAt || null,
      });
    }
  });

  const merged = Array.from(byPath.values());

  if (merged.length === 0 && firstError) {
    return { data: [], error: firstError };
  }

  return { data: merged, error: null };
}
