import { describe, expect, it } from "vitest";
import { JukeboxMusic, type MusicElement } from "../src/audio/music";

const RECORDS = [
  { opusUrl: "a.opus", wavUrl: "a.wav" },
  { opusUrl: "b.opus", wavUrl: "b.wav" },
];

class FakeElement implements MusicElement {
  src = "";
  volume = 1;
  muted = false;
  paused = true;
  preload = "auto";
  plays: string[] = [];
  refuse = false;
  private listeners = new Map<string, () => void>();
  constructor(private readonly opus = true) {}
  canPlayType(type: string): string {
    return this.opus && type.includes("opus") ? "probably" : "";
  }
  play(): Promise<void> {
    if (this.refuse) return Promise.reject(new Error("NotAllowedError"));
    this.paused = false;
    this.plays.push(this.src);
    return Promise.resolve();
  }
  pause(): void {
    this.paused = true;
  }
  removeAttribute(name: string): void {
    if (name === "src") this.src = "";
  }
  load(): void {}
  addEventListener(type: string, listener: () => void): void {
    this.listeners.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.listeners.delete(type);
  }
  emit(type: "ended" | "error"): void {
    this.listeners.get(type)?.();
  }
}

describe("jukebox music", () => {
  it("plays the records in turn and pauses without losing its place", () => {
    const element = new FakeElement();
    const music = new JukeboxMusic(element, RECORDS, 0.4, false);
    expect(element.volume).toBe(0.4);
    expect(element.preload).toBe("none");
    music.setPlaying(true);
    music.setPlaying(true);
    expect(element.plays).toEqual(["a.opus"]);
    music.setPlaying(false);
    expect(element.paused).toBe(true);
    music.setPlaying(true);
    expect(element.plays).toEqual(["a.opus", "a.opus"]);
    element.emit("ended");
    element.emit("ended");
    expect(element.plays).toEqual(["a.opus", "a.opus", "b.opus", "a.opus"]);
  });

  it("uses WAV when Opus is unsupported or fails, then skips a dead record", () => {
    const noOpus = new FakeElement(false);
    new JukeboxMusic(noOpus, RECORDS, 1, false).setPlaying(true);
    expect(noOpus.plays).toEqual(["a.wav"]);

    const element = new FakeElement();
    const music = new JukeboxMusic(element, RECORDS, 1, false);
    music.setPlaying(true);
    element.emit("error");
    element.emit("error");
    expect(element.plays).toEqual(["a.opus", "a.wav", "b.wav"]);
  });

  it("gives up after every record fails in both encodings", () => {
    const element = new FakeElement();
    const music = new JukeboxMusic(element, RECORDS, 1, false);
    music.setPlaying(true);
    for (let i = 0; i < 6; i++) element.emit("error");
    expect(element.plays).toHaveLength(4);
  });

  it("never streams at zero volume and retries after an autoplay refusal", async () => {
    const silent = new FakeElement();
    new JukeboxMusic(silent, RECORDS, 0, false).setPlaying(true);
    expect(silent.src).toBe("");

    const element = new FakeElement();
    element.refuse = true;
    const music = new JukeboxMusic(element, RECORDS, 1, false);
    music.setPlaying(true);
    await Promise.resolve();
    expect(element.paused).toBe(true);
    element.refuse = false;
    music.retry();
    expect(element.plays).toEqual(["a.opus"]);
  });

  it("follows mute and releases the stream on dispose", () => {
    const element = new FakeElement();
    const music = new JukeboxMusic(element, RECORDS, 1, true);
    expect(element.muted).toBe(true);
    music.setMuted(false);
    expect(element.muted).toBe(false);
    music.setPlaying(true);
    music.dispose();
    expect(element.paused).toBe(true);
    expect(element.src).toBe("");
    element.emit("ended");
    expect(element.plays).toEqual(["a.opus"]);
  });
});
