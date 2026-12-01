import { AUDIO_VOICE_LIMIT, AudioMixer, MixerVoice } from "./mixer";

/** Authoritative per-ball presentation state, sampled once per rendered frame. */
export interface RollingBallSnapshot {
  /** Stable simulation ball/token id; its voice follows the id across frames. */
  id: string;
  /** Screen/world x position in metres, used for stereo panning. */
  x: number;
  /** Surface speed in m/s. */
  speed: number;
  /** True while the ball is supported by a rolling surface. */
  grounded: boolean;
  /** False when the ball is paused, captured, draining or otherwise silent. */
  rolling: boolean;
}

export interface RollingAudioOptions {
  /** Already-loaded sample id registered with the mixer. */
  sampleId: string;
  /** Speed mapped to maximum gain and rate. */
  maxSpeed?: number;
  /** Speeds at or below this are silent. */
  minSpeed?: number;
  /** Ceiling on simultaneous rolling voices. */
  maxVoices?: number;
  /** Playback rate at minSpeed. */
  minRate?: number;
  /** Playback rate at maxSpeed. */
  maxRate?: number;
  /** Peak gain at maxSpeed. */
  gain?: number;
  /** Fraction of peak gain retained at minSpeed. */
  gainFloor?: number;
  /** Screen-x distance mapped to full left/right pan. */
  panRange?: number;
  /** Fraction moved toward each new target per update (0..1). */
  smoothing?: number;
}

interface RollingVoice {
  readonly voice: MixerVoice;
  gain: number;
  rate: number;
  pan: number;
  lastGroundedMs: number;
  fadeOriginGain: number | null;
}

const DEFAULTS = {
  maxSpeed: 2,
  minSpeed: 0.05,
  maxVoices: 8,
  minRate: 0.7,
  maxRate: 1.5,
  gain: 0.45,
  gainFloor: 0.25,
  panRange: 1.2,
  smoothing: 0.25,
} as const;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/**
 * Continuous rolling sound driven by authoritative presentation snapshots.
 *
 * One looping voice per stable ball id, shared with the mixer's 32-voice pool.
 * Every entry point is defensive: denied, muted or unavailable Web Audio
 * produces silence and never throws into the render loop.
 */
export class RollingAudio {
  private readonly sampleId: string;
  private readonly maxSpeed: number;
  private readonly minSpeed: number;
  private readonly maxVoices: number;
  private readonly minRate: number;
  private readonly maxRate: number;
  private readonly gain: number;
  private readonly gainFloor: number;
  private readonly panRange: number;
  private readonly smoothing: number;
  private readonly voices = new Map<string, RollingVoice>();
  private paused = false;
  private disposed = false;
  private lastUpdateMs: number | null = null;

  constructor(
    private readonly mixer: AudioMixer,
    options: RollingAudioOptions,
  ) {
    if (!options || typeof options.sampleId !== "string" || !options.sampleId)
      throw new RangeError("Rolling sample id is required");
    this.sampleId = options.sampleId;
    this.maxSpeed = positive(options.maxSpeed, DEFAULTS.maxSpeed);
    this.minSpeed = nonNegative(options.minSpeed, DEFAULTS.minSpeed);
    if (this.minSpeed >= this.maxSpeed)
      throw new RangeError("minSpeed must be below maxSpeed");
    this.maxVoices = integer(options.maxVoices, DEFAULTS.maxVoices, 1);
    this.minRate = positive(options.minRate, DEFAULTS.minRate);
    this.maxRate = positive(options.maxRate, DEFAULTS.maxRate);
    if (this.minRate > this.maxRate)
      throw new RangeError("minRate must not exceed maxRate");
    this.gain = positive(options.gain, DEFAULTS.gain);
    this.gainFloor = clamp(
      numberOr(options.gainFloor, DEFAULTS.gainFloor),
      0,
      1,
    );
    this.panRange = positive(options.panRange, DEFAULTS.panRange);
    this.smoothing = clamp(
      numberOr(options.smoothing, DEFAULTS.smoothing),
      0,
      1,
    );
  }

