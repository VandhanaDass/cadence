import { getTracksCollection } from '../database/mongo.js';
import { toPublicTrack, type TrackDoc } from '../models/schemas.js';
import { generateUuid } from '../utils/crypto.js';

export async function listTracks(params: { genre?: string; q?: string; limit?: number }) {
  const tracks = getTracksCollection();
  const filter: Record<string, unknown> = {};

  if (params.genre && params.genre.trim()) {
    filter.genre = params.genre.trim();
  }

  if (params.q && params.q.trim()) {
    filter.$text = { $search: params.q.trim() };
  }

  const limit = Math.min(Math.max(Number(params.limit) || 50, 1), 100);
  const docs = await tracks.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  return docs.map(toPublicTrack);
}

export async function upsertYouTubeTrack(input: {
  youtubeVideoId: string;
  title: string;
  artistName: string;
  album: string;
  genre: string;
  durationSeconds: number;
  artworkUrl?: string | null;
  youtubeUrl?: string;
  embeddable: boolean;
  publishedAt?: string | null;
  languageTag?: string | null;
}) {
  const tracks = getTracksCollection();
  const now = new Date().toISOString();
  const existing = await tracks.findOne({ youtubeVideoId: input.youtubeVideoId });

  if (existing) {
    const updated: TrackDoc = {
      ...existing,
      title: input.title,
      artistName: input.artistName,
      album: input.album,
      genre: input.genre,
      durationSeconds: input.durationSeconds,
      artworkUrl: input.artworkUrl ?? existing.artworkUrl,
      youtubeUrl: input.youtubeUrl ?? existing.youtubeUrl,
      embeddable: input.embeddable,
      publishedAt: input.publishedAt ?? existing.publishedAt,
      languageTag: input.languageTag ?? existing.languageTag,
      updatedAt: now,
    };

    await tracks.updateOne(
      { _id: existing._id },
      {
        $set: {
          title: updated.title,
          artistName: updated.artistName,
          album: updated.album,
          genre: updated.genre,
          durationSeconds: updated.durationSeconds,
          artworkUrl: updated.artworkUrl,
          youtubeUrl: updated.youtubeUrl,
          embeddable: updated.embeddable,
          publishedAt: updated.publishedAt,
          languageTag: updated.languageTag,
          updatedAt: now,
        },
      }
    );

    return toPublicTrack(updated);
  }

  const doc: TrackDoc = {
    _id: generateUuid(),
    title: input.title,
    artistName: input.artistName,
    album: input.album,
    genre: input.genre,
    durationSeconds: input.durationSeconds,
    bpm: 110,
    artworkUrl: input.artworkUrl ?? null,
    audioUrl: '',
    gradientFrom: '#1E1B4B',
    gradientTo: '#F59E0B',
    sourceNote: 'YouTube Data API v3',
    provider: 'youtube',
    youtubeVideoId: input.youtubeVideoId,
    youtubeUrl: input.youtubeUrl ?? `https://www.youtube.com/watch?v=${input.youtubeVideoId}`,
    embeddable: input.embeddable,
    publishedAt: input.publishedAt ?? null,
    languageTag: input.languageTag ?? null,
    createdAt: now,
    updatedAt: now,
  };

  await tracks.insertOne(doc);
  return toPublicTrack(doc);
}
