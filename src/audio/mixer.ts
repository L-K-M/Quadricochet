import { decodePcmWave } from "./pcm-wave";

export interface SoundOptions {
  gain?: number;
  pan?: number;
  rate?: number;
  /** Keep the sample playing until the voice is stopped. */
  loop?: boolean;
}
/** Hard ceiling shared by one-shot cues and continuous voices. */
export const AUDIO_VOICE_LIMIT = 32;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

/**
 * Handle to a persistent voice. Parameter updates are best-effort: a voice
 * that the platform refuses or ends unexpectedly simply reports inactive.
 */
export class MixerVoice {
  private stopped = false;
  private released = false;
  constructor(
    private readonly source: AudioBufferSourceNode,
    private readonly gainNode: GainNode,
    private readonly pannerNode: StereoPannerNode | null,
    private readonly releaseNodes: () => void,
  ) {
    this.source.onended = () => {
      this.stopped = true;
      this.releaseNow();
    };
  }
  get active(): boolean {
    return !this.stopped && !this.released;
  }
  setGain(value: number): void {
    if (this.stopped || !Number.isFinite(value)) return;
    try {
      this.gainNode.gain.value = clamp(value, 0, 1);
    } catch {
      /* The node may already be disconnected. */
    }
  }
  setRate(value: number): void {
    if (this.stopped || !Number.isFinite(value)) return;
    try {
      this.source.playbackRate.value = clamp(value, 0.5, 2);
    } catch {
      /* The node may already be disconnected. */
    }
  }
  setPan(value: number): void {
    if (this.stopped || !Number.isFinite(value) || !this.pannerNode) return;
    try {
      this.pannerNode.pan.value = clamp(value, -1, 1);
    } catch {
      /* The node may already be disconnected. */
    }
  }
  stop(): void {
    if (this.stopped) return;
    this.stopped = true;
    try {
      this.source.stop();
    } catch {
      /* Already stopped. */
    }
    this.releaseNow();
  }
  /** Release a loop over a few milliseconds; it remains counted until ended. */
  fadeStop(): void {
    if (this.stopped) return;
    const context = this.source.context;
    const gain = this.gainNode.gain;
    if (
      !context ||
      typeof gain.setValueAtTime !== "function" ||
      typeof gain.linearRampToValueAtTime !== "function"
    ) {
      this.stop();
      return;
    }
    try {
      const now = context.currentTime;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0, now + 0.015);
      this.stopped = true;
      this.source.stop(now + 0.015);
    } catch {
      this.stopped = false;
      this.stop();
    }
  }
  private releaseNow(): void {
    if (this.released) return;
    this.released = true;
    this.releaseNodes();
  }
}

