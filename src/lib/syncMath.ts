import type { PlaybackStatus } from '@/types';

/**
 * Minimum drift (in seconds) before correcting a participant's local audio
 * position. Avoids micro-seeking stutter from normal network/timer jitter.
 */
export const DRIFT_CORRECTION_THRESHOLD_SEC = 0.75;

/**
 * Computes the expected playback position at `nowMs` from an authoritative
 * server snapshot `{ positionSeconds, status, serverTimestamp }`.
 */
export function computeExpectedPosition(
  positionSeconds: number,
  status: PlaybackStatus,
  serverTimestampIso: string,
  nowMs: number = Date.now(),
  serverClockOffsetMs = 0,
  durationSeconds?: number
): number {
  const basePos = Number.isFinite(positionSeconds) ? Math.max(0, positionSeconds) : 0;
  if (status !== 'playing') {
    return durationSeconds && durationSeconds > 0 ? Math.min(basePos, durationSeconds) : basePos;
  }

  const parsedMs = Date.parse(serverTimestampIso);
  if (!Number.isFinite(parsedMs)) {
    return basePos;
  }

  const estimatedServerNowMs = nowMs + serverClockOffsetMs;
  const elapsedSeconds = Math.max(0, (estimatedServerNowMs - parsedMs) / 1000);
  const expected = basePos + elapsedSeconds;

  if (durationSeconds && durationSeconds > 0) {
    return Math.min(expected, durationSeconds);
  }
  return expected;
}

/**
 * Returns true if the difference between local and expected position warrants
 * a corrective seek.
 */
export function shouldCorrectDrift(
  localPositionSec: number,
  expectedPositionSec: number,
  thresholdSec: number = DRIFT_CORRECTION_THRESHOLD_SEC
): boolean {
  if (!Number.isFinite(localPositionSec) || !Number.isFinite(expectedPositionSec)) {
    return false;
  }
  return Math.abs(expectedPositionSec - localPositionSec) > thresholdSec;
}
