import { describe, expect, it } from 'vitest';
import {
  formatAuthError,
  getPasswordStrength,
  MAX_AVATAR_BYTES,
  normalizeUsername,
  sanitizeRedirectPath,
  validateAvatarFile,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validatePassword,
  validateUsername,
} from '@/lib/authValidation';
import { evaluateSupabaseEnv, normalizeSupabaseUrl } from '@/lib/env';

describe('authValidation helpers', () => {
  it('validates names, emails, and normalizes usernames cleanly', () => {
    expect(validateFullName('')).toBeTruthy();
    expect(validateFullName('Aarav Mehta')).toBeNull();

    expect(normalizeUsername(' Aarav Mehta! ')).toBe('aarav_mehta');
    expect(normalizeUsername('Maya.Sound-99')).toBe('mayasound99');
    expect(normalizeUsername('a'.repeat(30))).toBe('a'.repeat(24));
    expect(validateUsername('ab')).toBeTruthy();
    expect(validateUsername('bad user')).toBeTruthy();
    expect(validateUsername('aarav_mehta.99')).toBeTruthy();
    expect(validateUsername('aarav-mehta')).toBeTruthy();
    expect(validateUsername('a'.repeat(25))).toBeTruthy();
    expect(validateUsername('aarav_mehta_99')).toBeNull();
    expect(validateUsername('a'.repeat(24))).toBeNull();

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

    const emptyFile = new File([], 'empty.png', { type: 'image/png' });
    expect(validateAvatarFile(emptyFile)).toMatch(/empty/i);

    const oversized = new File(['big'], 'huge.jpg', { type: 'image/jpeg' });
    Object.defineProperty(oversized, 'size', { value: MAX_AVATAR_BYTES + 1 });
    expect(validateAvatarFile(oversized)).toMatch(/2 MB/);
  });

  it('maps Supabase auth errors to safe user-facing messages and sanitizes redirects', () => {
    expect(formatAuthError(new Error('User already registered'))).toMatch(/already exists/);
    expect(formatAuthError(new Error('Invalid login credentials'))).toMatch(
      /Invalid email address or password/
    );
    expect(formatAuthError(new Error('Email not confirmed'))).toMatch(/verify your email/);
    expect(
      formatAuthError({
        code: 'over_email_send_rate_limit',
        message: 'email rate limit exceeded',
        status: 429,
      })
    ).toMatch(/Verification email sending limit/i);
    expect(
      formatAuthError({
        code: 'over_email_send_rate_limit',
        message: 'For security purposes, you can only request this after 29 seconds.',
        status: 429,
      })
    ).toBe('Please wait 29 seconds before requesting another verification email.');
    expect(
      formatAuthError({
        status: 429,
        message: 'Too many requests',
      })
    ).toBe('Too many attempts. Please wait a moment and try again.');
    expect(formatAuthError('otp_expired')).toMatch(/expired/i);
    expect(formatAuthError('session_not_found')).toMatch(/sign in again/i);

    expect(sanitizeRedirectPath('/playlists/123?sort=title')).toBe('/playlists/123?sort=title');
    expect(sanitizeRedirectPath('/dashboard?from=e2e#queue')).toBe('/dashboard?from=e2e#queue');
    expect(sanitizeRedirectPath('https://evil.example/phish')).toBe('/home');
    expect(sanitizeRedirectPath('//evil.example')).toBe('/home');
    expect(sanitizeRedirectPath(null)).toBe('/home');
  });

  it('distinguishes localhost Demo Mode from unconfigured production deployments', () => {
    const localDemo = evaluateSupabaseEnv({
      supabaseUrl: '',
      supabaseAnonKey: '',
      isProd: true,
      hostname: '127.0.0.1',
    });
    expect(localDemo.isSupabaseConfigured).toBe(false);
    expect(localDemo.allowDemoMode).toBe(true);
    expect(localDemo.isProductionMissingSupabase).toBe(false);
    expect(localDemo.configError).toBeNull();

    const prodMissing = evaluateSupabaseEnv({
      supabaseUrl: '',
      supabaseAnonKey: '',
      isProd: true,
      hostname: 'cadence-chi-cyan.vercel.app',
    });
    expect(prodMissing.isSupabaseConfigured).toBe(false);
    expect(prodMissing.allowDemoMode).toBe(false);
    expect(prodMissing.isProductionMissingSupabase).toBe(true);
    expect(prodMissing.configError).toMatch(/not configured/i);

    const badUrl = evaluateSupabaseEnv({
      supabaseUrl: 'http://not-https.example.com',
      supabaseAnonKey: 'anon-key-123',
      isProd: true,
      hostname: 'cadence-chi-cyan.vercel.app',
    });
    expect(badUrl.isSupabaseConfigured).toBe(false);
    expect(badUrl.configError).toMatch(/VITE_SUPABASE_URL is invalid/);

    const validProd = evaluateSupabaseEnv({
      supabaseUrl: 'https://demo-ref.supabase.co',
      supabaseAnonKey: 'sb_publishable_demo_key',
      isProd: true,
      hostname: 'cadence-chi-cyan.vercel.app',
    });
    expect(validProd.isSupabaseConfigured).toBe(true);
    expect(validProd.isProductionMissingSupabase).toBe(false);
    expect(validProd.configError).toBeNull();

    expect(normalizeSupabaseUrl('https://demo-ref.supabase.co/rest/v1/')).toBe(
      'https://demo-ref.supabase.co'
    );
  });
});
