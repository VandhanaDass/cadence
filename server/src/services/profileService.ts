import { getUsersCollection } from '../database/mongo.js';
import type { UserProfileEmbedded, UserSettingsEmbedded } from '../models/schemas.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';

export async function getUserProfile(userId: string) {
  const users = getUsersCollection();
  const user = await users.findOne({ _id: userId });
  if (!user) throw new NotFoundError('User profile not found.');
  return {
    id: user._id,
    ...user.profile,
  };
}

export async function updateUserProfile(
  userId: string,
  updates: Partial<UserProfileEmbedded>
) {
  const users = getUsersCollection();
  const existing = await users.findOne({ _id: userId });
  if (!existing) throw new NotFoundError('User profile not found.');

  let nextUsernameNormalized = existing.usernameNormalized;
  if (updates.username && updates.username !== existing.usernameNormalized) {
    const conflict = await users.findOne(
      { usernameNormalized: updates.username, _id: { $ne: userId } },
      { projection: { _id: 1 } }
    );
    if (conflict) {
      throw new ConflictError('That username is already taken.', 'username_taken');
    }
    nextUsernameNormalized = updates.username;
  }

  const nextProfile: UserProfileEmbedded = {
    ...existing.profile,
    ...updates,
    username: nextUsernameNormalized,
  };

  await users.updateOne(
    { _id: userId },
    {
      $set: {
        usernameNormalized: nextUsernameNormalized,
        profile: nextProfile,
        updatedAt: new Date().toISOString(),
      },
    }
  );

  return {
    id: userId,
    ...nextProfile,
  };
}

export async function getUserSettings(userId: string): Promise<UserSettingsEmbedded> {
  const users = getUsersCollection();
  const user = await users.findOne({ _id: userId }, { projection: { settings: 1 } });
  if (!user) throw new NotFoundError('User settings not found.');
  return user.settings;
}

export async function updateUserSettings(
  userId: string,
  updates: Partial<UserSettingsEmbedded>
): Promise<UserSettingsEmbedded> {
  const users = getUsersCollection();
  const existing = await users.findOne({ _id: userId });
  if (!existing) throw new NotFoundError('User settings not found.');

  const nextSettings: UserSettingsEmbedded = {
    ...existing.settings,
    ...updates,
  };

  await users.updateOne(
    { _id: userId },
    {
      $set: {
        settings: nextSettings,
        updatedAt: new Date().toISOString(),
      },
    }
  );

  return nextSettings;
}

export async function completeUserOnboarding(
  userId: string,
  input: {
    displayName: string;
    username: string;
    avatarUrl?: string | null;
    bio: string;
    favoriteGenres: string[];
    showListeningActivity: boolean;
    allowFriendRequests: boolean;
    allowRoomInvites: boolean;
  }
) {
  const users = getUsersCollection();
  const existing = await users.findOne({ _id: userId });
  if (!existing) throw new NotFoundError('User account not found.');

  const nextUsername = input.username.trim().toLowerCase();
  if (nextUsername !== existing.usernameNormalized) {
    const conflict = await users.findOne(
      { usernameNormalized: nextUsername, _id: { $ne: userId } },
      { projection: { _id: 1 } }
    );
    if (conflict) {
      throw new ConflictError('That username is already taken.', 'username_taken');
    }
  }

  const nextProfile: UserProfileEmbedded = {
    username: nextUsername,
    displayName: input.displayName.trim(),
    avatarUrl: input.avatarUrl !== undefined ? input.avatarUrl : existing.profile.avatarUrl,
    bio: input.bio.trim(),
    favoriteGenres: input.favoriteGenres,
    onboardingCompleted: true,
  };

  const nextSettings: UserSettingsEmbedded = {
    ...existing.settings,
    showListeningActivity: input.showListeningActivity,
    allowFriendRequests: input.allowFriendRequests,
    allowRoomInvites: input.allowRoomInvites,
  };

  await users.updateOne(
    { _id: userId },
    {
      $set: {
        usernameNormalized: nextUsername,
        profile: nextProfile,
        settings: nextSettings,
        updatedAt: new Date().toISOString(),
      },
    }
  );

  return {
    profile: { id: userId, ...nextProfile },
    settings: nextSettings,
  };
}
