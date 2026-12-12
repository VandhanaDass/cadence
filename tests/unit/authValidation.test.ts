import { describe, expect, it } from 'vitest';
import {
  formatAuthError,
  getPasswordStrength,
  MAX_AVATAR_BYTES,
  normalizeUsername,
  validateAvatarFile,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validatePassword,
  validateUsername,
} from '@/lib/authValidation';

describe('authValidation helpers', () => {
  it('validates names, emails, and normalizes usernames cleanly', () => {
    expect(validateFullName('')).toBeTruthy();
    expect(validateFullName('Aarav Mehta')).toBeNull();

    expect(normalizeUsername(' Aarav Mehta! ')).toBe('aarav_mehta');
    expect(validateUsername('ab')).toBeTruthy();
    expect(validateUsername('bad user')).toBeTruthy();
    expect(validateUsername('aarav_mehta.99')).toBeNull();

    expect(validateEmail('not-an-email')).toBeTruthy();
    expect(validateEmail('listener@cadence.app')).toBeNull();
  });

  it('enforces strong password rules and password confirmation matching', () => {
    expect(validatePassword('short1')).toBeTruthy();
    expect(validatePassword('onlyletters')).toBeTruthy();
    expect(validatePassword('Cadence123')).toBeNull();

    expect(getPasswordStrength('abc').label).toBe('Too weak');
    expect(getPasswordStrength('Cadence123!').label).toBe('Strong');

    expect(validateConfirmPassword('Cadence123', 'Different1')).toBeTruthy();
    expect(validateConfirmPassword('Cadence123', 'Cadence123')).toBeNull();
  });

  it('validates avatar MIME types and file size limit', () => {
    const validFile = new File(['ok'], 'avatar.png', { type: 'image/png' });
    Object.defineProperty(validFile, 'size', { value: 500_000 });
    expect(validateAvatarFile(validFile)).toBeNull();

    const wrongType = new File(['bad'], 'doc.pdf', { type: 'application/pdf' });
    expect(validateAvatarFile(wrongType)).toMatch(/PNG, JPG, WebP, or GIF/);

    const oversized = new File(['big'], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(oversized, 'size', { value: MAX_AVATAR_BYTES + 1 });
    expect(validateAvatarFile(oversized)).toMatch(/2 MB/);
  });

  it('maps Supabase auth errors to safe user-facing messages', () => {
    expect(formatAuthError(new Error('User already registered'))).toMatch(/already exists/);
    expect(formatAuthError(new Error('Invalid login credentials'))).toMatch(
      /Invalid email address or password/
    );
    expect(formatAuthError(new Error('Email not confirmed'))).toMatch(/verify your email/);
  });
});
