import type { NextFunction, Request, Response } from 'express';
import { listTracks, upsertYouTubeTrack } from '../services/tracksService.js';
import { searchYouTubeCatalog } from '../services/youtubeService.js';

export async function youtubeSearchController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await searchYouTubeCatalog({
      q: typeof req.query.q === 'string' ? req.query.q : '',
      pageToken: typeof req.query.pageToken === 'string' ? req.query.pageToken : null,
      maxResults: req.query.maxResults ? Number(req.query.maxResults) : 12,
      relevanceLanguage:
        typeof req.query.relevanceLanguage === 'string' ? req.query.relevanceLanguage : null,
    });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function listTracksController(req: Request, res: Response, next: NextFunction) {
  try {
    const tracks = await listTracks({
      genre: typeof req.query.genre === 'string' ? req.query.genre : undefined,
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 50,
    });
    res.status(200).json({ tracks });
  } catch (err) {
    next(err);
  }
}

export async function upsertYouTubeTrackController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const track = await upsertYouTubeTrack(req.body);
    res.status(200).json({ track });
  } catch (err) {
    next(err);
  }
}
