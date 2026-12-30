import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env.js';
import { getUsersCollection } from '../database/mongo.js';
import {
  DEFAULT_USER_SETTINGS,
  toPublicUser,
  type RefreshTokenRecord,
  type UserDoc,
} from '../models/schemas.js';
import {
  generateOpaqueToken,
  generateUuid,
  hashPassword,
  hashToken,
  verifyPassword,
} from '../utils/crypto.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors.js';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

interface RefreshJwtPayload {
  sub?: string;
  tid?: string;
  type?: string;
}

function issueTokenPair(userId: string): { tokens: TokenPair; record: RefreshTokenRecord } {
  const tokenId = generateUuid();
  const rawSecret = generateOpaqueToken(32);
  const accessToken = jwt.sign(
    { sub: userId, type: 'access' },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_TTL as SignOptions['expiresIn'] }
  );

  const refreshExpiresMs = env.JWT_REFRESH_TTL_DAYS * 86_400_000;
  const refreshToken = jwt.sign(
    { sub: userId, tid: tokenId, sec: rawSecret, type: 'refresh' },
    env.JWT_REFRESH_SECRET,
    { expiresIn: `${env.JWT_REFRESH_TTL_DAYS}d` }
  );

  const now = new Date();
  const record: RefreshTokenRecord = {
    tokenId,
    tokenHash: hashToken(refreshToken),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + refreshExpiresMs).toISOString(),
    revokedAt: null,
  };

  return {
    tokens: { accessToken, refreshToken },
    record,
  };
}

export async function isUsernameAvailable(username: string): Promise<boolean> {
  const normalized = username.trim().toLowerCase();
  if (!normalized) return false;
  const users = getUsersCollection();
  const existing = await users.findOne(
    { usernameNormalized: normalized },
    { projection: { _id: 1 } }
  );
  return !existing;
}

export async function signUpUser(input: {
  fullName: string;
  username: string;
  email: string;
  password: string;
}) {
  const users = getUsersCollection();
  const emailNormalized = input.email.trim().toLowerCase();
  const usernameNormalized = input.username.trim().toLowerCase();

  const existing = await users.findOne(
    {
      $or: [{ emailNormalized }, { usernameNormalized }],
    },
    { projection: { emailNormalized: 1, usernameNormalized: 1 } }
  );

  if (existing) {
    if (existing.emailNormalized === emailNormalized) {
      throw new ConflictError('An account with this email already exists.', 'email_taken');
    }
    throw new ConflictError('That username is already taken.', 'username_taken');
  }

  const userId = generateUuid();
  const now = new Date().toISOString();
  const passwordHash = await hashPassword(input.password);
  const { tokens, record } = issueTokenPair(userId);

  const userDoc: UserDoc = {
    _id: userId,
    email: emailNormalized,
    emailNormalized,
    usernameNormalized,
    passwordHash,
    profile: {
      username: usernameNormalized,
      displayName: input.fullName.trim(),
      avatarUrl: null,
      bio: '',
      onboardingCompleted: false,
      favoriteGenres: [],
    },
    settings: { ...DEFAULT_USER_SETTINGS },
    refreshTokens: [record],
    passwordResetToken: null,
    createdAt: now,
    updatedAt: now,
  };

  await users.insertOne(userDoc);

  return {
    user: toPublicUser(userDoc),
    ...tokens,
  };
}

export async function loginUser(input: { email: string; password: string }) {
  const users = getUsersCollection();
  const emailNormalized = input.email.trim().toLowerCase();
  const user = await users.findOne({ emailNormalized });

  if (!user) {
    throw new UnauthorizedError('Invalid email or password.', 'invalid_credentials');
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw new UnauthorizedError('Invalid email or password.', 'invalid_credentials');
  }

  const { tokens, record } = issueTokenPair(user._id);
  const nowIso = new Date().toISOString();

  // Keep only active, unexpired refresh tokens (capped to last 10 sessions)
  const activeTokens = user.refreshTokens
    .filter((t) => !t.revokedAt && t.expiresAt > nowIso)
    .slice(-9);
  activeTokens.push(record);

  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        refreshTokens: activeTokens,
        updatedAt: nowIso,
      },
    }
  );

  return {
    user: toPublicUser(user),
    ...tokens,
  };
}

