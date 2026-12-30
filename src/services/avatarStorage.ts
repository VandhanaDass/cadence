import { apiRequest } from '@/lib/apiClient';
import { getSupabaseClient } from '@/lib/supabase';
import { isBackendConfigured, isSupabaseConfigured } from '@/lib/env';
import { validateAvatarFile } from '@/lib/authValidation';

export const AVATAR_BUCKET_ID = 'avatars';

export interface AvatarUploadResult {
  avatarUrl: string;
  storageMode: 'supabase' | 'demo-local';
}

function getSafeExtension(file: File): string {
  switch (file.type) {
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'png';
  }
}

/**
 * Validates and uploads a user's avatar image to the 'avatars' Supabase Storage bucket
 * using owner-scoped paths (`${userId}/avatar-${timestamp}.${ext}`).
 * If Supabase is not configured, falls back to a validated local preview data URL.
 */
export async function uploadUserAvatar(
  userId: string,
  file: File
): Promise<AvatarUploadResult> {
  const validationError = validateAvatarFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  if (isBackendConfigured) {
    const res = await apiRequest<{ avatarUrl: string }>('/api/uploads/avatar', {
      method: 'POST',
      headers: { 'Content-Type': file.type },
      body: file,
    });
    return { avatarUrl: res.avatarUrl, storageMode: 'supabase' };
  }

  const supabase = getSupabaseClient();
  if (!supabase || !isSupabaseConfigured) {
    const previewUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Could not read selected image file.'));
      reader.readAsDataURL(file);
    });
    return { avatarUrl: previewUrl, storageMode: 'demo-local' };
  }

  const { data: sessionRes } = await supabase.auth.getUser();
  if (!sessionRes.user || sessionRes.user.id !== userId) {
    throw new Error('You must be signed in to upload your own avatar.');
  }

  const ext = getSafeExtension(file);
  const safePath = `${userId}/avatar-${Date.now()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(AVATAR_BUCKET_ID)
    .upload(safePath, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: true,
    });

  if (uploadError) {
    throw new Error(
      uploadError.message.includes('Bucket not found')
        ? 'Avatar storage bucket "avatars" is not provisioned yet. Apply Migration 007 or create the bucket in Supabase Storage.'
        : uploadError.message
    );
  }

  const { data: publicUrlData } = supabase.storage
    .from(AVATAR_BUCKET_ID)
    .getPublicUrl(safePath);

  return {
    avatarUrl: publicUrlData.publicUrl,
    storageMode: 'supabase',
  };
}
