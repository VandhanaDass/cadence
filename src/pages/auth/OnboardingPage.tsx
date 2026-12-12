import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  AtSign,
  Check,
  CheckCircle2,
  ImagePlus,
  Music2,
  Shield,
  Sparkles,
  User,
} from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Avatar } from '@/components/ui/Avatar';
import { Input, Textarea } from '@/components/ui/Input';
import { Switch } from '@/components/ui/Switch';
import { PageTransition } from '@/components/motion/MotionPrimitives';
import { useAuth } from '@/context/AuthContext';
import { isSupabaseConfigured } from '@/lib/env';
import {
  MUSIC_INTEREST_GENRES,
  normalizeUsername,
  validateFullName,
  validateUsername,
} from '@/lib/authValidation';
import { uploadUserAvatar } from '@/services/avatarStorage';

const TOTAL_STEPS = 5;

const STEP_LABELS = [
  'Welcome',
  'Profile',
  'Interests',
  'Privacy',
  'Complete',
] as const;

export function OnboardingPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { profile, settings, completeOnboarding, checkUsernameAvailable } = useAuth();

  const [step, setStep] = useState(1);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [favoriteGenres, setFavoriteGenres] = useState<string[]>(profile.favoriteGenres);

  const [showListeningActivity, setShowListeningActivity] = useState(
    settings.showListeningActivity
  );
  const [allowFriendRequests, setAllowFriendRequests] = useState(
    settings.allowFriendRequests
  );
  const [allowRoomInvites, setAllowRoomInvites] = useState(settings.allowRoomInvites);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const initials = (displayName || username || 'CD')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  function toggleGenre(genre: string) {
    setFavoriteGenres((prev) =>
      prev.includes(genre) ? prev.filter((item) => item !== genre) : [...prev, genre]
    );
  }

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingAvatar(true);
    try {
      const result = await uploadUserAvatar(profile.id, file);
      setAvatarUrl(result.avatarUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload avatar image.');
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleNextFromProfile() {
    setErrorMsg(null);
    const nameErr = validateFullName(displayName);
    if (nameErr) {
      setErrorMsg(nameErr);
      return;
    }
    const cleanUser = normalizeUsername(username);
    const userErr = validateUsername(cleanUser);
    if (userErr) {
      setErrorMsg(userErr);
      return;
    }
    const available = await checkUsernameAvailable(cleanUser);
    if (!available) {
      setErrorMsg('That username is already taken. Please pick another handle.');
      return;
    }
    setUsername(cleanUser);
    setStep(3);
  }

  async function handleFinish(skipped = false) {
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await completeOnboarding({
        displayName,
        username,
        avatarUrl,
        bio,
        favoriteGenres: skipped ? [] : favoriteGenres,
        showListeningActivity,
        allowFriendRequests,
        allowRoomInvites,
        skipped,
      });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to finish onboarding.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageTransition className="relative mx-auto flex min-h-[calc(100vh-10rem)] max-w-4xl items-center justify-center px-4 py-10 sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-6 -z-10 h-72 w-72 -translate-x-1/2 rounded-full bg-violet-600/20 blur-[110px]"
      />

      <div className="w-full rounded-3xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface)] p-6 shadow-[var(--cadence-shadow-elevated)] sm:p-10">
        {/* Progress Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--cadence-divider)] pb-5">
          <div className="flex items-center gap-2">
            <Badge variant="violet">
              Step {step} of {TOTAL_STEPS}
            </Badge>
            <span className="text-xs font-medium text-[var(--cadence-text-muted)]">
              {STEP_LABELS[step - 1]}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleFinish(true)}
            disabled={submitting}
            className="text-xs font-semibold text-[var(--cadence-text-muted)] hover:text-[var(--cadence-text)] cursor-pointer"
          >
            Skip setup &rarr;
          </button>
        </div>

        {/* Step Indicator Bar */}
        <div
          aria-label="Onboarding progress"
          role="progressbar"
          aria-valuenow={step}
          aria-valuemin={1}
          aria-valuemax={TOTAL_STEPS}
          className="mt-4 grid grid-cols-5 gap-2"
        >
          {STEP_LABELS.map((label, idx) => {
            const active = idx + 1 <= step;
            return (
              <div key={label} className="space-y-1">
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    active ? 'bg-gradient-to-r from-violet-600 to-sky-500' : 'bg-[var(--cadence-surface-muted)]'
                  }`}
                />
                <p className="hidden text-[10px] font-medium text-[var(--cadence-text-muted)] sm:block">
                  {label}
                </p>
              </div>
            );
          })}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] p-3.5 text-xs text-[var(--cadence-text)]"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-[var(--cadence-error)] mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Step 1 — Welcome */}
        {step === 1 && (
          <div className="mt-8 space-y-6 text-center sm:py-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-gradient-to-br from-violet-600 via-indigo-600 to-sky-500 text-white shadow-[var(--cadence-shadow-glow)]">
              <Sparkles className="h-8 w-8" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-3xl font-bold text-[var(--cadence-text)] sm:text-4xl">
                Your music. Your people. Your moments.
              </h1>
              <p className="mx-auto max-w-xl text-sm leading-relaxed text-[var(--cadence-text-muted)]">
                Take a quick moment to personalize your handle, music taste, and social privacy
                settings before stepping into live listening rooms.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button variant="primary" size="lg" onClick={() => setStep(2)}>
                Set Up My Profile
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
              <Button variant="secondary" size="lg" onClick={() => void handleFinish(true)}>
                Skip for Now
              </Button>
            </div>
          </div>
        )}

        {/* Step 2 — Choose Username & Profile */}
        {step === 2 && (
          <div className="mt-7 space-y-5">
            <div>
              <h1 className="font-display text-2xl font-bold text-[var(--cadence-text)]">
                Claim your username &amp; profile
              </h1>
              <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
                Friends see your display name, handle, and avatar in listening rooms.
              </p>
            </div>

            <div className="flex flex-col gap-4 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-4">
                <Avatar initials={initials} src={avatarUrl} alt={displayName} size="lg" />
                <div>
                  <p className="text-sm font-semibold text-[var(--cadence-text)]">
                    Profile Avatar
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--cadence-text-muted)]">
                    {isSupabaseConfigured
                      ? 'PNG, JPG, WebP, or GIF up to 2 MB stored in Supabase Storage.'
                      : 'Storage bucket offline in Demo Mode — preview locally or keep monogram placeholder.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleAvatarChange(e)}
                  className="sr-only"
                  aria-label="Upload profile avatar"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  loading={uploadingAvatar}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  {avatarUrl ? 'Replace Image' : 'Upload Image'}
                </Button>
                {avatarUrl && (
                  <Button variant="ghost" size="sm" onClick={() => setAvatarUrl(null)}>
                    Remove
                  </Button>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Display name"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                leftIcon={<User className="h-4 w-4" />}
                placeholder="Aarav Mehta"
                required
              />
              <Input
                label="Username"
                value={username}
                onChange={(e) => setUsername(normalizeUsername(e.target.value))}
                leftIcon={<AtSign className="h-4 w-4" />}
                hint="3–32 lowercase characters (a-z, 0-9, ., _, -)"
                required
              />
            </div>

            <Textarea
              label="Short bio (optional)"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Late-night ambient listener, weekend synth jam host..."
              maxLength={240}
            />

            <div className="flex items-center justify-between pt-2">
              <Button variant="ghost" size="md" onClick={() => setStep(1)}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <Button variant="primary" size="md" onClick={() => void handleNextFromProfile()}>
                Continue
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 3 — Music Interests */}
        {step === 3 && (
          <div className="mt-7 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h1 className="font-display text-2xl font-bold text-[var(--cadence-text)]">
                  Pick your music interests
                </h1>
                <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
                  Optional — choose any genres you love so Cadence can tailor discovery later.
                </p>
              </div>
              <Badge variant="cyan">
                <Music2 className="h-3.5 w-3.5" aria-hidden="true" />
                {favoriteGenres.length} selected
              </Badge>
            </div>

            <div className="flex flex-wrap gap-2.5" role="group" aria-label="Music genres">
              {MUSIC_INTEREST_GENRES.map((genre) => {
                const selected = favoriteGenres.includes(genre);
                return (
                  <button
                    key={genre}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleGenre(genre)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                      selected
                        ? 'border-[var(--cadence-accent-primary)] bg-[var(--cadence-accent-primary)] text-white shadow-[var(--cadence-shadow-sm)]'
                        : 'border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-hover)]'
                    }`}
                  >
                    {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                    <span>{genre}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
              <Button variant="ghost" size="md" onClick={() => setStep(2)}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="md"
                  onClick={() => {
                    setFavoriteGenres([]);
                    setStep(4);
                  }}
                >
                  Skip genres
                </Button>
                <Button variant="primary" size="md" onClick={() => setStep(4)}>
                  Continue
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Step 4 — Social Preferences */}
        {step === 4 && (
          <div className="mt-7 space-y-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--cadence-accent-soft)] text-[var(--cadence-accent-primary)]">
                <Shield className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-bold text-[var(--cadence-text)]">
                  Choose your social privacy defaults
                </h1>
                <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
                  You can adjust any of these controls anytime in Settings.
                </p>
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-5">
              <Switch
                label="Show listening activity"
                description="Let friends see what track or room you are currently tuned into."
                checked={showListeningActivity}
                onCheckedChange={setShowListeningActivity}
              />
              <div className="h-px bg-[var(--cadence-divider)]" />
              <Switch
                label="Allow friend requests"
                description="Other Cadence listeners can send friend requests using your username."
                checked={allowFriendRequests}
                onCheckedChange={setAllowFriendRequests}
              />
              <div className="h-px bg-[var(--cadence-divider)]" />
              <Switch
                label="Allow listening room invitations"
                description="Receive in-app invites when friends host audio rooms or watch parties."
                checked={allowRoomInvites}
                onCheckedChange={setAllowRoomInvites}
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button variant="ghost" size="md" onClick={() => setStep(3)}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
              <Button variant="primary" size="md" onClick={() => setStep(5)}>
                Review &amp; Finish
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}

        {/* Step 5 — Finish */}
        {step === 5 && (
          <div className="mt-8 space-y-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-[var(--cadence-success-bg)] text-[var(--cadence-success)]">
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </div>

            <div>
              <h1 className="font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
                You are ready to tune in, {displayName || username}!
              </h1>
              <p className="mt-2 text-sm text-[var(--cadence-text-muted)]">
                Handle: <strong className="text-[var(--cadence-text)]">@{username}</strong> &middot;{' '}
                {favoriteGenres.length > 0
                  ? `${favoriteGenres.length} genres selected`
                  : 'All genres open'}
              </p>
            </div>

            <div className="mx-auto max-w-md rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-4 text-left text-xs text-[var(--cadence-text-secondary)] space-y-1.5">
              <p>
                &bull; Listening activity:{' '}
                <strong>{showListeningActivity ? 'Visible' : 'Private'}</strong>
              </p>
              <p>
                &bull; Friend requests:{' '}
                <strong>{allowFriendRequests ? 'Allowed' : 'Disabled'}</strong>
              </p>
              <p>
                &bull; Room invitations:{' '}
                <strong>{allowRoomInvites ? 'Allowed' : 'Muted'}</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Button variant="ghost" size="md" onClick={() => setStep(4)}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Adjust Settings
              </Button>
              <Button
                variant="primary"
                size="lg"
                loading={submitting}
                onClick={() => void handleFinish(false)}
              >
                Enter Cadence Dashboard
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </PageTransition>
  );
}
