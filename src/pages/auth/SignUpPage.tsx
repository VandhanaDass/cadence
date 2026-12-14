import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, AtSign, CheckCircle2, Eye, EyeOff, Lock, Mail, User } from 'lucide-react';
import { AuthCardLayout } from '@/components/auth/AuthCardLayout';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/context/AuthContext';
import {
  getPasswordStrength,
  normalizeUsername,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validatePassword,
  validateUsername,
} from '@/lib/authValidation';

export function SignUpPage() {
  const navigate = useNavigate();
  const { signUp, resendConfirmationEmail } = useAuth();

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [usernameEdited, setUsernameEdited] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [pendingConfirmEmail, setPendingConfirmEmail] = useState<string | null>(null);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const hasResendCooldown = resendCooldownSec > 0;

  useEffect(() => {
    if (!hasResendCooldown) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hasResendCooldown]);

  const isDuplicatePendingSignup = Boolean(
    pendingConfirmEmail && email.trim().toLowerCase() === pendingConfirmEmail.toLowerCase()
  );

  const strength = getPasswordStrength(password);

  function handleNameChange(value: string) {
    setFullName(value);
    if (!usernameEdited) {
      setUsername(normalizeUsername(value).slice(0, 24));
    }
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    const nameErr = validateFullName(fullName);
    const userErr = validateUsername(username);
    const emailErr = validateEmail(email);
    const passErr = validatePassword(password);
    const confirmErr = validateConfirmPassword(password, confirmPassword);

    if (nameErr) errors.fullName = nameErr;
    if (userErr) errors.username = userErr;
    if (emailErr) errors.email = emailErr;
    if (passErr) errors.password = passErr;
    if (confirmErr) errors.confirmPassword = confirmErr;
    if (!acceptedTerms) errors.terms = 'Please accept the Terms of Service and Privacy Policy.';

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || isDuplicatePendingSignup) return;
    setServerError(null);
    setSuccessMsg(null);

    if (!validateForm()) return;

    setSubmitting(true);
    try {
      const res = await signUp({
        fullName,
        username,
        email,
        password,
      });

      if (res.needsEmailConfirm) {
        setPendingConfirmEmail(email.trim());
        setResendCooldownSec(60);
        setSuccessMsg(
          'Account created! Check your email inbox to confirm your address, then sign in to finish onboarding.'
        );
      } else {
        navigate('/onboarding', { replace: true });
      }
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendEmail() {
    if (!pendingConfirmEmail || resending || resendCooldownSec > 0) return;
    setResending(true);
    setServerError(null);
    try {
      await resendConfirmationEmail(pendingConfirmEmail);
      setResendCooldownSec(60);
      setSuccessMsg(
        `Confirmation link re-sent to ${pendingConfirmEmail}. Please check your inbox and spam folder.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to resend confirmation email.';
      const waitMatch = msg.match(/wait\s+(\d+)\s+second/i);
      if (waitMatch) {
        const secs = Number(waitMatch[1]);
        if (Number.isFinite(secs) && secs > 0) {
          setResendCooldownSec(Math.min(60, secs));
        }
      }
      setServerError(msg);
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthCardLayout
      badge="Create Account"
      badgeVariant="cyan"
      title="Get started for free"
      subtitle="Create your Cadence profile to join listening rooms and watch parties."
      asideHeading="Your music. Your people. Your moments."
      asideCopy="Build collaborative listening habits, curate playlists, and enjoy music-reactive virtual rooms in real time."
      asideBullets={[
        'Host-controlled synchronized playback',
        'Private invite-code rooms, links & live chat',
        'Customizable music interests & privacy controls',
      ]}
      footer={
        <>
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-[var(--cadence-accent-primary)] hover:underline"
          >
            Log in
          </Link>
        </>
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

      {successMsg && (
        <div className="mb-4 space-y-2 rounded-2xl border border-[var(--cadence-success-border)] bg-[var(--cadence-success-bg)] p-3.5 text-xs text-[var(--cadence-text)]">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--cadence-success)] mt-0.5" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
          {pendingConfirmEmail && (
            <div className="ml-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={resending || resendCooldownSec > 0}
                onClick={() => void handleResendEmail()}
                className="text-xs font-semibold text-[var(--cadence-accent-primary)] hover:underline disabled:opacity-50 disabled:no-underline cursor-pointer"
              >
                {resending
                  ? 'Sending...'
                  : resendCooldownSec > 0
                    ? `Resend confirmation email (${resendCooldownSec}s)`
                    : 'Resend confirmation email'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPendingConfirmEmail(null);
                  setResendCooldownSec(0);
                  setSuccessMsg(null);
                }}
                className="text-xs font-medium text-[var(--cadence-text-muted)] hover:underline cursor-pointer"
              >
                Use different email
              </button>
              <Link
                to="/login"
                className="text-xs font-semibold text-[var(--cadence-text-secondary)] hover:underline"
              >
                Go to Log in
              </Link>
            </div>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Full name"
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="Aarav Mehta"
            leftIcon={<User className="h-4 w-4" />}
            error={fieldErrors.fullName}
            required
          />

          <Input
            label="Username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => {
              setUsernameEdited(true);
              setUsername(normalizeUsername(e.target.value));
            }}
            placeholder="aarav_mehta"
            leftIcon={<AtSign className="h-4 w-4" />}
            hint="3–32 lowercase chars (a-z, 0-9, ., _, -)"
            error={fieldErrors.username}
            required
          />
        </div>

        <Input
          label="Email address"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          leftIcon={<Mail className="h-4 w-4" />}
          error={fieldErrors.email}
          required
        />

        <div className="space-y-1.5">
          <Input
            label="Password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters with letters & numbers"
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
          {password && (
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex flex-1 gap-1.5" aria-hidden="true">
                {[1, 2, 3, 4].map((step) => (
                  <span
                    key={step}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      strength.score >= step
                        ? strength.score >= 3
                          ? 'bg-emerald-500'
                          : strength.score === 2
                            ? 'bg-amber-500'
                            : 'bg-rose-500'
                        : 'bg-[var(--cadence-surface-muted)]'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[11px] font-medium text-[var(--cadence-text-muted)]">
                Strength: {strength.label}
              </span>
            </div>
          )}
        </div>

        <Input
          label="Confirm password"
          type={showConfirm ? 'text' : 'password'}
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Re-enter your password"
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

        <div className="space-y-1">
          <label className="flex items-start gap-2.5 text-xs text-[var(--cadence-text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              aria-invalid={fieldErrors.terms ? true : undefined}
              className="mt-0.5 h-4 w-4 rounded border-[var(--cadence-border-strong)] accent-pink-500 cursor-pointer"
            />
            <span>
              I agree to the Cadence Terms of Service and Privacy Policy, and confirm I am solely
              responsible for lawful music and room use.
            </span>
          </label>
          {fieldErrors.terms && (
            <p role="alert" className="text-xs font-medium text-[var(--cadence-error)]">
              {fieldErrors.terms}
            </p>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={submitting}
          disabled={isDuplicatePendingSignup}
          className="w-full mt-2"
        >
          {submitting
            ? 'Creating Account...'
            : isDuplicatePendingSignup
              ? 'Confirmation Email Sent'
              : 'Create Account'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
    </AuthCardLayout>
  );
}
