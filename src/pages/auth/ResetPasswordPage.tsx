import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff, Lock } from 'lucide-react';
import { AuthCardLayout } from '@/components/auth/AuthCardLayout';
import { Button, LinkButton } from '@/components/common/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/context/AuthContext';
import { formatAuthError, validateConfirmPassword, validatePassword } from '@/lib/authValidation';
import { isBackendConfigured } from '@/lib/env';

function readRecoveryUrlError(searchParams: URLSearchParams): string | null {
  const hashRaw = typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '';
  const hashParams = new URLSearchParams(hashRaw);
  const errorCode = hashParams.get('error_code') || searchParams.get('error_code');
  const errorDesc = hashParams.get('error_description') || searchParams.get('error_description');
  const errorName = hashParams.get('error') || searchParams.get('error');

  if (!errorCode && !errorDesc && !errorName) return null;
  return formatAuthError(
    errorDesc || errorCode || errorName || 'expired',
    'This password recovery link is invalid or has expired. Please request a fresh link.'
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { authStatus, passwordRecoveryPending, updatePassword, signOut } = useAuth();

  const urlRecoveryError = useMemo(() => readRecoveryUrlError(searchParams), [searchParams]);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const resetToken = searchParams.get('token')?.trim() ?? '';
  const hasBackendResetToken = isBackendConfigured && resetToken.length > 0 && !urlRecoveryError;
  const canReset = authStatus === 'authenticated' || passwordRecoveryPending || hasBackendResetToken;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setServerError(null);

    const errors: Record<string, string> = {};
    const passErr = validatePassword(password);
    const confirmErr = validateConfirmPassword(password, confirmPassword);
    if (passErr) errors.password = passErr;
    if (confirmErr) errors.confirmPassword = confirmErr;
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await updatePassword(password);
      setDone(true);
      await signOut().catch(() => {});
      setTimeout(() => {
        navigate('/login', { replace: true });
      }, 1500);
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCardLayout
      badge="Set New Password"
      badgeVariant="violet"
      title="Choose a new password"
      subtitle="Enter a strong new password to secure your Cadence account."
      asideHeading="Fresh credentials, seamless sync."
      asideCopy="Once updated, you will be redirected back to log in with your new password."
      footer={
        <Link
          to="/login"
          className="font-semibold text-[var(--cadence-accent-primary)] hover:underline"
        >
          Return to log in
        </Link>
      }
    >
      {serverError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] p-3.5 text-xs text-[var(--cadence-text)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-[var(--cadence-error)] mt-0.5" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      {done ? (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-success-border)] bg-[var(--cadence-success-bg)] p-4 text-xs text-[var(--cadence-text)]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--cadence-success)] mt-0.5" aria-hidden="true" />
            <span>Password updated! Redirecting you to the login screen...</span>
          </div>
          <LinkButton to="/login" variant="primary" size="md" className="w-full">
            Continue to Log In
          </LinkButton>
        </div>
      ) : !canReset ? (
        <div className="space-y-4">
          <div
            role="alert"
            className="rounded-2xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-muted)] p-4 text-xs leading-relaxed text-[var(--cadence-text-secondary)]"
          >
            {urlRecoveryError
              ? urlRecoveryError
              : authStatus === 'loading'
                ? 'Verifying recovery link...'
                : 'Open this page from a valid Supabase password recovery link sent to your email, or request a fresh reset email below.'}
          </div>
          <LinkButton to="/forgot-password" variant="secondary" size="md" className="w-full">
            Request Password Reset Link
          </LinkButton>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            label="New password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters with letters & numbers"
            leftIcon={<Lock className="h-4 w-4" />}
            error={fieldErrors.password}
            required
            rightSlot={
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            }
          />

          <Input
            label="Confirm new password"
            type={showConfirm ? 'text' : 'password'}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your new password"
            leftIcon={<Lock className="h-4 w-4" />}
            error={fieldErrors.confirmPassword}
            required
            rightSlot={
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
              >
                {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            }
          />

          <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
            {submitting ? 'Updating Password...' : 'Update Password'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </form>
      )}
    </AuthCardLayout>
  );
}
