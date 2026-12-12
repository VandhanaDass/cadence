import { useEffect, useState } from 'react';
import { AlertCircle, Bell, CheckCircle2, Palette, Shield, UserCheck } from 'lucide-react';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { useAuth } from '@/context/AuthContext';

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

function ToggleRow({ label, description, checked, onChange }: ToggleRowProps) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4">
      <div>
        <p className="text-sm font-semibold text-white">{label}</p>
        <p className="mt-0.5 text-xs text-slate-400">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
          checked ? 'bg-violet-600' : 'bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsPage() {
  const { authStatus, profile, settings, updateProfile, updateSettings } = useAuth();

  const [displayName, setDisplayName] = useState(profile.displayName);
  const [username, setUsername] = useState(profile.username);
  const [bio, setBio] = useState(profile.bio);
  const [privateRoomsDefault, setPrivateRoomsDefault] = useState(settings.privateRoomsDefault);
  const [showListeningActivity, setShowListeningActivity] = useState(settings.showListeningActivity);
  const [joinNotifications, setJoinNotifications] = useState(settings.joinNotifications);
  const [reactionSounds, setReactionSounds] = useState(settings.reactionSounds);
  const [accentPreset, setAccentPreset] = useState<'violet-sky' | 'indigo-cyan' | 'midnight-plum'>(
    settings.themeAccent
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setUsername(profile.username);
    setBio(profile.bio);
  }, [profile]);

  useEffect(() => {
    setPrivateRoomsDefault(settings.privateRoomsDefault);
    setShowListeningActivity(settings.showListeningActivity);
    setJoinNotifications(settings.joinNotifications);
    setReactionSounds(settings.reactionSounds);
    setAccentPreset(settings.themeAccent);
  }, [settings]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSavedNotice(null);
    setErrorMsg(null);
    setSaving(true);
    try {
      await updateProfile({ displayName, username, bio });
      await updateSettings({
        privateRoomsDefault,
        showListeningActivity,
        joinNotifications,
        reactionSounds,
        themeAccent: accentPreset,
      });
      setSavedNotice('Account profile and preferences saved to Supabase.');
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
            {authStatus === 'authenticated' ? 'Cloud Synced Preferences' : 'Preferences'}
          </Badge>
          <h1 className="mt-3 font-display text-2xl font-bold text-white sm:text-3xl">
            Account &amp; App Settings
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Configure profile details, room privacy, notifications, and dark theme accents.
          </p>
        </div>

        <Button type="submit" variant="primary" size="md" disabled={saving}>
          {saving ? 'Saving...' : 'Save Changes'}
        </Button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-950/25 px-4 py-3 text-xs text-rose-100"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/35 bg-emerald-950/25 px-4 py-3 text-xs text-emerald-100">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{savedNotice}</span>
        </div>
      )}

      {/* Account Settings */}
      <section className="glass-panel rounded-3xl p-6 space-y-4">
        <div className="flex items-center gap-2 border-b border-white/10 pb-3">
          <UserCheck className="h-4 w-4 text-violet-300" />
          <h2 className="font-display text-base font-bold text-white">Account Settings</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="settings-name" className="block text-xs font-semibold text-slate-300">
              Display name
            </label>
            <input
              id="settings-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-sm text-white focus:border-violet-400/50 focus:outline-none"
            />
          </div>
          <div>
            <label
              htmlFor="settings-username"
              className="block text-xs font-semibold text-slate-300"
            >
              Username
            </label>
            <input
              id="settings-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 font-mono text-sm text-white focus:border-violet-400/50 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="settings-bio" className="block text-xs font-semibold text-slate-300">
              Bio
            </label>
            <input
              id="settings-bio"
              type="text"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell listeners what you're into..."
              className="mt-1.5 h-11 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3.5 text-sm text-white focus:border-violet-400/50 focus:outline-none"
            />
          </div>
        </div>
      </section>

      {/* Privacy */}
      <section className="glass-panel rounded-3xl p-6 space-y-3">
        <div className="flex items-center gap-2 border-b border-white/10 pb-3">
          <Shield className="h-4 w-4 text-sky-300" />
          <h2 className="font-display text-base font-bold text-white">Privacy</h2>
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
      </section>

      {/* Notifications */}
      <section className="glass-panel rounded-3xl p-6 space-y-3">
        <div className="flex items-center gap-2 border-b border-white/10 pb-3">
          <Bell className="h-4 w-4 text-fuchsia-300" />
          <h2 className="font-display text-base font-bold text-white">Notifications</h2>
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
        <div className="flex items-center gap-2 border-b border-white/10 pb-3">
          <Palette className="h-4 w-4 text-violet-300" />
          <h2 className="font-display text-base font-bold text-white">Theme Preferences</h2>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { id: 'violet-sky', label: 'Obsidian Violet', swatch: 'from-violet-600 to-sky-500' },
            { id: 'indigo-cyan', label: 'Deep Indigo', swatch: 'from-indigo-600 to-cyan-400' },
            { id: 'midnight-plum', label: 'Midnight Plum', swatch: 'from-purple-600 to-fuchsia-500' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                setAccentPreset(preset.id as 'violet-sky' | 'indigo-cyan' | 'midnight-plum')
              }
              className={`flex items-center gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                accentPreset === preset.id
                  ? 'border-violet-400/50 bg-violet-600/15'
                  : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
              }`}
            >
              <span className={`h-8 w-8 rounded-xl bg-gradient-to-br ${preset.swatch}`} />
              <div>
                <p className="text-xs font-semibold text-white">{preset.label}</p>
                <p className="text-[11px] text-slate-400">Dark primary</p>
              </div>
            </button>
          ))}
        </div>
      </section>
    </form>
  );
}
