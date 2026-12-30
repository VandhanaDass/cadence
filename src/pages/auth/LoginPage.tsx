import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { AuthCardLayout } from '@/components/auth/AuthCardLayout';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/context/AuthContext';
import { sanitizeRedirectPath, validateEmail } from '@/lib/authValidation';

export function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { signIn, resendConfirmationEmail, clearSignedOutExplicitly } = useAuth();

  useEffect(() => {
    clearSignedOutExplicitly?.();
  }, [clearSignedOutExplicitly]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const redirectTo = sanitizeRedirectPath(searchParams.get('redirect'), '/dashboard');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg(null);
    setResendMsg(null);

    const errors: Record<string, string> = {};
    const emailErr = validateEmail(email);
    if (emailErr) errors.email = emailErr;
    if (!password) errors.password = 'Please enter your password.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await signIn(email, password, rememberSession);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendVerification() {
    if (resending || !email.trim()) return;
    setResending(true);
    setResendMsg(null);
    try {
      await resendConfirmationEmail(email);
      setResendMsg('Verification email sent. Check your inbox and spam folder.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthCardLayout
      badge="Member Login"
      badgeVariant="violet"
      title="Log in to your account"
      subtitle="Welcome back to Cadence. Pick up where your rooms and playlists left off."
      asideHeading="Welcome back to the room."
      asideCopy="Sync music with friends, react together in real time, and pick up your playlists across every session."
      asideBullets={[
        'Persistent Supabase session continuity',
        'Private invite-code room access',
        'Protected playlists, favourites & settings',
      ]}
      footer={
        <>
          New to Cadence?{' '}
          <Link
            to="/signup"
            className="font-semibold text-[var(--cadence-accent-primary)] hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      {errorMsg && (
        <div
          role="alert"
          className="mb-4 space-y-2 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] p-3.5 text-xs text-[var(--cadence-text)]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-[var(--cadence-error)] mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          {errorMsg.toLowerCase().includes('verify your email') && email.trim() && (
            <button
              type="button"
              disabled={resending}
              onClick={() => void handleResendVerification()}
              className="ml-6 text-xs font-semibold text-[var(--cadence-accent-primary)] hover:underline disabled:opacity-50 cursor-pointer"
            >
              {resending ? 'Sending verification link...' : 'Resend verification email'}
            </button>
          )}
        </div>
      )}

      {resendMsg && (
        <div className="mb-4 rounded-2xl border border-[var(--cadence-success-border)] bg-[var(--cadence-success-bg)] p-3.5 text-xs text-[var(--cadence-text)]">
          {resendMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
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
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Password
            </span>
            <Link
              to="/forgot-password"
              className="text-xs font-semibold text-[var(--cadence-accent-primary)] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <Input
            aria-label="Password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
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
        </div>

        <label className="flex items-center gap-2.5 text-xs text-[var(--cadence-text-secondary)] cursor-pointer">
          <input
            type="checkbox"
            checked={rememberSession}
            onChange={(e) => setRememberSession(e.target.checked)}
            className="h-4 w-4 rounded border-[var(--cadence-border-strong)] accent-pink-500 cursor-pointer"
          />
          <span>Keep me signed in on this device (Supabase session persistence)</span>
        </label>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          loading={submitting}
          className="w-full mt-2"
        >
          {submitting ? 'Signing In...' : 'Log In'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
    </AuthCardLayout>
  );
}
