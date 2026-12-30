import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { User } from '@supabase/supabase-js';
import {
  apiRequest,
  clearAuthTokens,
  getAccessToken,
  getRefreshToken,
  setAuthTokenPersistence,
  setAuthTokens,
} from '@/lib/apiClient';
import {
  isBackendConfigured,
  isProductionMissingSupabase,
  isSupabaseConfigured,
  supabaseConfigError,
} from '@/lib/env';
import { disconnectSocketClient } from '@/lib/socketClient';
import {
  clearAuthSessionStorage,
  getSupabaseClient,
  setAuthSessionPersistence,
} from '@/lib/supabase';
import { formatAuthError, normalizeUsername, validateUsername } from '@/lib/authValidation';
import { SAMPLE_PROFILE } from '@/data/mockUiData';

export type AuthStatus = 'loading' | 'authenticated' | 'signed_out' | 'unconfigured';

export interface UserProfileRecord {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  onboardingCompleted: boolean;
  favoriteGenres: string[];
}

export interface UserSettingsRecord {
  privateRoomsDefault: boolean;
  showListeningActivity: boolean;
  allowFriendRequests: boolean;
  allowRoomInvites: boolean;
  joinNotifications: boolean;
  reactionSounds: boolean;
  themeAccent: 'violet-sky' | 'indigo-cyan' | 'midnight-plum';
  themeMode: 'dark' | 'light' | 'system';
}

export interface SignUpInput {
  fullName: string;
  username: string;
  email: string;
  password: string;
}

export interface CompleteOnboardingInput {
  displayName: string;
  username: string;
  avatarUrl: string | null;
  bio: string;
  favoriteGenres: string[];
  showListeningActivity: boolean;
  allowFriendRequests: boolean;
  allowRoomInvites: boolean;
  skipped?: boolean;
}

const DEMO_ONBOARDING_STORAGE_KEY = 'cadence.demo.account.v1';

const DEFAULT_SETTINGS: UserSettingsRecord = {
  privateRoomsDefault: true,
  showListeningActivity: true,
  allowFriendRequests: true,
  allowRoomInvites: true,
  joinNotifications: true,
  reactionSounds: false,
  themeAccent: 'violet-sky',
  themeMode: 'dark',
};

const DEMO_PROFILE: UserProfileRecord = {
  id: 'demo-user',
  username: SAMPLE_PROFILE.username,
  displayName: SAMPLE_PROFILE.displayName,
  avatarUrl: null,
  bio: SAMPLE_PROFILE.bio,
  onboardingCompleted: false,
  favoriteGenres: [],
};

const SIGNED_OUT_PROFILE: UserProfileRecord = {
  id: '',
  username: 'guest',
  displayName: 'Guest Listener',
  avatarUrl: null,
  bio: '',
  onboardingCompleted: false,
  favoriteGenres: [],
};

function readDemoAccountState(): {
  profile: UserProfileRecord;
  settings: UserSettingsRecord;
} {
  if (typeof window === 'undefined') {
    return { profile: DEMO_PROFILE, settings: DEFAULT_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(DEMO_ONBOARDING_STORAGE_KEY);
    if (!raw) return { profile: DEMO_PROFILE, settings: DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as {
      profile?: Partial<UserProfileRecord>;
      settings?: Partial<UserSettingsRecord>;
    };
    return {
      profile: { ...DEMO_PROFILE, ...(parsed.profile ?? {}) },
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    };
  } catch {
    return { profile: DEMO_PROFILE, settings: DEFAULT_SETTINGS };
  }
}

function writeDemoAccountState(profile: UserProfileRecord, settings: UserSettingsRecord) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      DEMO_ONBOARDING_STORAGE_KEY,
      JSON.stringify({ profile, settings })
    );
  } catch {
    // Ignore storage quota errors
  }
}

