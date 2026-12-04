/** One jukebox record: a compressed encoding and a WAV fallback. */
export interface MusicTrack {
  readonly opusUrl: string;
  readonly wavUrl: string;
}

/** The subset of HTMLAudioElement the jukebox drives, so tests can fake it. */
export interface MusicElement {
  src: string;
  volume: number;
  muted: boolean;
  readonly paused: boolean;
  preload: string;
  canPlayType(type: string): string;
  play(): Promise<void>;
  pause(): void;
  removeAttribute(name: string): void;
  load(): void;
  addEventListener(type: "ended" | "error", listener: () => void): void;
  removeEventListener(type: "ended" | "error", listener: () => void): void;
}

const audioBase = `${import.meta.env.BASE_URL}assets/audio/`;

/**
 * Two instrumental CC0 records, played in turn like an arcade jukebox; see
 * assets/source/music/README.md for their provenance.
 */
export const JUKEBOX: readonly MusicTrack[] = [
  {
    opusUrl: `${audioBase}music-rock-and-roll.opus`,
    wavUrl: `${audioBase}music-rock-and-roll.wav`,
  },
  {
    opusUrl: `${audioBase}music-catchy-swing.opus`,
    wavUrl: `${audioBase}music-catchy-swing.wav`,
  },
];

const OPUS_TYPE = 'audio/ogg; codecs="opus"';

/**
 * Background music on a streamed media element, separate from the Web Audio
 * mixer so it never takes effect voices and never decodes whole records into
 * memory. Music is optional presentation: playback refusals (autoplay
 * policy, missing codecs, failed loads) leave the game silent rather than
 * failing, and `retry` restarts a refused record on the next user gesture.
 */
export class JukeboxMusic {
  private track = 0;
  private useWav: boolean;
  private wanted = false;
  private loaded = false;
  private failures = 0;
  private disposed = false;
  constructor(
    private readonly element: MusicElement,
    private readonly tracks: readonly MusicTrack[],
    private readonly volume: number,
    muted: boolean,
  ) {
    if (!tracks.length) throw new RangeError("A jukebox needs a record");
    this.useWav = element.canPlayType(OPUS_TYPE) === "";
    element.preload = "none";
    element.volume = Math.max(0, Math.min(1, volume));
    element.muted = muted;
    element.addEventListener("ended", this.onEnded);
    element.addEventListener("error", this.onError);
  }
  /** Idempotent; the view calls it every frame with whether music should play. */
  setPlaying(wanted: boolean): void {
    if (this.disposed || wanted === this.wanted) return;
    this.wanted = wanted;
    if (wanted) this.start();
    else this.element.pause();
  }
  /** A user gesture may lift an autoplay refusal; try again if still wanted. */
  retry(): void {
    if (!this.disposed && this.wanted && this.element.paused) this.start();
  }
  setMuted(muted: boolean): void {
    if (!this.disposed) this.element.muted = muted;
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.element.removeEventListener("ended", this.onEnded);
    this.element.removeEventListener("error", this.onError);
    this.element.pause();
    this.element.removeAttribute("src");
    this.element.load();
  }
  private start(): void {
    // A silent jukebox does not stream at all.
    if (this.volume <= 0 || this.failures >= this.tracks.length * 2) return;
    if (!this.loaded) this.loadTrack();
    this.element.play().catch(() => {
      // Autoplay refusal or a decode error; the error event handles the
      // latter and retry() the former.
    });
  }
  private loadTrack(): void {
    const record = this.tracks[this.track];
    this.element.src = this.useWav ? record.wavUrl : record.opusUrl;
    this.loaded = true;
  }
  private readonly onEnded = (): void => {
    this.failures = 0;
    this.advance();
  };
  private readonly onError = (): void => {
    if (this.disposed) return;
    this.failures++;
    // A browser that claims Opus but cannot play it falls back to WAV for
    // every record; a record that fails both ways is skipped.
    if (!this.useWav) this.useWav = true;
    else this.track = (this.track + 1) % this.tracks.length;
    this.loaded = false;
    if (this.wanted) this.start();
  };
  private advance(): void {
    this.track = (this.track + 1) % this.tracks.length;
    this.loaded = false;
    if (this.wanted) this.start();
  }
}
