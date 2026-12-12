import type { PlayerTrack, RepeatMode } from '@/types';

/**
 * Picks the next playable queue index cleanly without repeating the current track
 * when shuffle is enabled and multiple tracks exist.
 */
export function pickNextQueueIndex(
  fromIndex: number,
  queueLength: number,
  options: {
    shuffle: boolean;
    repeat: RepeatMode;
    isAutoEnd: boolean;
    randomFn?: () => number;
  }
): number {
  if (queueLength <= 0) return -1;

  if (options.shuffle && queueLength > 1) {
    const candidates: number[] = [];
    for (let i = 0; i < queueLength; i += 1) {
      if (i !== fromIndex) candidates.push(i);
    }
    const rand = options.randomFn ? options.randomFn() : Math.random();
    const safeIdx = Math.min(candidates.length - 1, Math.max(0, Math.floor(rand * candidates.length)));
    return candidates[safeIdx] ?? 0;
  }

  const next = fromIndex + 1;
  if (next < queueLength) return next;
  if (options.isAutoEnd && options.repeat === 'off') return -1;
  return 0;
}

/**
 * Reorders an item in the queue while keeping currentIndex pointing at the same active track.
 */
export function reorderQueueItems(
  queue: PlayerTrack[],
  currentIndex: number,
  fromIndex: number,
  toIndex: number
): { nextQueue: PlayerTrack[]; nextCurrentIndex: number } {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= queue.length ||
    toIndex >= queue.length ||
    fromIndex === toIndex
  ) {
    return { nextQueue: queue, nextCurrentIndex: currentIndex };
  }

  const nextQueue = [...queue];
  const [moved] = nextQueue.splice(fromIndex, 1);
  if (!moved) {
    return { nextQueue: queue, nextCurrentIndex: currentIndex };
  }
  nextQueue.splice(toIndex, 0, moved);

  let nextCurrentIndex = currentIndex;
  if (currentIndex === fromIndex) {
    nextCurrentIndex = toIndex;
  } else if (fromIndex < currentIndex && toIndex >= currentIndex) {
    nextCurrentIndex = currentIndex - 1;
  } else if (fromIndex > currentIndex && toIndex <= currentIndex) {
    nextCurrentIndex = currentIndex + 1;
  }

  return { nextQueue, nextCurrentIndex };
}
