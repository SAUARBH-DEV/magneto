export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

export function formatFileSize(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Centralized image validation for Motor Photo, Nameplate Photo, and QR Image uploads.
 * Enforces JPG, JPEG, PNG, and WEBP up to 10 MB.
 */
export function validateImageFile(file, { maxSizeBytes = MAX_IMAGE_SIZE_BYTES } = {}) {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }

  const name = String(file.name || '').toLowerCase();
  const type = String(file.type || '').toLowerCase();
  const isHeicOrHeif =
    name.endsWith('.heic') ||
    name.endsWith('.heif') ||
    type.includes('heic') ||
    type.includes('heif');

  if (isHeicOrHeif) {
    return {
      valid: false,
      error: 'HEIC/HEIF images are not supported. Please capture or upload a JPG, JPEG, PNG, or WEBP image.',
    };
  }

  const hasAllowedExt = ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext));
  const hasAllowedMime = ALLOWED_MIME_TYPES.has(type);

  if (!hasAllowedMime && !hasAllowedExt) {
    return {
      valid: false,
      error: 'Unsupported file format. Please upload a JPG, JPEG, PNG, or WEBP image.',
    };
  }

  if (file.size === 0) {
    return {
      valid: false,
      error: 'The selected image file is empty (0 bytes).',
    };
  }

  if (file.size > maxSizeBytes) {
    return {
      valid: false,
      error: `Image exceeds the ${formatFileSize(maxSizeBytes)} limit (selected: ${formatFileSize(file.size)}).`,
    };
  }

  return { valid: true, error: '' };
}