interface AuthContextValue {
  user: User | null;
  authStatus: AuthStatus;
  isDemoMode: boolean;
  configError: string | null;
  passwordRecoveryPending: boolean;
  signedOutExplicitly: boolean;
  clearSignedOutExplicitly: () => void;
  profile: UserProfileRecord;
  settings: UserSettingsRecord;
  signIn: (email: string, password: string, rememberSession?: boolean) => Promise<void>;
  signUp: (input: SignUpInput) => Promise<{ needsEmailConfirm: boolean }>;
  resendConfirmationEmail: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  updateProfile: (
    patch: Partial<
      Pick<
        UserProfileRecord,
        'displayName' | 'username' | 'bio' | 'avatarUrl' | 'favoriteGenres' | 'onboardingCompleted'
      >
    >
  ) => Promise<void>;
  updateSettings: (patch: Partial<UserSettingsRecord>) => Promise<void>;
  completeOnboarding: (input: CompleteOnboardingInput) => Promise<void>;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const isDemoMode = !isSupabaseConfigured && !isProductionMissingSupabase;
  const initialDemo =
    isSupabaseConfigured || isProductionMissingSupabase
      ? { profile: SIGNED_OUT_PROFILE, settings: DEFAULT_SETTINGS }
      : readDemoAccountState();

  const [user, setUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>(
    isSupabaseConfigured ? 'loading' : 'unconfigured'
  );
  const [passwordRecoveryPending, setPasswordRecoveryPending] = useState(false);
  const [signedOutExplicitly, setSignedOutExplicitly] = useState(false);
  const [profile, setProfile] = useState<UserProfileRecord>(initialDemo.profile);
  const [settings, setSettings] = useState<UserSettingsRecord>(initialDemo.settings);
  const clearSignedOutExplicitly = useCallback(() => setSignedOutExplicitly(false), []);

  const loadProfileAndSettings = useCallback(async (authUser: User) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const fallbackName =
      (authUser.user_metadata?.display_name as string | undefined) ||
      (authUser.user_metadata?.full_name as string | undefined) ||
      authUser.email?.split('@')[0] ||
      'Listener';
    const fallbackUsername =
      (authUser.user_metadata?.username as string | undefined) ||
      normalizeUsername(authUser.email?.split('@')[0] || 'listener');

    const [profRes, setRes] = await Promise.all([
      supabase
        .from('profiles')
        .select(
          'id, username, display_name, avatar_url, bio, onboarding_completed, favorite_genres'
        )
        .eq('id', authUser.id)
        .maybeSingle(),
      supabase
        .from('user_settings')
        .select(
          'private_rooms_default, show_listening_activity, allow_friend_requests, allow_room_invites, join_notifications, reaction_sounds, theme_accent, theme_mode'
        )
        .eq('user_id', authUser.id)
        .maybeSingle(),
    ]);

    if (profRes.data) {
      const rec = profRes.data as Record<string, unknown>;
      setProfile({
        id: String(rec.id),
        username: String(rec.username ?? fallbackUsername),
        displayName: String(rec.display_name ?? fallbackName),
        avatarUrl: rec.avatar_url ? String(rec.avatar_url) : null,
        bio: String(rec.bio ?? ''),
        onboardingCompleted: Boolean(rec.onboarding_completed),
        favoriteGenres: Array.isArray(rec.favorite_genres)
          ? rec.favorite_genres.map((g) => String(g))
          : [],
      });
    } else {
      setProfile({
        id: authUser.id,
        username: fallbackUsername,
        displayName: fallbackName,
        avatarUrl: null,
        bio: '',
        onboardingCompleted: false,
        favoriteGenres: [],
      });
    }

    if (setRes.data) {
      const s = setRes.data as Record<string, unknown>;
      setSettings({
        privateRoomsDefault: Boolean(s.private_rooms_default ?? true),
        showListeningActivity: Boolean(s.show_listening_activity ?? true),
        allowFriendRequests: Boolean(s.allow_friend_requests ?? true),
        allowRoomInvites: Boolean(s.allow_room_invites ?? true),
        joinNotifications: Boolean(s.join_notifications ?? true),
        reactionSounds: Boolean(s.reaction_sounds ?? false),
        themeAccent: (s.theme_accent as UserSettingsRecord['themeAccent']) ?? 'violet-sky',
        themeMode: (s.theme_mode as UserSettingsRecord['themeMode']) ?? 'dark',
      });
    } else {
      setSettings(DEFAULT_SETTINGS);
    }
  }, []);

