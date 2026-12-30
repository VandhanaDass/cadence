export const USERNAME_REGEX = /^[a-z0-9_]{3,24}$/;
const USERNAME_MAX_LENGTH = 24;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MUSIC_INTEREST_GENRES = [
  'Pop',
  'Hip-hop',
  'R&B',
  'Rock',
  'Indie',
  'Electronic',
  'Classical',
  'Jazz',
  'Lo-fi',
  'Tamil',
  'World & Regional',
] as const;

export const ALLOWED_AVATAR_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB

export function normalizeUsername(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, USERNAME_MAX_LENGTH);
}

export function validateFullName(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Full name is required.';
  if (trimmed.length < 2) return 'Full name must be at least 2 characters.';
  if (trimmed.length > 80) return 'Full name must be 80 characters or fewer.';
  return null;
}

export function validateUsername(username: string): string | null {
  const clean = username.trim().toLowerCase();
  if (!clean) return 'Username is required.';
  if (!USERNAME_REGEX.test(clean)) {
    return 'Username must be 3-24 lowercase letters, numbers, or underscores.';
  }
  return null;
}

export function validateEmail(email: string): string | null {
  const clean = email.trim();
  if (!clean) return 'Email address is required.';
  if (!EMAIL_REGEX.test(clean)) return 'Enter a valid email address.';
  return null;
}

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Fair' | 'Good' | 'Strong';
}

export function getPasswordStrength(password: string): PasswordStrength {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  if (score <= 1) return { score: score as 0 | 1, label: 'Too weak' };
  if (score === 2) return { score: 2, label: 'Fair' };
  if (score === 3) return { score: 3, label: 'Good' };
  return { score: 4, label: 'Strong' };
}

export function validatePassword(password: string): string | null {
  if (!password) return 'Password is required.';
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

export function validateConfirmPassword(password: string, confirm: string): string | null {
  if (!confirm) return 'Please confirm your password.';
  if (password !== confirm) return 'Passwords do not match.';
  return null;
}

export function validateAvatarFile(file: File): string | null {
  if (!ALLOWED_AVATAR_MIME_TYPES.includes(file.type as (typeof ALLOWED_AVATAR_MIME_TYPES)[number])) {
    return 'Please select a PNG, JPG, WebP, or GIF image.';
  }
  if (file.size <= 0) {
    return 'Image file is empty.';
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return 'Avatar image must be 2 MB or smaller.';
  }
  return null;
}

export function formatAuthError(error: unknown, fallback = 'Authentication request failed.'): string {
  const errObj =
    typeof error === 'object' && error !== null
      ? (error as { message?: unknown; code?: unknown; status?: unknown })
      : null;
  const raw =
    error instanceof Error
      ? error.message
      : typeof errObj?.message === 'string'
        ? errObj.message
        : String(error ?? '');
  const code = typeof errObj?.code === 'string' ? errObj.code.toLowerCase() : '';
  const status = typeof errObj?.status === 'number' ? errObj.status : null;
  const lower = raw.toLowerCase();

  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'An account with this email address already exists. Try logging in instead.';
  }
  if (lower.includes('invalid login credentials')) {
    return 'Invalid email address or password.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Please verify your email address from your inbox before signing in.';
  }
  const securityWaitMatch = raw.match(/only request this after\s+(\d+)\s+second/i);
  if (securityWaitMatch) {
    const secs = Number(securityWaitMatch[1]);
    return Number.isFinite(secs) && secs > 0
      ? `Please wait ${secs} second${secs === 1 ? '' : 's'} before requesting another verification email.`
      : 'Please wait a moment before requesting another verification email.';
  }
  if (
    code === 'over_email_send_rate_limit' ||
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('email rate limit exceeded')
  ) {
    return 'Verification email sending limit is temporarily reached. Please wait a bit before signing up again, or ask the site owner to verify SMTP email configuration.';
  }
  if (status === 429 || lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password does not meet security requirements (minimum 8 characters with letters and numbers).';
  }
  if (lower.includes('duplicate key') || lower.includes('profiles_username')) {
    return 'That username is already taken. Please pick another one.';
  }
  if (lower.includes('otp_expired') || lower.includes('token has expired') || lower.includes('expired')) {
    return 'This verification or password reset link has expired. Please request a fresh link.';
  }
  if (lower.includes('session_not_found') || lower.includes('refresh_token_not_found')) {
    return 'Your session has expired. Please sign in again.';
  }

  return raw || fallback;
}

/**
 * Prevents open-redirect vulnerabilities on ?redirect= login parameters by
 * allowing only same-origin relative application paths.
 */
export function sanitizeRedirectPath(
  rawPath: string | null | undefined,
  fallback = '/home'
): string {
  if (!rawPath) return fallback;
  const trimmed = rawPath.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return fallback;
  }
  return trimmed;
}
