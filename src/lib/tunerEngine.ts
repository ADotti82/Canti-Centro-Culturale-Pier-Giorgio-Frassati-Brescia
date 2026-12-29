import type {TunerNotation} from './types';

export const NOTE_NAMES_IT = [
  'DO',
  'DO#',
  'RE',
  'MIb',
  'MI',
  'FA',
  'FA#',
  'SOL',
  'LAb',
  'LA',
  'SIb',
  'SI',
] as const;

export const NOTE_NAMES_INTL = [
  'C',
  'C#',
  'D',
  'Eb',
  'E',
  'F',
  'F#',
  'G',
  'Ab',
  'A',
  'Bb',
  'B',
] as const;

export interface GuitarStringDef {
  stringNumber: 6 | 5 | 4 | 3 | 2 | 1;
  midi: number;
}

export interface GuitarTuningPreset {
  id: string;
  name: string;
  subtitle: string;
  strings: GuitarStringDef[];
}

export const GUITAR_TUNINGS: GuitarTuningPreset[] = [
  {
    id: 'standard',
    name: 'Standard',
    subtitle: 'Accordatura classica 6 corde',
    strings: [
      {stringNumber: 6, midi: 40}, // E2
      {stringNumber: 5, midi: 45}, // A2
      {stringNumber: 4, midi: 50}, // D3
      {stringNumber: 3, midi: 55}, // G3
      {stringNumber: 2, midi: 59}, // B3
      {stringNumber: 1, midi: 64}, // E4
    ],
  },
  {
    id: 'drop-d',
    name: 'Drop D',
    subtitle: '6ª corda abbassata a RE',
    strings: [
      {stringNumber: 6, midi: 38}, // D2
      {stringNumber: 5, midi: 45}, // A2
      {stringNumber: 4, midi: 50}, // D3
      {stringNumber: 3, midi: 55}, // G3
      {stringNumber: 2, midi: 59}, // B3
      {stringNumber: 1, midi: 64}, // E4
    ],
  },
  {
    id: 'half-step-down',
    name: 'Mezzo tono sotto (MIb)',
    subtitle: 'Tutte le corde −1 semitono',
    strings: [
      {stringNumber: 6, midi: 39}, // Eb2
      {stringNumber: 5, midi: 44}, // Ab2
      {stringNumber: 4, midi: 49}, // Db3
      {stringNumber: 3, midi: 54}, // Gb3
      {stringNumber: 2, midi: 58}, // Bb3
      {stringNumber: 1, midi: 63}, // Eb4
    ],
  },
  {
    id: 'dadgad',
    name: 'DADGAD',
    subtitle: 'Accordatura modale acustica',
    strings: [
      {stringNumber: 6, midi: 38}, // D2
      {stringNumber: 5, midi: 45}, // A2
      {stringNumber: 4, midi: 50}, // D3
      {stringNumber: 3, midi: 55}, // G3
      {stringNumber: 2, midi: 57}, // A3
      {stringNumber: 1, midi: 62}, // D4
    ],
  },
  {
    id: 'open-g',
    name: 'Open G (SOL aperto)',
    subtitle: 'Accordo di SOL maggiore a vuoto',
    strings: [
      {stringNumber: 6, midi: 38}, // D2
      {stringNumber: 5, midi: 43}, // G2
      {stringNumber: 4, midi: 50}, // D3
      {stringNumber: 3, midi: 55}, // G3
      {stringNumber: 2, midi: 59}, // B3
      {stringNumber: 1, midi: 62}, // D4
    ],
  },
];

export function midiToFrequency(midi: number, referenceA4 = 440): number {
  return referenceA4 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidiFloat(frequency: number, referenceA4 = 440): number {
  return 69 + 12 * Math.log2(frequency / referenceA4);
}

export function formatNoteName(
  midi: number,
  notation: TunerNotation,
): {name: string; octave: number; full: string} {
  const index = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const name = notation === 'it' ? NOTE_NAMES_IT[index] : NOTE_NAMES_INTL[index];
  return {name, octave, full: `${name}${octave}`};
}

export interface PitchReading {
  frequency: number;
  midi: number;
  cents: number; // -50 .. +50 (or wider when locked to a target string)
  rms: number;
  clarity: number; // 0..1
}

export function analyzeFrequency(
  frequency: number,
  referenceA4 = 440,
  lockedMidi: number | null = null,
): {midi: number; cents: number; targetFrequency: number} {
  const midiFloat = frequencyToMidiFloat(frequency, referenceA4);
  const nearestMidi = lockedMidi !== null ? lockedMidi : Math.round(midiFloat);
  const rawCents = (midiFloat - nearestMidi) * 100;
  return {
    midi: nearestMidi,
    cents: Math.round(rawCents * 10) / 10,
    targetFrequency: midiToFrequency(nearestMidi, referenceA4),
  };
}

export function findClosestGuitarString(
  frequency: number,
  tuning: GuitarTuningPreset,
  referenceA4 = 440,
): {stringDef: GuitarStringDef; cents: number; targetFrequency: number} {
  const midiFloat = frequencyToMidiFloat(frequency, referenceA4);
  let best = tuning.strings[0];
  let bestDiff = Infinity;

  for (const s of tuning.strings) {
    const diff = Math.abs(midiFloat - s.midi);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = s;
    }
  }

  const cents = (midiFloat - best.midi) * 100;
  return {
    stringDef: best,
    cents: Math.round(cents * 10) / 10,
    targetFrequency: midiToFrequency(best.midi, referenceA4),
  };
}