  const refreshAccount = useCallback(async () => {
    if (isBackendConfigured) {
      const token = getAccessToken();
      if (!token && !getRefreshToken()) {
        setSignedOutExplicitly(false);
        setUser(null);
        setAuthStatus('signed_out');
        setProfile(SIGNED_OUT_PROFILE);
        setSettings(DEFAULT_SETTINGS);
        return;
      }

      try {
        const res = await apiRequest<{
          user: {
            id: string;
            email: string;
            profile: UserProfileRecord;
            settings: UserSettingsRecord;
          };
        }>('/api/auth/me');
        setSignedOutExplicitly(false);
        setUser({ id: res.user.id, email: res.user.email } as User);
        setAuthStatus('authenticated');
        setProfile(res.user.profile);
        setSettings(res.user.settings);
      } catch {
        clearAuthTokens();
        disconnectSocketClient();
        setSignedOutExplicitly(false);
        setUser(null);
        setAuthStatus('signed_out');
        setProfile(SIGNED_OUT_PROFILE);
        setSettings(DEFAULT_SETTINGS);
      }
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthStatus('unconfigured');
      setUser(null);
      if (isProductionMissingSupabase) {
        setProfile(SIGNED_OUT_PROFILE);
        setSettings(DEFAULT_SETTINGS);
      } else {
        const demo = readDemoAccountState();
        setProfile(demo.profile);
        setSettings(demo.settings);
      }
      return;
    }

    try {
      const { data, error } = await supabase.auth.getUser();
      if (!error && data?.user) {
        setSignedOutExplicitly(false);
        setUser(data.user);
        setAuthStatus('authenticated');
        await loadProfileAndSettings(data.user);
      } else {
        if (error) {
          await supabase.auth.signOut().catch(() => {});
          clearAuthSessionStorage();
        }
        setSignedOutExplicitly(false);
        setUser(null);
        setAuthStatus('signed_out');
        setProfile(SIGNED_OUT_PROFILE);
        setSettings(DEFAULT_SETTINGS);
      }
    } catch {
      clearAuthSessionStorage();
      setSignedOutExplicitly(false);
      setUser(null);
      setAuthStatus('signed_out');
      setProfile(SIGNED_OUT_PROFILE);
      setSettings(DEFAULT_SETTINGS);
    }
  }, [loadProfileAndSettings]);

  useEffect(() => {
    if (isBackendConfigured) {
      const timer = setTimeout(() => {
        void refreshAccount();
      }, 0);
      return () => clearTimeout(timer);
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const timer = setTimeout(() => {
      void refreshAccount();
    }, 0);

    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryPending(true);
      }

      if (session?.user) {
        setSignedOutExplicitly(false);
        setUser(session.user);
        setAuthStatus('authenticated');
        void loadProfileAndSettings(session.user);
      } else {
        setPasswordRecoveryPending(false);
        setSignedOutExplicitly(false);
        setUser(null);
        setAuthStatus('signed_out');
        setProfile(SIGNED_OUT_PROFILE);
        setSettings(DEFAULT_SETTINGS);
      }
    });

