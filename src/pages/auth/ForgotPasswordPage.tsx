import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { AuthCardLayout } from '@/components/auth/AuthCardLayout';
import { Button } from '@/components/common/Button';
import { Input } from '@/components/ui/Input';
import { useAuth } from '@/context/AuthContext';
import { validateEmail } from '@/lib/authValidation';

export function ForgotPasswordPage() {
  const { resetPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setEmailError(null);
    setServerError(null);
    setSuccessMsg(null);

    const err = validateEmail(email);
    if (err) {
      setEmailError(err);
      return;
    }

    setSubmitting(true);
    try {
      await resetPassword(email);
      setSuccessMsg(
        'If an account matches that email, password reset instructions have been sent. Open the link in your inbox to set a new password.'
      );
    } catch (error) {
      setServerError(error instanceof Error ? error.message : 'Unable to send recovery email.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthCardLayout
      badge="Password Recovery"
      badgeVariant="amber"
      title="Forgot your password?"
      subtitle="Enter your account email and we will send a secure reset link."
      asideHeading="Recover your Cadence access."
      asideCopy="Password recovery links redirect securely to /reset-password using your configured Supabase Auth redirect URLs."
      asideBullets={[
        'No password ever leaves Supabase Auth',
        'Time-limited recovery token link',
        'Returns safely to login after updating',
      ]}
      footer={
        <Link
          to="/login"
          className="inline-flex items-center gap-1.5 font-semibold text-[var(--cadence-accent-primary)] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to log in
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

      {successMsg && (
        <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-success-border)] bg-[var(--cadence-success-bg)] p-3.5 text-xs text-[var(--cadence-text)]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--cadence-success)] mt-0.5" aria-hidden="true" />
          <span>{successMsg}</span>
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
          error={emailError ?? undefined}
          required
        />

        <Button type="submit" variant="primary" size="lg" loading={submitting} className="w-full">
          {submitting ? 'Sending Link...' : 'Send Reset Link'}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
    </AuthCardLayout>
  );
}
