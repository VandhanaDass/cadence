import { AppError, BadRequestError, ServiceUnavailableError } from '../utils/errors.js';
import { generateUuid } from '../utils/crypto.js';
import {
  getStorageProvider,
  SUPPORTED_IMAGE_MIMES,
  type StorageBucket,
  type SupportedImageMime,
} from './storageService.js';

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export type ImageUploadKind = 'avatar' | 'playlist-cover';

interface UploadKindConfig {
  bucket: StorageBucket;
  filenamePrefix: string;
}

const UPLOAD_KIND_CONFIG: Record<ImageUploadKind, UploadKindConfig> = {
  avatar: { bucket: 'avatars', filenamePrefix: 'avatar' },
  'playlist-cover': { bucket: 'playlist-covers', filenamePrefix: 'cover' },
};

const EXTENSION_BY_MIME: Record<SupportedImageMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const USER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export function normalizeImageContentType(header: string | undefined): string {
  const [raw] = (header ?? '').split(';');
  return (raw ?? '').trim().toLowerCase();
}

export function isSupportedImageMime(value: string): value is SupportedImageMime {
  return (SUPPORTED_IMAGE_MIMES as readonly string[]).includes(value);
}

export function detectImageMime(bytes: Uint8Array): SupportedImageMime | null {
  const b = bytes;

  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    return 'image/png';
  }

  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return 'image/jpeg';
  }

  if (
    b.length >= 6 &&
    b[0] === 0x47 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) &&
    b[5] === 0x61
  ) {
    return 'image/gif';
  }

  if (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

function isEmptyBody(body: unknown): boolean {
  if (body === undefined || body === null) return true;
  if (Buffer.isBuffer(body)) return body.length === 0;
  if (typeof body === 'object' && !ArrayBuffer.isView(body)) {
    return Object.keys(body as Record<string, unknown>).length === 0;
  }
  return false;
}

export interface ValidatedImageUpload {
  mime: SupportedImageMime;
  bytes: Buffer;
}

export function validateImageUpload(
  contentTypeHeader: string | undefined,
  body: unknown
): ValidatedImageUpload {
  const declaredMime = normalizeImageContentType(contentTypeHeader);
  if (!isSupportedImageMime(declaredMime)) {
    throw new BadRequestError(
      'Unsupported image type. Allowed: image/png, image/jpeg, image/webp, image/gif.',
      'invalid_file_type'
    );
  }

  if (isEmptyBody(body)) {
    throw new BadRequestError('Image file is empty.', 'invalid_file_size');
  }
  if (!Buffer.isBuffer(body)) {
    throw new BadRequestError(
      'Upload the image as a raw binary request body.',
      'invalid_file_body'
    );
  }
  if (body.length > MAX_UPLOAD_BYTES) {
    throw new AppError(413, 'file_too_large', 'Image must be 2 MB or smaller.');
  }

  const detectedMime = detectImageMime(body);
  if (!detectedMime) {
    throw new BadRequestError(
      'File content is not a supported PNG, JPEG, WebP, or GIF image.',
      'invalid_file_signature'
    );
  }
  if (detectedMime !== declaredMime) {
    throw new BadRequestError(
      'Image content does not match the declared Content-Type.',
      'file_type_mismatch'
    );
  }

  return { mime: detectedMime, bytes: body };
}

export function buildUploadObjectPath(
  userId: string,
  kind: ImageUploadKind,
  mime: SupportedImageMime
): { bucket: StorageBucket; objectPath: string } {
  if (!USER_ID_PATTERN.test(userId)) {
    throw new BadRequestError('Invalid authenticated user identifier for upload.', 'invalid_user_id');
  }
  const { bucket, filenamePrefix } = UPLOAD_KIND_CONFIG[kind];
  const extension = EXTENSION_BY_MIME[mime];
  return {
    bucket,
    objectPath: `${userId}/${filenamePrefix}-${generateUuid()}.${extension}`,
  };
}

export interface ImageUploadRequest {
  userId: string;
  kind: ImageUploadKind;
  contentTypeHeader: string | undefined;
  body: unknown;
}

export async function storeImageUpload(input: ImageUploadRequest): Promise<string> {
  const { mime, bytes } = validateImageUpload(input.contentTypeHeader, input.body);
  const { bucket, objectPath } = buildUploadObjectPath(input.userId, input.kind, mime);

  const provider = getStorageProvider();
  if (!provider) {
    throw new ServiceUnavailableError(
      'Object storage credentials are not configured on this server.',
      'storage_not_configured'
    );
  }

  let publicUrl: string;
  try {
    const result = await provider.uploadObject({
      bucket,
      objectPath,
      contentType: mime,
      body: bytes,
    });
    publicUrl = result.publicUrl;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(
      502,
      'storage_provider_error',
      'Image storage is temporarily unavailable. Please try again.'
    );
  }

  if (typeof publicUrl !== 'string' || publicUrl.length === 0) {
    throw new AppError(
      502,
      'storage_provider_error',
      'Image storage is temporarily unavailable. Please try again.'
    );
  }
  return publicUrl;
}