  /** Number of rolling voices currently sounding. */
  get activeVoices(): number {
    return this.disposed ? 0 : this.voices.size;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  /**
   * Apply one authoritative snapshot set. Balls absent from the set, or
   * flagged not grounded/rolling, stop immediately so no loop goes stale.
   */
  update(
    snapshots: Iterable<RollingBallSnapshot>,
    nowMs = performance.now(),
  ): void {
    if (this.disposed || this.paused) return;
    if (!Number.isFinite(nowMs)) return;
    const elapsed =
      this.lastUpdateMs === null
        ? 1000 / 60
        : clamp(nowMs - this.lastUpdateMs, 0, 250);
    this.lastUpdateMs = nowMs;
    const smoothing = 1 - Math.pow(1 - this.smoothing, elapsed / (1000 / 60));
    const active = new Map<
      string,
      { x: number; speed: number; fading: boolean }
    >();
    for (const snapshot of snapshots) {
      if (
        !snapshot ||
        typeof snapshot.id !== "string" ||
        !snapshot.id ||
        active.has(snapshot.id)
      )
        continue;
      const { x, speed, grounded, rolling } = snapshot;
      if (!rolling || !Number.isFinite(x) || !Number.isFinite(speed)) continue;
      const existing = this.voices.get(snapshot.id);
      if (!grounded) {
        if (
          existing &&
          existing.voice.active &&
          nowMs >= existing.lastGroundedMs &&
          nowMs - existing.lastGroundedMs <= 80
        )
          active.set(snapshot.id, { x, speed: 0, fading: true });
        continue;
      }
      if (speed <= this.minSpeed * (existing ? 0.7 : 1)) continue;
      active.set(snapshot.id, { x, speed, fading: false });
    }
    for (const [id, entry] of this.voices)
      if (!entry.voice.active) this.voices.delete(id);
    // Highest speeds keep their voices first when the shared pool is tight.
    const ordered = [...active.entries()].sort(
      (a, b) => b[1].speed - a[1].speed || (a[0] < b[0] ? -1 : 1),
    );
    const external = Math.max(0, this.mixer.voicesUsed() - this.voices.size);
    const allowance = Math.max(
      0,
      Math.min(this.maxVoices, AUDIO_VOICE_LIMIT - external),
    );
    // Preserve existing eligible loops before admitting new ones, so cue
    // preemption does not immediately restart one and evict a second ball.
    const retained = [...this.voices.entries()]
      .filter(([id]) => active.has(id))
      .sort((a, b) => b[1].gain - a[1].gain || (a[0] < b[0] ? -1 : 1));
    const keep = new Set(retained.slice(0, allowance).map(([id]) => id));
    for (const [id] of ordered) if (keep.size < allowance) keep.add(id);
    for (const [id, entry] of [...this.voices]) {
      if (!keep.has(id)) {
        entry.voice.fadeStop();
        this.voices.delete(id);
      }
    }
    let budget = Math.max(0, allowance - this.voices.size);
    for (const [id, { x, speed, fading }] of ordered) {
      if (!keep.has(id)) continue;
      let entry = this.voices.get(id);
      if (!entry || !entry.voice.active) {
        if (!entry) {
          if (budget <= 0) continue;
          budget -= 1;
        } else {
          entry.voice.stop();
          this.voices.delete(id);
        }
        const voice = this.mixer.playLoop(this.sampleId, {
          loop: true,
          gain: this.targetGain(speed),
          rate: this.targetRate(speed),
          pan: this.targetPan(x),
        });
        if (!voice) continue; // Denied/unavailable/capped: retry next update.
        entry = {
          voice,
          gain: this.targetGain(speed),
          rate: this.targetRate(speed),
          pan: this.targetPan(x),
          lastGroundedMs: nowMs,
          fadeOriginGain: null,
        };
        this.voices.set(id, entry);
      }
      if (!fading) {
        entry.lastGroundedMs = nowMs;
        entry.fadeOriginGain = null;
      }
      const targetGain = fading ? 0 : this.targetGain(speed),
        targetRate = fading ? entry.rate : this.targetRate(speed),
        targetPan = this.targetPan(x);
      if (fading) {
        entry.fadeOriginGain ??= entry.gain;
        entry.gain = Math.min(
          entry.gain,
          entry.fadeOriginGain *
            Math.max(0, 1 - (nowMs - entry.lastGroundedMs) / 80),
        );
      } else entry.gain += (targetGain - entry.gain) * smoothing;
      entry.rate += (targetRate - entry.rate) * smoothing;
      entry.pan += (targetPan - entry.pan) * smoothing;
      entry.voice.setGain(entry.gain);
      entry.voice.setRate(entry.rate);
      entry.voice.setPan(entry.pan);
    }
  }

  /** Make room for a one-shot event when the shared pool is full. */
  releaseQuietest(): boolean {
    let candidate: [string, RollingVoice] | undefined;
    for (const item of this.voices) {
      if (
        !candidate ||
        item[1].gain < candidate[1].gain ||
        (item[1].gain === candidate[1].gain && item[0] < candidate[0])
      )
        candidate = item;
    }
    if (!candidate) return false;
    candidate[1].voice.stop();
    this.voices.delete(candidate[0]);
    return true;
  }

  /** Silence every rolling voice while paused; updates resume afterwards. */
  setPaused(paused: boolean): void {
    if (this.disposed || this.paused === paused) return;
    this.paused = paused;
    if (paused) this.stopInternal();
  }

  /** Stop all rolling voices without disposing the controller. */
  stop(): void {
    if (this.disposed) return;
    this.stopInternal();
  }

  /** Stop all voices and refuse further updates. Idempotent. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.paused = true;
    this.stopInternal();
  }

  private stopInternal(): void {
    for (const entry of this.voices.values()) entry.voice.stop();
    this.voices.clear();
    this.lastUpdateMs = null;
  }

  private targetGain(speed: number): number {
    const t = this.speedFactor(speed);
    return this.gain * (this.gainFloor + (1 - this.gainFloor) * t);
  }

  private targetRate(speed: number): number {
    return (
      this.minRate + (this.maxRate - this.minRate) * this.speedFactor(speed)
    );
  }

  private targetPan(x: number): number {
    return clamp(x / this.panRange, -1, 1);
  }

  private speedFactor(speed: number): number {
    const span = Math.max(1e-6, this.maxSpeed - this.minSpeed);
    return clamp((speed - this.minSpeed) / span, 0, 1);
  }
}

function numberOr(value: number | undefined, fallback: number): number {
  return value === undefined || !Number.isFinite(value) ? fallback : value;
}

function positive(value: number | undefined, fallback: number): number {
  const resolved = numberOr(value, fallback);
  if (resolved <= 0) throw new RangeError("Expected a positive number");
  return resolved;
}

function nonNegative(value: number | undefined, fallback: number): number {
  const resolved = numberOr(value, fallback);
  if (resolved < 0) throw new RangeError("Expected a non-negative number");
  return resolved;
}

function integer(
  value: number | undefined,
  fallback: number,
  min: number,
): number {
  const resolved = numberOr(value, fallback);
  if (!Number.isInteger(resolved) || resolved < min)
    throw new RangeError(`Expected an integer of at least ${min}`);
  return resolved;
}
