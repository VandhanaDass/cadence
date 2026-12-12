import { describe, expect, it } from 'vitest';
import { demoMusicProvider } from '@/services/musicProvider';
import { filterDiscoveryCatalogue } from '@/services/tracksService';

describe('Music Discovery provider & filtering', () => {
  it('labels demo catalogue clearly and avoids fake trending metrics', async () => {
    const data = await demoMusicProvider.loadCatalogue();

    expect(data.source).toBe('demo');
    expect(data.hasRealTrendingMetrics).toBe(false);
    expect(data.providerLabel).toMatch(/Demo Catalogue/i);
    expect(data.tracks.length).toBeGreaterThan(0);
    expect(data.artists.length).toBeGreaterThan(0);
    expect(data.genres.length).toBeGreaterThan(0);
  });

  it('filters tracks, artists, playlists, and genres consistently and supports sorting', async () => {
    const catalogue = await demoMusicProvider.loadCatalogue();

    const byTrackQuery = filterDiscoveryCatalogue(catalogue, { query: 'Moonlit' });
    expect(byTrackQuery.tracks).toHaveLength(1);
    expect(byTrackQuery.tracks[0].title).toBe('Moonlit Cassette');

    const byArtistQuery = filterDiscoveryCatalogue(catalogue, { query: 'Kaito' });
    expect(byArtistQuery.tracks).toHaveLength(1);
    expect(byArtistQuery.artists).toHaveLength(1);
    expect(byArtistQuery.artists[0].name).toBe('Kaito & Solis');

    const byGenre = filterDiscoveryCatalogue(catalogue, { genre: 'Ambient' });
    expect(byGenre.tracks.every((t) => t.genre === 'Ambient')).toBe(true);

    const sortedByTitle = filterDiscoveryCatalogue(catalogue, { sortBy: 'title' });
    const titles = sortedByTitle.tracks.map((t) => t.title);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));

    const emptyRes = filterDiscoveryCatalogue(catalogue, { query: 'xyznonexistent99' });
    expect(emptyRes.totalMatches).toBe(0);
  });
});
