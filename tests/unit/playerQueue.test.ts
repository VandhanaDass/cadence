import { describe, expect, it } from 'vitest';
import { pickNextQueueIndex, reorderQueueItems } from '@/lib/playerQueue';
import { SAMPLE_TRACKS } from '@/data/mockUiData';

describe('playerQueue helpers', () => {
  it('avoids immediate repetition when shuffle is enabled', () => {
    for (let current = 0; current < 4; current += 1) {
      const next = pickNextQueueIndex(current, 4, {
        shuffle: true,
        repeat: 'all',
        isAutoEnd: true,
        randomFn: () => 0,
      });
      expect(next).not.toBe(current);
      expect(next).toBeGreaterThanOrEqual(0);
      expect(next).toBeLessThan(4);
    }
  });

  it('handles queue exhaustion on repeat off vs wrap-around on repeat all', () => {
    const exhausted = pickNextQueueIndex(2, 3, {
      shuffle: false,
      repeat: 'off',
      isAutoEnd: true,
    });
    expect(exhausted).toBe(-1);

    const wrappedAuto = pickNextQueueIndex(2, 3, {
      shuffle: false,
      repeat: 'all',
      isAutoEnd: true,
    });
    expect(wrappedAuto).toBe(0);

    const manualNext = pickNextQueueIndex(2, 3, {
      shuffle: false,
      repeat: 'off',
      isAutoEnd: false,
    });
    expect(manualNext).toBe(0);
  });

  it('reorders queue tracks while keeping currentIndex tracking the active track', () => {
    const subset = SAMPLE_TRACKS.slice(0, 4);

    // Active track at index 0 moved to index 2
    const res1 = reorderQueueItems(subset, 0, 0, 2);
    expect(res1.nextCurrentIndex).toBe(2);
    expect(res1.nextQueue[2].id).toBe(subset[0].id);

    // Item before active index (1) moved after active index (2 -> wait: current=2, move 0->3)
    const res2 = reorderQueueItems(subset, 2, 0, 3);
    expect(res2.nextCurrentIndex).toBe(1);
    expect(res2.nextQueue[res2.nextCurrentIndex].id).toBe(subset[2].id);

    // Item after active moved before active
    const res3 = reorderQueueItems(subset, 1, 3, 0);
    expect(res3.nextCurrentIndex).toBe(2);
    expect(res3.nextQueue[res3.nextCurrentIndex].id).toBe(subset[1].id);
  });
});
