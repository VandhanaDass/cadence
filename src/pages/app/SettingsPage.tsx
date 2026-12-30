import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Bell, CheckCircle2, ImagePlus, Palette, Shield, Trash2, UserCheck } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Avatar } from '@/components/ui/Avatar';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { normalizeUsername, validateUsername } from '@/lib/authValidation';
import { isBackendConfigured } from '@/lib/env';
import { uploadUserAvatar } from '@/services/avatarStorage';

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-4">
      <div>
        <p className="text-sm font-semibold text-[var(--cadence-text)]">{label}</p>
        <p className="mt-0.5 text-xs text-[var(--cadence-text-muted)]">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          checked ? 'bg-pink-500' : 'bg-[var(--cadence-border-strong)]'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { authStatus, isDemoMode, profile, settings, updateProfile, updateSettings } = useAuth();
  const { themeMode, setThemeMode } = useTheme();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [privateRoomsDefault, setPrivateRoomsDefault] = useState(settings.privateRoomsDefault);
  const [showListeningActivity, setShowListeningActivity] = useState(settings.showListeningActivity);
  const [allowFriendRequests, setAllowFriendRequests] = useState(settings.allowFriendRequests);
  const [allowRoomInvites, setAllowRoomInvites] = useState(settings.allowRoomInvites);
  const [joinNotifications, setJoinNotifications] = useState(settings.joinNotifications);
  const [reactionSounds, setReactionSounds] = useState(settings.reactionSounds);
  const [accentPreset, setAccentPreset] = useState<'violet-sky' | 'indigo-cyan' | 'midnight-plum'>(
    settings.themeAccent
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const initials = (displayName || username || 'CD')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  useEffect(() => {
    setDisplayName(profile.displayName);
    setUsername(profile.username);
    setBio(profile.bio);
    setAvatarUrl(profile.avatarUrl);
  }, [profile]);

  useEffect(() => {
    setPrivateRoomsDefault(settings.privateRoomsDefault);
    setShowListeningActivity(settings.showListeningActivity);
    setAllowFriendRequests(settings.allowFriendRequests);
    setAllowRoomInvites(settings.allowRoomInvites);
    setJoinNotifications(settings.joinNotifications);
    setReactionSounds(settings.reactionSounds);
    setAccentPreset(settings.themeAccent);
  }, [settings]);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSavedNotice(null);
    setUploadingAvatar(true);
    try {
      const result = await uploadUserAvatar(profile.id, file);
      setAvatarUrl(result.avatarUrl);
      await updateProfile({
        displayName: displayName.trim() || profile.displayName,
        username: normalizeUsername(username || profile.username),
        bio: bio.trim(),
        avatarUrl: result.avatarUrl,
      });
      setSavedNotice(
        result.storageMode === 'supabase'
          ? isBackendConfigured
            ? 'Profile avatar uploaded and saved to your account.'
            : 'Profile avatar uploaded to Supabase Storage.'
          : 'Avatar preview updated locally in Demo Mode (not synced to cloud).'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload avatar image.');
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSavedNotice(null);
    setErrorMsg(null);

    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setErrorMsg('Display name is required.');
      return;
    }
    if (trimmedName.length > 80) {
      setErrorMsg('Display name must be 80 characters or fewer.');
      return;
    }

    const normalizedUsername = normalizeUsername(username);
    const usernameError = validateUsername(normalizedUsername);
    if (usernameError) {
      setErrorMsg(usernameError);
      return;
    }

    const trimmedBio = bio.trim();
    if (trimmedBio.length > 300) {
      setErrorMsg('Bio must be 300 characters or fewer.');
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        displayName: trimmedName,
        username: normalizedUsername,
        bio: trimmedBio,
        avatarUrl,
      });
      await updateSettings({
        privateRoomsDefault,
        showListeningActivity,
        allowFriendRequests,
        allowRoomInvites,
        joinNotifications,
        reactionSounds,
        themeAccent: accentPreset,
        themeMode,
      });
      setSavedNotice(
        authStatus === 'authenticated'
          ? isBackendConfigured
            ? 'Account profile and preferences saved.'
            : 'Account profile and preferences saved to Supabase.'
          : 'Saved locally in Demo Mode (not synced to Supabase).'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Badge variant={authStatus === 'authenticated' ? 'emerald' : 'violet'}>
            {authStatus === 'authenticated'
              ? 'Cloud Synced Preferences'
              : isDemoMode
                ? 'Demo Mode Preferences'
                : 'Preferences'}
          </Badge>
          <h1 className="mt-3 font-display text-2xl font-bold text-[var(--cadence-text)] sm:text-3xl">
            Account &amp; App Settings
          </h1>
          <p className="mt-1 text-sm text-[var(--cadence-text-muted)]">
            Configure profile details, avatar image, room privacy, notifications, and theme accents.
          </p>
        </div>

        <Button type="submit" variant="primary" size="md" disabled={saving || uploadingAvatar}>
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-[var(--cadence-error-border)] bg-[var(--cadence-error-bg)] px-4 py-3 text-xs text-[var(--cadence-text)]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-[var(--cadence-error)]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--cadence-success-border)] bg-[var(--cadence-success-bg)] px-4 py-3 text-xs text-[var(--cadence-text)]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--cadence-success)]" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Account Settings */}
      <section className="glass-panel rounded-3xl p-6 space-y-5">
        <div className="flex items-center gap-2 border-b border-[var(--cadence-divider)] pb-3">
          <UserCheck className="h-4 w-4 text-pink-500" />
          <h2 className="font-display text-base font-bold text-[var(--cadence-text)]">Account Settings</h2>
        </div>

        <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] p-4">
          <Avatar initials={initials || 'CD'} src={avatarUrl} size="lg" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-semibold text-[var(--cadence-text)]">Profile Avatar</p>
            <p className="text-[11px] text-[var(--cadence-text-muted)]">
              PNG, JPG, WebP, or GIF up to 2 MB. Stored per user in Supabase Storage when configured.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => void handleAvatarChange(e)}
            className="hidden"
            aria-label="Upload profile avatar"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus className="h-4 w-4" aria-hidden="true" />
              {uploadingAvatar ? 'Uploading...' : 'Change Avatar'}
            </Button>
            {avatarUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={uploadingAvatar || saving}
                onClick={() => {
                  setAvatarUrl(null);
                  setSavedNotice(null);
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Remove Avatar
              </Button>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="settings-name" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Display name
            </label>
            <input
              id="settings-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3.5 text-sm text-[var(--cadence-text)] focus:border-pink-400 focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="settings-username"
              className="block text-xs font-semibold text-[var(--cadence-text-secondary)]"
            >
              Username
            </label>
            <input
              id="settings-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3.5 font-mono text-sm text-[var(--cadence-text)] focus:border-pink-400 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="settings-bio" className="block text-xs font-semibold text-[var(--cadence-text-secondary)]">
              Bio
            </label>
            <input
              id="settings-bio"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell listeners what you're into..."
              className="mt-1.5 h-11 w-full rounded-xl border border-[var(--cadence-border-strong)] bg-[var(--cadence-surface-elevated)] px-3.5 text-sm text-[var(--cadence-text)] focus:border-pink-400 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Privacy */}
      <section className="glass-panel rounded-3xl p-6 space-y-3">
        <div className="flex items-center gap-2 border-b border-[var(--cadence-divider)] pb-3">
          <Shield className="h-4 w-4 text-pink-500" />
          <h2 className="font-display text-base font-bold text-[var(--cadence-text)]">Privacy</h2>
        </div>

        <ToggleRow
          label="Default new rooms to Private"
          description="Require an invitation code unless you manually switch a room to Public."
          checked={privateRoomsDefault}
          onChange={setPrivateRoomsDefault}
        />
        <ToggleRow
          label="Show active listening status"
          description="Allow room members to see when you are synced or buffering."
          checked={showListeningActivity}
          onChange={setShowListeningActivity}
        />
        <ToggleRow
          label="Allow friend requests"
          description="Let other listeners send you friend requests from shared rooms."
          checked={allowFriendRequests}
          onChange={setAllowFriendRequests}
        />
        <ToggleRow
          label="Allow room invites"
          description="Let friends invite you directly to listening rooms and watch parties."
          checked={allowRoomInvites}
          onChange={setAllowRoomInvites}
        />
      </section>

      {/* Notifications */}
      <section className="glass-panel rounded-3xl p-6 space-y-3">
        <div className="flex items-center gap-2 border-b border-[var(--cadence-divider)] pb-3">
          <Bell className="h-4 w-4 text-rose-500" />
          <h2 className="font-display text-base font-bold text-[var(--cadence-text)]">Notifications</h2>
        </div>

        <ToggleRow
          label="Room join & leave alerts"
          description="Display subtle system messages in chat when listeners enter or exit."
          checked={joinNotifications}
          onChange={setJoinNotifications}
        />
        <ToggleRow
          label="Emoji reaction chimes"
          description="Play a gentle UI cue when participants react to the current track."
          checked={reactionSounds}
          onChange={setReactionSounds}
        />
      </section>

      {/* Theme Preferences */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-[var(--cadence-divider)] pb-3">
          <Palette className="h-4 w-4 text-pink-500" />
          <h2 className="font-display text-base font-bold text-[var(--cadence-text)]">Appearance &amp; Theme</h2>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          {(['light', 'dark', 'system'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setThemeMode(mode)}
              className={`rounded-xl border px-3 py-2.5 text-xs font-semibold capitalize transition cursor-pointer ${
                themeMode === mode
                  ? 'border-[var(--cadence-accent-primary)] bg-[var(--cadence-accent-soft)] text-[var(--cadence-text)]'
                  : 'border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] text-[var(--cadence-text-secondary)] hover:bg-[var(--cadence-surface-hover)]'
              }`}
            >
              {mode} mode
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { id: 'violet-sky', label: 'Rose & Lavender', swatch: 'from-pink-500 to-purple-500' },
            { id: 'indigo-cyan', label: 'Blush & Sky', swatch: 'from-pink-400 to-sky-400' },
            { id: 'midnight-plum', label: 'Berry Plum', swatch: 'from-rose-500 to-fuchsia-600' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                setAccentPreset(preset.id as 'violet-sky' | 'indigo-cyan' | 'midnight-plum')
              }
              className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                accentPreset === preset.id
                  ? 'border-pink-400 bg-[var(--cadence-accent-soft)]'
                  : 'border-[var(--cadence-border)] bg-[var(--cadence-surface-elevated)] hover:bg-[var(--cadence-surface-hover)]'
              }`}
            >
              <span className={`h-8 w-8 rounded-xl bg-gradient-to-br ${preset.swatch}`} />
              <div>
                <p className="text-xs font-semibold text-[var(--cadence-text)]">{preset.label}</p>
                <p className="text-[11px] text-[var(--cadence-text-muted)]">Accent preset</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </form>
  );
}