    return () => {
      clearTimeout(timer);
      sub.subscription.unsubscribe();
    };
  }, [loadProfileAndSettings, refreshAccount]);

  const signIn = useCallback(async (email: string, password: string, rememberSession = true) => {
    if (isBackendConfigured) {
      setAuthTokenPersistence(rememberSession);
      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: {
          id: string;
          email: string;
          profile: UserProfileRecord;
          settings: UserSettingsRecord;
        };
      }>('/api/auth/login', {
        method: 'POST',
        auth: false,
        body: { email: email.trim(), password },
      });
      setAuthTokens(res.accessToken, res.refreshToken);
      setSignedOutExplicitly(false);
      setUser({ id: res.user.id, email: res.user.email } as User);
      setAuthStatus('authenticated');
      setProfile(res.user.profile);
      setSettings(res.user.settings);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error(
        supabaseConfigError ??
          'Supabase is not configured (.env). Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to sign in.'
      );
    }
    setAuthSessionPersistence(rememberSession);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(formatAuthError(error, 'Unable to sign in.'));
    if (data.user) {
      setSignedOutExplicitly(false);
      setUser(data.user);
      setAuthStatus('authenticated');
      await loadProfileAndSettings(data.user);
    }
  }, [loadProfileAndSettings]);

  const signUp = useCallback(async ({ fullName, username, email, password }: SignUpInput) => {
    if (isBackendConfigured) {
      const cleanName = fullName.trim();
      const cleanUsername = normalizeUsername(username);
      const usernameError = validateUsername(cleanUsername);
      if (usernameError) throw new Error(usernameError);

      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: {
          id: string;
          email: string;
          profile: UserProfileRecord;
          settings: UserSettingsRecord;
        };
      }>('/api/auth/signup', {
        method: 'POST',
        auth: false,
        body: {
          fullName: cleanName,
          username: cleanUsername,
          email: email.trim(),
          password,
        },
      });
      setAuthTokens(res.accessToken, res.refreshToken);
      setSignedOutExplicitly(false);
      setUser({ id: res.user.id, email: res.user.email } as User);
      setAuthStatus('authenticated');
      setProfile(res.user.profile);
      setSettings(res.user.settings);
      return { needsEmailConfirm: false };
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error(
        supabaseConfigError ??
          'Supabase is not configured (.env). Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to create an account.'
      );
    }

    const cleanName = fullName.trim();
    const cleanUsername = normalizeUsername(username);
    const usernameError = validateUsername(cleanUsername);
    if (usernameError) throw new Error(usernameError);

    const { data: available, error: availErr } = await supabase.rpc('is_username_available', {
      p_username: cleanUsername,
    });
    if (!availErr && available === false) {
      throw new Error('That username is already taken. Please pick another one.');
    }

    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/onboarding`,
        data: {
          display_name: cleanName,
          username: cleanUsername,
        },
      },
    });
    if (error) throw new Error(formatAuthError(error, 'Unable to create account.'));
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw new Error('An account with this email address already exists. Try logging in instead.');
    }
    setSignedOutExplicitly(false);
    return { needsEmailConfirm: Boolean(data.user && !data.session) };
  }, []);

  const resendConfirmationEmail = useCallback(async (email: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error(
        supabaseConfigError ?? 'Supabase is not configured (.env). Add your project credentials first.'
      );
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/onboarding`,
      },
    });
    if (error) throw new Error(formatAuthError(error, 'Unable to resend verification email.'));
  }, []);

  const signOut = useCallback(async () => {
    if (isBackendConfigured) {
      const refreshToken = getRefreshToken();
      if (refreshToken || getAccessToken()) {
        await apiRequest('/api/auth/logout', {
          method: 'POST',
          body: refreshToken ? { refreshToken } : {},
        }).catch(() => {});
      }
      clearAuthTokens();
      disconnectSocketClient();
      setPasswordRecoveryPending(false);
      setUser(null);
      setAuthStatus('signed_out');
      setProfile(SIGNED_OUT_PROFILE);
      setSettings(DEFAULT_SETTINGS);
      setSignedOutExplicitly(true);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    clearAuthSessionStorage();
    setPasswordRecoveryPending(false);
    setUser(null);
    setAuthStatus('signed_out');
    setProfile(SIGNED_OUT_PROFILE);
    setSettings(DEFAULT_SETTINGS);
    setSignedOutExplicitly(true);
    if (error) throw new Error(formatAuthError(error, 'Unable to sign out.'));
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    if (isBackendConfigured) {
      await apiRequest('/api/auth/forgot-password', {
        method: 'POST',
        auth: false,
        body: { email: email.trim() },
      });
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase is not configured (.env). Add your project credentials first.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw new Error(formatAuthError(error, 'Could not send password reset email.'));
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    if (isBackendConfigured) {
      const params = new URLSearchParams(window.location.search);
      const token = params.get('token') ?? '';
      if (!token) {
        throw new Error('Password reset token is missing from the recovery URL.');
      }
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { token, newPassword },
      });
      setPasswordRecoveryPending(false);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      throw new Error('Supabase is not configured (.env).');
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw new Error(formatAuthError(error, 'Could not update password.'));
    setPasswordRecoveryPending(false);
  }, []);

  const checkUsernameAvailable = useCallback(async (rawUsername: string): Promise<boolean> => {
    const clean = normalizeUsername(rawUsername);
    if (validateUsername(clean)) return false;

    if (isBackendConfigured) {
      try {
        const res = await apiRequest<{ available: boolean }>(
          `/api/auth/username-available?username=${encodeURIComponent(clean)}`,
          { auth: false }
        );
        return Boolean(res.available);
      } catch {
        return true;
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return clean !== 'taken_user';
    }

    const { data, error } = await supabase.rpc('is_username_available', {
      p_username: clean,
    });
    if (error) return true;
    return Boolean(data);
  }, []);

  const updateProfile = useCallback(
    async (
      patch: Partial<
        Pick<
          UserProfileRecord,
          'displayName' | 'username' | 'bio' | 'avatarUrl' | 'favoriteGenres' | 'onboardingCompleted'
        >
      >
    ) => {
      const nextDisplay = (patch.displayName ?? profile.displayName).trim();
      const nextUsername = normalizeUsername(patch.username ?? profile.username);
      const nextBio = (patch.bio ?? profile.bio).trim();
      const nextAvatar = patch.avatarUrl !== undefined ? patch.avatarUrl : profile.avatarUrl;
      const nextGenres = patch.favoriteGenres ?? profile.favoriteGenres;
      const nextOnboarding = patch.onboardingCompleted ?? profile.onboardingCompleted;

      if (!nextDisplay) throw new Error('Display name is required.');
      const usernameErr = validateUsername(nextUsername);
      if (usernameErr) throw new Error(usernameErr);

      const nextProfile: UserProfileRecord = {
        ...profile,
        displayName: nextDisplay,
        username: nextUsername,
        bio: nextBio,
        avatarUrl: nextAvatar,
        favoriteGenres: nextGenres,
        onboardingCompleted: nextOnboarding,
      };

      if (isBackendConfigured) {
        const res = await apiRequest<{ profile: UserProfileRecord }>('/api/profile', {
          method: 'PATCH',
          body: {
            displayName: nextDisplay,
            username: nextUsername,
            bio: nextBio,
            avatarUrl: nextAvatar,
            favoriteGenres: nextGenres,
          },
        });
        setProfile(res.profile);
        return;
      }

      const supabase = getSupabaseClient();
      if (!supabase) {
        if (isProductionMissingSupabase) {
          throw new Error(
            supabaseConfigError ??
              'Supabase is not configured for production. Profile changes cannot be saved.'
          );
        }
        setProfile(nextProfile);
        writeDemoAccountState(nextProfile, settings);
        return;
      }

      if (!user) {
        throw new Error('Sign in with a configured Supabase account to save profile changes.');
      }

      const { error } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            display_name: nextDisplay,
            username: nextUsername,
            bio: nextBio,
            avatar_url: nextAvatar,
            favorite_genres: nextGenres,
            onboarding_completed: nextOnboarding,
          },
          { onConflict: 'id' }
        );

      if (error) throw new Error(formatAuthError(error, 'Unable to update profile.'));
      setProfile(nextProfile);
    },
    [profile, settings, user]
  );

  const updateSettings = useCallback(
    async (patch: Partial<UserSettingsRecord>) => {
      const next = { ...settings, ...patch };
      if (isBackendConfigured) {
        const res = await apiRequest<{ settings: UserSettingsRecord }>('/api/settings', {
          method: 'PATCH',
          body: patch,
        });
        setSettings(res.settings);
        return;
      }

      const supabase = getSupabaseClient();

      if (!supabase) {
        if (isProductionMissingSupabase) {
          throw new Error(
            supabaseConfigError ??
              'Supabase is not configured for production. Settings cannot be saved.'
          );
        }
        setSettings(next);
        writeDemoAccountState(profile, next);
        return;
      }

      if (!user) {
        throw new Error('Sign in with a configured Supabase account to save settings.');
      }

      const { error } = await supabase
        .from('user_settings')
        .upsert(
          {
            user_id: user.id,
            private_rooms_default: next.privateRoomsDefault,
            show_listening_activity: next.showListeningActivity,
            allow_friend_requests: next.allowFriendRequests,
            allow_room_invites: next.allowRoomInvites,
            join_notifications: next.joinNotifications,
            reaction_sounds: next.reactionSounds,
            theme_accent: next.themeAccent,
            theme_mode: next.themeMode,
          },
          { onConflict: 'user_id' }
        );

      if (error) throw new Error(formatAuthError(error, 'Unable to update settings.'));
      setSettings(next);
    },
    [profile, settings, user]
  );

  const completeOnboarding = useCallback(
    async (input: CompleteOnboardingInput) => {
      const nextProfile: UserProfileRecord = {
        ...profile,
        displayName: input.displayName.trim() || profile.displayName,
        username: normalizeUsername(input.username || profile.username),
        avatarUrl: input.avatarUrl,
        bio: input.bio.trim(),
        favoriteGenres: input.favoriteGenres,
        onboardingCompleted: true,
      };
      const nextSettings: UserSettingsRecord = {
        ...settings,
        showListeningActivity: input.showListeningActivity,
        allowFriendRequests: input.allowFriendRequests,
        allowRoomInvites: input.allowRoomInvites,
      };

      const usernameErr = validateUsername(nextProfile.username);
      if (usernameErr) throw new Error(usernameErr);

      if (isBackendConfigured) {
        const res = await apiRequest<{
          profile: UserProfileRecord;
          settings: UserSettingsRecord;
        }>('/api/onboarding', {
          method: 'POST',
          body: {
            displayName: nextProfile.displayName,
            username: nextProfile.username,
            avatarUrl: nextProfile.avatarUrl,
            bio: nextProfile.bio,
            favoriteGenres: nextProfile.favoriteGenres,
            showListeningActivity: nextSettings.showListeningActivity,
            allowFriendRequests: nextSettings.allowFriendRequests,
            allowRoomInvites: nextSettings.allowRoomInvites,
            skipped: input.skipped,
          },
        });
        setProfile(res.profile);
        setSettings(res.settings);
        return;
      }

      const supabase = getSupabaseClient();
      if (!supabase) {
        if (isProductionMissingSupabase) {
          throw new Error(
            supabaseConfigError ??
              'Supabase is not configured for production. Onboarding cannot be saved.'
          );
        }
        setProfile(nextProfile);
        setSettings(nextSettings);
        writeDemoAccountState(nextProfile, nextSettings);
        return;
      }

      if (!user) {
        throw new Error('Please sign in to save your onboarding preferences.');
      }

      const [profRes, setRes] = await Promise.all([
        supabase
          .from('profiles')
          .update({
            display_name: nextProfile.displayName,
            username: nextProfile.username,
            avatar_url: nextProfile.avatarUrl,
            bio: nextProfile.bio,
            favorite_genres: nextProfile.favoriteGenres,
            onboarding_completed: true,
          })
          .eq('id', user.id),
        supabase
          .from('user_settings')
          .upsert(
            {
              user_id: user.id,
              private_rooms_default: nextSettings.privateRoomsDefault,
              show_listening_activity: nextSettings.showListeningActivity,
              allow_friend_requests: nextSettings.allowFriendRequests,
              allow_room_invites: nextSettings.allowRoomInvites,
              join_notifications: nextSettings.joinNotifications,
              reaction_sounds: nextSettings.reactionSounds,
              theme_accent: nextSettings.themeAccent,
              theme_mode: nextSettings.themeMode,
            },
            { onConflict: 'user_id' }
          ),
      ]);

      if (profRes.error) throw new Error(formatAuthError(profRes.error, 'Could not save profile.'));
      if (setRes.error) throw new Error(formatAuthError(setRes.error, 'Could not save privacy preferences.'));

      setProfile(nextProfile);
      setSettings(nextSettings);
    },
    [profile, settings, user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        authStatus,
        isDemoMode,
        configError: supabaseConfigError,
        passwordRecoveryPending,
        signedOutExplicitly,
        clearSignedOutExplicitly,
        profile,
        settings,
        signIn,
        signUp,
        resendConfirmationEmail,
        signOut,
        resetPassword,
        updatePassword,
        checkUsernameAvailable,
        updateProfile,
        updateSettings,
        completeOnboarding,
        refreshAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