/**
 * High-precision YIN pitch detector (cumulative mean normalized difference + parabolic interpolation).
 * Accurately tracks acoustic guitar low strings (down to ~60 Hz) without FFT bin limitations.
 */
export function detectPitchYIN(
  buffer: Float32Array,
  sampleRate: number,
  options?: {minFreq?: number; maxFreq?: number; rmsThreshold?: number; yinThreshold?: number},
): {frequency: number; clarity: number; rms: number} | null {
  const minFreq = options?.minFreq ?? 60;
  const maxFreq = options?.maxFreq ?? 1200;
  const rmsThreshold = options?.rmsThreshold ?? 0.008;
  const yinThreshold = options?.yinThreshold ?? 0.16;

  // 1. Compute RMS energy to reject silence/ambient hiss
  let sumSq = 0;
  for (let i = 0; i < buffer.length; i++) {
    const v = buffer[i];
    sumSq += v * v;
  }
  const rms = Math.sqrt(sumSq / buffer.length);
  if (rms < rmsThreshold) {
    return null;
  }

  const halfLen = Math.floor(buffer.length / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(halfLen - 1, Math.ceil(sampleRate / minFreq));
  if (maxTau <= minTau) return null;

  const yinBuffer = new Float32Array(maxTau + 1);

  // 2. Difference function d(tau)
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < halfLen; i++) {
      const delta = buffer[i] - buffer[i + tau];
      sum += delta * delta;
    }
    yinBuffer[tau] = sum;
  }

  // 3. Cumulative mean normalized difference d'(tau)
  yinBuffer[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += yinBuffer[tau];
    yinBuffer[tau] = runningSum > 0 ? (yinBuffer[tau] * tau) / runningSum : 1;
  }

  // 4. Absolute threshold search (first local minimum below threshold)
  let tauEstimate = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (yinBuffer[tau] < yinThreshold) {
      while (tau + 1 <= maxTau && yinBuffer[tau + 1] < yinBuffer[tau]) {
        tau++;
      }
      tauEstimate = tau;
      break;
    }
  }

  if (tauEstimate === -1) {
    return null;
  }

  // 5. Parabolic interpolation around tauEstimate for sub-sample accuracy
  let betterTau = tauEstimate;
  if (tauEstimate > 1 && tauEstimate < maxTau) {
    const s0 = yinBuffer[tauEstimate - 1];
    const s1 = yinBuffer[tauEstimate];
    const s2 = yinBuffer[tauEstimate + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-9) {
      betterTau = tauEstimate + (s2 - s0) / denom;
    }
  }

  const frequency = sampleRate / betterTau;
  if (!Number.isFinite(frequency) || frequency < minFreq || frequency > maxFreq) {
    return null;
  }

  const clarity = Math.max(0, Math.min(1, 1 - yinBuffer[tauEstimate]));
  return {frequency, clarity, rms};
}

/**
 * Pure Web Audio API reference tone synthesizer (100% offline, warm string-like tone, zero clicks).
 */
export class ReferenceTonePlayer {
  private ctx: AudioContext | null = null;
  private activeNodes: {
    osc1: OscillatorNode;
    osc2: OscillatorNode;
    osc3: OscillatorNode;
    masterGain: GainNode;
  } | null = null;
  private stopTimer: number | null = null;

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public play(frequency: number, sustained = false, onEnded?: () => void): void {
    this.stop();
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(2600, frequency * 6), now);
    filter.Q.setValueAtTime(1.1, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.28, now + 0.03);

    // Fundamental + warm 2nd & 3rd harmonics (plucked acoustic string character)
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(frequency, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(frequency * 2, now);
    const gain2 = ctx.createGain();
    gain2.gain.setValueAtTime(0.22, now);

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(frequency * 3, now);
    const gain3 = ctx.createGain();
    gain3.gain.setValueAtTime(0.08, now);

    osc1.connect(filter);
    osc2.connect(gain2);
    gain2.connect(filter);
    osc3.connect(gain3);
    gain3.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);

    this.activeNodes = {osc1, osc2, osc3, masterGain};

    if (!sustained) {
      // Natural acoustic decay over 3.2 seconds
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
      this.stopTimer = window.setTimeout(() => {
        this.stop();
        onEnded?.();
      }, 3250);
    }
  }

  public stop(): void {
    if (this.stopTimer !== null) {
      window.clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
    if (!this.activeNodes || !this.ctx) return;
    const {osc1, osc2, osc3, masterGain} = this.activeNodes;
    this.activeNodes = null;
    try {
      const now = this.ctx.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
      masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      osc1.stop(now + 0.05);
      osc2.stop(now + 0.05);
      osc3.stop(now + 0.05);
    } catch {
      // Ignore already-stopped oscillators
    }
  }

  public dispose(): void {
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
