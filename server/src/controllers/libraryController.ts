import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import {
  addLibraryItem,
  addTrackToPlaylist,
  createPlaylist,
  deletePlaylist,
  getLibrarySnapshot,
  getPlaylistById,
  listUserAndPublicPlaylists,
  recordListeningHistory,
  removeLibraryItem,
  removeTrackFromPlaylist,
  reorderPlaylistTracks,
  updatePlaylist,
} from '../services/libraryService.js';

export async function getLibrarySnapshotController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const snapshot = await getLibrarySnapshot(req.userId!);
    res.status(200).json(snapshot);
  } catch (err) {
    next(err);
  }
}

export async function addFavoriteController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await addLibraryItem(req.userId!, String(req.params.trackId), 'favorite');
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function removeFavoriteController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await removeLibraryItem(req.userId!, String(req.params.trackId), 'favorite');
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function addSavedTrackController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await addLibraryItem(req.userId!, String(req.params.trackId), 'saved');
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function removeSavedTrackController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await removeLibraryItem(req.userId!, String(req.params.trackId), 'saved');
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function recordHistoryController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await recordListeningHistory(req.userId!, req.body.trackId);
    res.status(201).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function listPlaylistsController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const playlists = await listUserAndPublicPlaylists(req.userId!);
    res.status(200).json({ playlists });
  } catch (err) {
    next(err);
  }
}

export async function getPlaylistController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const playlist = await getPlaylistById(String(req.params.id), req.userId ?? null);
    res.status(200).json({ playlist });
  } catch (err) {
    next(err);
  }
}

export async function createPlaylistController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const playlist = await createPlaylist(req.userId!, req.body);
    res.status(201).json({ playlist });
  } catch (err) {
    next(err);
  }
}

export async function updatePlaylistController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const playlist = await updatePlaylist(req.userId!, String(req.params.id), req.body);
    res.status(200).json({ playlist });
  } catch (err) {
    next(err);
  }
}

export async function deletePlaylistController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    await deletePlaylist(req.userId!, String(req.params.id));
    res.status(200).json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function addPlaylistTrackController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const playlist = await addTrackToPlaylist(
      req.userId!,
      String(req.params.id),
      req.body.trackId
    );
    res.status(200).json({ playlist });
  } catch (err) {
    next(err);
  }
}

export async function removePlaylistTrackController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const playlist = await removeTrackFromPlaylist(
      req.userId!,
      String(req.params.id),
      String(req.params.trackId)
    );
    res.status(200).json({ playlist });
  } catch (err) {
    next(err);
  }
}

export async function reorderPlaylistTracksController(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const playlist = await reorderPlaylistTracks(
      req.userId!,
      String(req.params.id),
      req.body.orderedTrackIds
    );
    res.status(200).json({ playlist });
  } catch (err) {
    next(err);
  }
}
