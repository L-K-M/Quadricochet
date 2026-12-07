const audioBase = `${import.meta.env.BASE_URL}assets/audio/`;
const clickUrl = `${audioBase}mech-click.wav`;
const clankUrl = `${audioBase}metal-clank.wav`;
const ratchetUrl = `${audioBase}ratchet.wav`;
const clickOpusUrl = `${audioBase}mech-click.opus`;
const clankOpusUrl = `${audioBase}metal-clank.opus`;
const ratchetOpusUrl = `${audioBase}ratchet.opus`;
const launchUrl = `${audioBase}launch-click.wav`;
const launchOpusUrl = `${audioBase}launch-click.opus`;
const targetUrl = `${audioBase}target-tap.wav`;
const targetOpusUrl = `${audioBase}target-tap.opus`;
const drainUrl = `${audioBase}drain-drop.wav`;
const drainOpusUrl = `${audioBase}drain-drop.opus`;
const bankUrl = `${audioBase}bank-chime.wav`;
const bankOpusUrl = `${audioBase}bank-chime.opus`;
const rollingUrl = `${audioBase}rolling-noise.wav`;
const rollingOpusUrl = `${audioBase}rolling-noise.opus`;
const flipperUrl = `${audioBase}flipper-recording.wav`;
const flipperOpusUrl = `${audioBase}flipper-recording.opus`;
import type { PresentationCue } from "../simulation/game";
import type { Preferences } from "../settings/preferences";
import { AUDIO_VOICE_LIMIT, AudioMixer } from "./mixer";
import { loadSound } from "./load-sound";
import { JUKEBOX, JukeboxMusic } from "./music";
import { RollingAudio, type RollingBallSnapshot } from "./rolling-audio";

const sounds: Record<PresentationCue["kind"], string> = {
  flipper: "flipper",
  launch: "launch",
  impact: "clank",
  target: "target",
  spinner: "ratchet",
  drain: "drain",
  bank: "bank",
  gate: "click",
  "target-reset": "clank",
  trough: "ratchet",
  ramp: "bank",
};

/** Draft sound presentation, deliberately independent of the simulation clock. */
export class GameAudio {
  private readonly abort = new AbortController();
  private readonly last = new Map<string, number>();
  private disposed = false;
  private readonly loaded = new Set<string>();
  private pending: Promise<void> | null = null;
  private readonly rolling: RollingAudio;
  private readonly mechanicalVolume: number;
  private muted: boolean;
  private readonly music: JukeboxMusic | null;
  constructor(
    preferences: Preferences,
    private readonly mixer = new AudioMixer(),
  ) {
    this.mechanicalVolume = preferences.master * preferences.mechanical;
    this.muted = preferences.muted;
    let music: JukeboxMusic | null = null;
    try {
      if (typeof Audio === "function")
        music = new JukeboxMusic(
          new Audio(),
          JUKEBOX,
          preferences.master * preferences.music,
          preferences.muted,
        );
    } catch {
      // Media elements are optional; the match runs without music.
    }
    this.music = music;
    this.rolling = new RollingAudio(this.mixer, { sampleId: "rolling" });
    this.mixer.setVolume(this.mechanicalVolume, this.muted);
    this.unlock();
  }
  unlock(): void {
    if (this.disposed) return;
    this.music?.retry();
    // Call resume during every gesture, even if an earlier autoplay attempt
    // is still pending. Only the asset loads themselves are deduplicated.
    void this.mixer.unlock().then((running) => {
      if (!running || this.disposed || this.pending) return;
      this.pending = this.initialize()
        .catch(() => {})
        .finally(() => {
          this.pending = null;
        });
    });
  }
  private async initialize(): Promise<void> {
    if (this.disposed) return;
    await Promise.all(
      (
        [
          ["click", [clickOpusUrl, clickUrl]],
          ["flipper", [flipperOpusUrl, flipperUrl]],
          ["clank", [clankOpusUrl, clankUrl]],
          ["ratchet", [ratchetOpusUrl, ratchetUrl]],
          ["launch", [launchOpusUrl, launchUrl]],
          ["target", [targetOpusUrl, targetUrl]],
          ["drain", [drainOpusUrl, drainUrl]],
          ["bank", [bankOpusUrl, bankUrl]],
          ["rolling", [rollingOpusUrl, rollingUrl]],
        ] as const
      ).map(async ([id, urls]) => {
        if (this.loaded.has(id)) return;
        if (
          await loadSound(
            urls,
            (data, signal) => this.mixer.load(id, data, signal),
            () => !this.disposed,
            fetch,
            this.abort.signal,
          )
        )
          this.loaded.add(id);
      }),
    );
  }
  play(cues: readonly PresentationCue[]): void {
    if (this.disposed) return;
    for (const cue of cues) {
      const key = `${cue.kind}:${cue.source}`;
      const last = this.last.get(key) ?? -Infinity;
      if (cue.tick - last < 6) continue;
      const options = {
        gain: Math.max(0.18, Math.min(0.75, cue.strength * 0.65)),
        pan: Math.max(-0.6, Math.min(0.6, cue.x / 2)),
        rate: 1,
      };
      let played = this.mixer.play(sounds[cue.kind], options);
      if (
        !played &&
        this.loaded.has(sounds[cue.kind]) &&
        this.mixer.voicesUsed() >= AUDIO_VOICE_LIMIT &&
        this.rolling.releaseQuietest()
      )
        played = this.mixer.play(sounds[cue.kind], options);
      if (played) {
        if (!this.last.has(key) && this.last.size >= 128) {
          const oldest = this.last.keys().next().value;
          if (oldest !== undefined) this.last.delete(oldest);
        }
        this.last.set(key, cue.tick);
      }
    }
  }
  get needsRollingTelemetry(): boolean {
    return (
      !this.disposed &&
      !this.muted &&
      this.mechanicalVolume > 0 &&
      this.loaded.has("rolling") &&
      this.mixer.isRunning
    );
  }
  updateRolling(balls: readonly RollingBallSnapshot[], nowMs: number): void {
    if (!this.disposed) this.rolling.update(balls, nowMs);
  }
  stopRolling(): void {
    this.rolling.stop();
  }
  stop(): void {
    this.rolling.stop();
    this.mixer.stop();
    this.music?.setPlaying(false);
  }
  /** Idempotent; called every frame with whether music should play. */
  setMusicPlaying(wanted: boolean): void {
    if (!this.disposed) this.music?.setPlaying(wanted);
  }
  /** Quick mute used by the in-game control. Volume is owned by preferences. */
  setMuted(muted: boolean): void {
    if (this.disposed) return;
    this.muted = muted;
    this.mixer.setVolume(this.mechanicalVolume, muted);
    this.music?.setMuted(muted);
  }
  dispose(): void {
    this.disposed = true;
    this.music?.dispose();
    this.rolling.dispose();
    this.abort.abort();
    void this.mixer.dispose().catch(() => {});
  }
}
