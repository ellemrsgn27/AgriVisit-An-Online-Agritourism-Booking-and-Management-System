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
    upsert: false,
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
  return uploadToBucket({
    bucket: FARM_DOCUMENTS_BUCKET,
    file,
    folder: ownerOrFarmFolder,
    prefix: docType,
    validator: validateDocumentFile,
  });
}

export async function createDocumentSignedUrl(path, expiresInSeconds = 300, options = {}) {
  if (!path) {
    return { data: null, error: new Error('Missing document path.') };
  }

  const { data, error } = await supabase.storage
    .from(FARM_DOCUMENTS_BUCKET)
    .createSignedUrl(path, expiresInSeconds, options);

  if (error) {
    return { data: null, error };
  }

  return {
    data: { signedUrl: data?.signedUrl || '' },
    error: null,
  };
}

function formatDocumentLabel(fileName = '') {
  const lower = String(fileName).toLowerCase();
  if (lower.startsWith('business-permit')) return 'Business permit';
  if (lower.startsWith('owner-id')) return 'Owner identification';
  return 'Verification document';
}

export async function listSubmittedFarmDocuments({ ownerId, farmId } = {}) {
  const candidateFolders = Array.from(
    new Set(
      [
        ownerId ? String(ownerId) : null,
        ownerId && farmId ? `${ownerId}/${farmId}` : null,
        farmId ? String(farmId) : null,
      ].filter(Boolean)
    )
  );

  if (candidateFolders.length === 0) {
    return { data: [], error: null };
  }

  const results = await Promise.all(
    candidateFolders.map(async (folder) => {
      const { data, error } = await supabase.storage.from(FARM_DOCUMENTS_BUCKET).list(folder, {
        limit: 50,
        sortBy: { column: 'created_at', order: 'desc' },
      });

      if (error) {
        return { folder, items: [], error };
      }

      const files = (data || [])
        .filter((item) => item.id && item.name && !item.name.startsWith('.'))
        .map((item) => ({
          id: item.id,
          name: item.name,
          label: formatDocumentLabel(item.name),
          path: `${folder}/${item.name}`,
          size: item.metadata?.size ?? null,
          mimeType: item.metadata?.mimetype ?? '',
          createdAt: item.created_at || item.updated_at || null,
        }));

      return { folder, items: files, error: null };
    })
  );

  const firstError = results.find((res) => res.error)?.error || null;
  const seenPaths = new Set();
  const merged = [];

  results.forEach((res) => {
    res.items.forEach((item) => {
      if (!seenPaths.has(item.path)) {
        seenPaths.add(item.path);
        merged.push(item);
      }
    });
  });

  if (merged.length === 0 && firstError) {
    return { data: [], error: firstError };
  }

  return { data: merged, error: null };
}