/** Audio is optional presentation: decoding or playback failures never affect game state. */
export class AudioMixer {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private readonly pendingDecodes = new Set<() => void>();
  private voices = new Set<AudioBufferSourceNode>();
  private voiceHandles = new Map<AudioBufferSourceNode, MixerVoice>();
  private muted = false;
  private volume = 1;
  async unlock(): Promise<boolean> {
    try {
      if (!this.context) {
        const context = new AudioContext();
        try {
          const master = context.createGain();
          master.connect(context.destination);
          master.gain.value = this.muted ? 0 : this.volume;
          this.context = context;
          this.master = master;
        } catch (error) {
          void context.close().catch(() => {});
          throw error;
        }
      }
      const context = this.context;
      await context.resume();
      return this.context === context && context.state === "running";
    } catch {
      return false;
    }
  }
  setVolume(volume: number, muted: boolean): void {
    if (!Number.isFinite(volume)) throw new RangeError("Invalid volume");
    this.muted = muted;
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.master) this.master.gain.value = muted ? 0 : this.volume;
  }
  async load(
    id: string,
    data: ArrayBuffer,
    signal?: AbortSignal,
  ): Promise<boolean> {
    const context = this.context;
    if (!context || signal?.aborted) return false;
    try {
      let decoded = decodePcmWave(context, data);
      if (!decoded) {
        const native = context.decodeAudioData(data.slice(0));
        let cancel: (() => void) | undefined;
        const aborted = new Promise<null>((resolve) => {
          cancel = () => resolve(null);
          this.pendingDecodes.add(cancel);
          signal?.addEventListener("abort", cancel, { once: true });
          if (signal?.aborted || this.context !== context) cancel();
        });
        try {
          decoded = await Promise.race([native, aborted]);
        } finally {
          if (cancel) {
            this.pendingDecodes.delete(cancel);
            signal?.removeEventListener("abort", cancel);
          }
        }
      }
      if (
        !decoded ||
        signal?.aborted ||
        this.context !== context ||
        context.state === "closed"
      )
        return false;
      this.buffers.set(id, decoded);
      return true;
    } catch {
      return false;
    }
  }
  play(id: string, options: SoundOptions = {}): boolean {
    if (!this.canStart(options)) return false;
    const buffer = this.buffers.get(id);
    if (!buffer) return false;
    return this.createVoice(buffer, { ...options, loop: false }) !== null;
  }
  /** Start a persistent looping voice and return a handle, or null if refused. */
  playLoop(id: string, options: SoundOptions = {}): MixerVoice | null {
    if (!this.canStart(options)) return null;
    const buffer = this.buffers.get(id);
    if (!buffer) return null;
    return this.createVoice(buffer, { ...options, loop: true });
  }
  /** Number of voices currently occupying the shared pool. */
  voicesUsed(): number {
    return this.voices.size;
  }
  get isRunning(): boolean {
    return this.context?.state === "running" && !this.muted && this.volume > 0;
  }
  private canStart(options: SoundOptions): boolean {
    if (
      [options.gain, options.pan, options.rate].some(
        (value) => value !== undefined && !Number.isFinite(value),
      )
    )
      return false;
    const context = this.context,
      master = this.master;
    return Boolean(
      context &&
      master &&
      !this.muted &&
      this.volume > 0 &&
      context.state === "running" &&
      this.voices.size < AUDIO_VOICE_LIMIT,
    );
  }
  private createVoice(
    buffer: AudioBuffer,
    options: SoundOptions,
  ): MixerVoice | null {
    const context = this.context,
      master = this.master;
    if (!context || !master) return null;
    let source: AudioBufferSourceNode | null = null,
      gain: GainNode | null = null,
      panner: StereoPannerNode | null = null;
    const cleanup = () => {
      if (source) {
        this.voices.delete(source);
        this.voiceHandles.delete(source);
      }
      for (const node of [source, gain, panner]) {
        try {
          node?.disconnect();
        } catch {
          /* Already disconnected. */
        }
      }
    };
    try {
      source = context.createBufferSource();
      gain = context.createGain();
      panner =
        typeof context.createStereoPanner === "function"
          ? context.createStereoPanner()
          : null;
      source.buffer = buffer;
      source.loop = options.loop === true;
      source.playbackRate.value = clamp(options.rate ?? 1, 0.5, 2);
      gain.gain.value = clamp(options.gain ?? 1, 0, 1);
      if (
        source.loop &&
        typeof gain.gain.setValueAtTime === "function" &&
        typeof gain.gain.linearRampToValueAtTime === "function"
      ) {
        const target = gain.gain.value,
          now = context.currentTime;
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(target, now + 0.015);
      }
      source.connect(gain);
      if (panner) {
        panner.pan.value = clamp(options.pan ?? 0, -1, 1);
        gain.connect(panner);
        panner.connect(master);
      } else gain.connect(master);
      this.voices.add(source);
      const voice = new MixerVoice(source, gain, panner, cleanup);
      source.start();
      if (voice.active) this.voiceHandles.set(source, voice);
      return voice;
    } catch {
      cleanup();
      return null;
    }
  }
  stop(): void {
    for (const voice of [...this.voiceHandles.values()]) voice.stop();
    for (const source of [...this.voices]) {
      try {
        source.stop();
      } catch {
        /* Already stopped. */
      }
    }
    this.voiceHandles.clear();
    this.voices.clear();
  }
  async dispose(): Promise<void> {
    const context = this.context;
    for (const cancel of this.pendingDecodes) cancel();
    this.context = null;
    this.master = null;
    this.stop();
    this.buffers.clear();
    if (context) await context.close();
  }
}
