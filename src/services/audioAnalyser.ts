export type AnalyserMode = 'idle' | 'realtime' | 'restricted' | 'unsupported';

interface SharedAnalyserState {
  ctx: AudioContext | null;
  analyser: AnalyserNode | null;
  sourceNode: MediaElementAudioSourceNode | null;
  attachedElement: HTMLAudioElement | null;
  bins: Uint8Array<ArrayBuffer> | null;
  mode: AnalyserMode;
}

const shared: SharedAnalyserState = {
  ctx: null,
  analyser: null,
  sourceNode: null,
  attachedElement: null,
  bins: null,
  mode: 'idle',
};

/**
 * Lazily connects a single Web Audio API AudioContext + AnalyserNode to the
 * application's root HTMLAudioElement. Never attaches more than one MediaElementSource.
 */
export function ensureAudioAnalyser(audio: HTMLAudioElement | null): AnalyserMode {
  if (!audio || typeof window === 'undefined') {
    return 'unsupported';
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    shared.mode = 'unsupported';
    return shared.mode;
  }

  try {
    if (!shared.ctx) {
      shared.ctx = new AudioCtx();
      shared.analyser = shared.ctx.createAnalyser();
      shared.analyser.fftSize = 128;
      shared.analyser.smoothingTimeConstant = 0.78;
      shared.bins = new Uint8Array(new ArrayBuffer(shared.analyser.frequencyBinCount));
    }

    if (shared.ctx.state === 'suspended') {
      void shared.ctx.resume().catch(() => {});
    }

    if (shared.attachedElement !== audio && shared.analyser) {
      // A given HTMLMediaElement can only be connected once per page lifetime
      if (!shared.sourceNode) {
        shared.sourceNode = shared.ctx.createMediaElementSource(audio);
        shared.sourceNode.connect(shared.analyser);
        shared.analyser.connect(shared.ctx.destination);
      }
      shared.attachedElement = audio;
    }

    shared.mode = 'realtime';
    return shared.mode;
  } catch {
    shared.mode = 'restricted';
    return shared.mode;
  }
}

/**
 * Samples current frequency spectrum data into the provided buffer (no allocations).
 * Returns { hasSignal, averageEnergy } where averageEnergy is normalized 0..1.
 */
export function sampleFrequencyBins(out: Uint8Array): {
  mode: AnalyserMode;
  averageEnergy: number;
  hasSignal: boolean;
} {
  if (!shared.analyser || !shared.bins || shared.mode !== 'realtime') {
    return { mode: shared.mode, averageEnergy: 0, hasSignal: false };
  }

  try {
    shared.analyser.getByteFrequencyData(shared.bins);
    const len = Math.min(out.length, shared.bins.length);
    let sum = 0;
    let nonZero = false;
    for (let i = 0; i < len; i += 1) {
      const val = shared.bins[i];
      out[i] = val;
      sum += val;
      if (val > 0) nonZero = true;
    }
    const averageEnergy = len > 0 ? sum / (len * 255) : 0;
    return { mode: 'realtime', averageEnergy, hasSignal: nonZero };
  } catch {
    shared.mode = 'restricted';
    return { mode: 'restricted', averageEnergy: 0, hasSignal: false };
  }
}

export function getAnalyserMode(): AnalyserMode {
  return shared.mode;
}

export function getFrequencyBinCount(): number {
  return shared.analyser?.frequencyBinCount ?? 32;
}