export async function rotateRefreshToken(refreshToken: string) {
  let decoded: RefreshJwtPayload;
  try {
    decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as RefreshJwtPayload;
  } catch {
    throw new UnauthorizedError('Refresh token is invalid or expired.', 'invalid_refresh_token');
  }

  if (!decoded.sub || !decoded.tid || decoded.type !== 'refresh') {
    throw new UnauthorizedError('Invalid refresh token payload.', 'invalid_refresh_token');
  }

  const users = getUsersCollection();
  const user = await users.findOne({ _id: decoded.sub });
  if (!user) {
    throw new UnauthorizedError('Account no longer exists.', 'invalid_refresh_token');
  }

  const incomingHash = hashToken(refreshToken);
  const matched = user.refreshTokens.find((t) => t.tokenId === decoded.tid);
  const nowIso = new Date().toISOString();

  // Reuse detection: if token was already revoked, revoke all active refresh tokens
  if (!matched || matched.revokedAt || matched.tokenHash !== incomingHash || matched.expiresAt <= nowIso) {
    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          refreshTokens: [],
          updatedAt: nowIso,
        },
      }
    );
    throw new UnauthorizedError('Refresh token has been revoked or reused.', 'refresh_token_revoked');
  }

  const { tokens, record } = issueTokenPair(user._id);
  const updatedTokens = user.refreshTokens
    .map((t) => (t.tokenId === matched.tokenId ? { ...t, revokedAt: nowIso } : t))
    .filter((t) => (!t.revokedAt && t.expiresAt > nowIso) || t.tokenId === matched.tokenId)
    .slice(-10);
  updatedTokens.push(record);

  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        refreshTokens: updatedTokens,
        updatedAt: nowIso,
      },
    }
  );

  return {
    user: toPublicUser(user),
    ...tokens,
  };
}

export async function logoutUser(userId: string, refreshToken?: string): Promise<void> {
  const users = getUsersCollection();
  const nowIso = new Date().toISOString();

  if (refreshToken) {
    const tokenHash = hashToken(refreshToken);
    await users.updateOne(
      { _id: userId, 'refreshTokens.tokenHash': tokenHash },
      {
        $set: {
          'refreshTokens.$.revokedAt': nowIso,
          updatedAt: nowIso,
        },
      }
    );
    return;
  }

  await users.updateOne(
    { _id: userId },
    {
      $set: {
        refreshTokens: [],
        updatedAt: nowIso,
      },
    }
  );
}

export async function requestPasswordReset(email: string): Promise<{
  accepted: boolean;
  emailDeliveryConfigured: boolean;
  message: string;
}> {
  const users = getUsersCollection();
  const emailNormalized = email.trim().toLowerCase();
  const user = await users.findOne({ emailNormalized }, { projection: { _id: 1 } });

  if (user) {
    const rawToken = generateOpaqueToken(32);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 30 * 60_000).toISOString();

    await users.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordResetToken: {
            tokenHash: hashToken(rawToken),
            requestedAt: now.toISOString(),
            expiresAt,
          },
          updatedAt: now.toISOString(),
        },
      }
    );
  }

  // Honest provider-ready response: no email transport is configured yet.
  return {
    accepted: true,
    emailDeliveryConfigured: false,
    message:
      'Password reset token generated for matching accounts. Configure an email delivery provider in production to dispatch reset links.',
  };
}

export async function resetPasswordWithToken(token: string, newPassword: string): Promise<void> {
  const users = getUsersCollection();
  const tokenHash = hashToken(token);
  const nowIso = new Date().toISOString();

  const user = await users.findOne({
    'passwordResetToken.tokenHash': tokenHash,
    'passwordResetToken.expiresAt': { $gt: nowIso },
  });

  if (!user) {
    throw new BadRequestError('Password reset token is invalid or expired.', 'invalid_reset_token');
  }

  const passwordHash = await hashPassword(newPassword);

  await users.updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash,
        passwordResetToken: null,
        refreshTokens: [],
        updatedAt: nowIso,
      },
    }
  );
}

export async function getAuthenticatedUser(userId: string) {
  const users = getUsersCollection();
  const user = await users.findOne({ _id: userId });
  if (!user) {
    throw new NotFoundError('User account not found.');
  }
  return toPublicUser(user);
}
