import { describe, expect, it, vi } from "vitest";
import { loadSound } from "../src/audio/load-sound";
import { AudioMixer } from "../src/audio/mixer";
import { GameAudio } from "../src/audio/game-audio";
import { defaultPreferences } from "../src/settings/preferences";

describe("optional sound loading", () => {
  it("falls back after an unsupported compressed decode", async () => {
    const fetched: string[] = [],
      decoded: number[] = [];
    const fetcher = (async (url: string | URL | Request) => {
      fetched.push(String(url));
      return new Response(new Uint8Array([fetched.length]));
    }) as typeof fetch;
    const loaded = await loadSound(
      ["sound.opus", "sound.wav"],
      async (bytes) => {
        decoded.push(new Uint8Array(bytes)[0]);
        return decoded.length === 2;
      },
      () => true,
      fetcher,
    );
    expect(loaded).toBe(true);
    expect(fetched).toEqual(["sound.opus", "sound.wav"]);
    expect(decoded).toEqual([1, 2]);
  });
  it("stops loading when the owning view is disposed", async () => {
    let active = true,
      decoded = false,
      requests = 0;
    const fetcher = (async () => {
      requests++;
      active = false;
      return new Response(new Uint8Array([1]));
    }) as typeof fetch;
    expect(
      await loadSound(
        ["one", "two"],
        async () => {
          decoded = true;
          return true;
        },
        () => active,
        fetcher,
      ),
    ).toBe(false);
    expect(requests).toBe(1);
    expect(decoded).toBe(false);
  });
  it("aborts an in-flight fetch when its owner is disposed", async () => {
    const controller = new AbortController();
    const fetcher = ((_url: string | URL | Request, options?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        options?.signal?.addEventListener(
          "abort",
          () => reject(new Error("aborted")),
          { once: true },
        );
      })) as typeof fetch;
    const result = loadSound(
      ["sound.opus", "sound.wav"],
      async () => true,
      () => !controller.signal.aborted,
      fetcher,
      controller.signal,
    );
    controller.abort();
    expect(await result).toBe(false);
  });
  it("tries the fallback when a compressed request stalls", async () => {
    vi.useFakeTimers();
    try {
      const fetcher = (async (url: string | URL | Request) =>
        String(url) === "slow"
          ? new Promise<Response>(() => {})
          : new Response(new Uint8Array([1]))) as typeof fetch;
      const result = loadSound(
        ["slow", "fallback"],
        async () => true,
        () => true,
        fetcher,
        undefined,
        10,
      );
      await vi.advanceTimersByTimeAsync(10);
      expect(await result).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
  it("retries audio resume on a gesture while an earlier resume is pending", async () => {
    let resumes = 0,
      fetches = 0;
    class FakeContext {
      state: AudioContextState = "suspended";
      destination = {};
      createGain() {
        return { connect() {}, gain: { value: 0 } };
      }
      resume() {
        resumes++;
        if (resumes === 1) return new Promise<void>(() => {});
        this.state = "running";
        return Promise.resolve();
      }
      async close() {
        this.state = "closed";
      }
      async decodeAudioData() {
        return {} as AudioBuffer;
      }
    }
    vi.stubGlobal("AudioContext", FakeContext);
    vi.stubGlobal("fetch", async () => {
      fetches++;
      return new Response(new Uint8Array([1]));
    });
    let audio: GameAudio | null = null;
    try {
      audio = new GameAudio(defaultPreferences());
      expect(resumes).toBe(1);
      audio.unlock();
      await vi.waitFor(() => expect(fetches).toBe(9));
      expect(resumes).toBe(2);
    } finally {
      audio?.dispose();
      vi.unstubAllGlobals();
    }
  });
  it("limits repeated cues per source and retries a sound that did not play", () => {
    const played: string[] = [];
    let fail = true;
    const mixer = {
      setVolume() {},
      voicesUsed() {
        return 0;
      },
      async unlock() {
        return false;
      },
      play(id: string) {
        if (fail) {
          fail = false;
          return false;
        }
        played.push(id);
        return true;
      },
      async dispose() {},
    } as unknown as AudioMixer;
    const audio = new GameAudio(defaultPreferences(), mixer);
    try {
      const cue = {
        kind: "flipper" as const,
        source: "1-left",
        x: -1,
        strength: 1,
        tick: 100,
      };
      audio.play([cue]);
      audio.play([
        { ...cue, tick: 101 },
        { ...cue, source: "2-left", x: 1, tick: 101 },
        { ...cue, source: "1-right", tick: 101 },
      ]);
      audio.play([{ ...cue, tick: 102 }]);
      expect(played).toEqual(["flipper", "flipper", "flipper"]);
    } finally {
      audio.dispose();
    }
  });
  it("does not retain a buffer decoded after disposal", async () => {
    let resolveDecode!: (buffer: AudioBuffer) => void;
    let resolveClose!: () => void;
    const decoding = new Promise<AudioBuffer>((resolve) => {
      resolveDecode = resolve;
    });
    const closing = new Promise<void>((resolve) => {
      resolveClose = resolve;
    });
    class FakeContext {
      state: AudioContextState = "suspended";
      destination = {};
      createGain() {
        return { connect() {}, gain: { value: 0 } };
      }
      async resume() {
        this.state = "running";
      }
      close() {
        return closing;
      }
      decodeAudioData() {
        return decoding;
      }
    }
    vi.stubGlobal("AudioContext", FakeContext);
    try {
      const mixer = new AudioMixer();
      expect(await mixer.unlock()).toBe(true);
      const result = mixer.load("late", new ArrayBuffer(4));
      const disposal = mixer.dispose();
      resolveDecode({} as AudioBuffer);
      expect(await result).toBe(false);
      expect(mixer.play("late")).toBe(false);
      resolveClose();
      await disposal;
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("keeps playback failures out of the game loop", async () => {
    class FakeContext {
      state: AudioContextState = "suspended";
      destination = {};
      createGain() {
        return { connect() {}, gain: { value: 0 } };
      }
      createBufferSource() {
        throw new Error("audio unavailable");
      }
      async resume() {
        this.state = "running";
      }
      async close() {
        this.state = "closed";
      }
      async decodeAudioData() {
        return {} as AudioBuffer;
      }
    }
    vi.stubGlobal("AudioContext", FakeContext);
    try {
      const mixer = new AudioMixer();
      expect(await mixer.unlock()).toBe(true);
      expect(await mixer.load("click", new ArrayBuffer(1))).toBe(true);
      expect(mixer.play("click")).toBe(false);
      await mixer.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it.each(["abort", "dispose"] as const)(
    "settles a %s mixer load when native decoding never resolves",
    async (action) => {
      class FakeContext {
        state: AudioContextState = "suspended";
        destination = {};
        createGain() {
          return { connect() {}, gain: { value: 0 } };
        }
        async resume() {
          this.state = "running";
        }
        async close() {
          this.state = "closed";
        }
        decodeAudioData() {
          return new Promise<AudioBuffer>(() => {});
        }
      }
      vi.stubGlobal("AudioContext", FakeContext);
      try {
        const mixer = new AudioMixer();
        expect(await mixer.unlock()).toBe(true);
        const controller = new AbortController();
        const pending = mixer.load(
          "stalled",
          new ArrayBuffer(1),
          action === "abort" ? controller.signal : undefined,
        );
        if (action === "abort") controller.abort();
        else await mixer.dispose();
        expect(await pending).toBe(false);
        await mixer.dispose();
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
  it("plays without stereo panning when the browser lacks a panner", async () => {
    class FakeContext {
      state: AudioContextState = "suspended";
      destination = {};
      createGain() {
        return { connect() {}, disconnect() {}, gain: { value: 0 } };
      }
      createBufferSource() {
        return {
          connect() {},
          disconnect() {},
          start() {},
          stop() {},
          playbackRate: { value: 1 },
          buffer: null,
          onended: null,
        };
      }
      async resume() {
        this.state = "running";
      }
      async close() {
        this.state = "closed";
      }
      async decodeAudioData() {
        return {} as AudioBuffer;
      }
    }
    vi.stubGlobal("AudioContext", FakeContext);
    try {
      const mixer = new AudioMixer();
      expect(await mixer.unlock()).toBe(true);
      expect(await mixer.load("click", new ArrayBuffer(1))).toBe(true);
      expect(mixer.play("click", { pan: 0.5 })).toBe(true);
      await mixer.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

it("gives a one-shot cue priority over a rolling loop at the shared voice cap", () => {
  let voices = 31,
    stopped = 0,
    played = 0;
  const mixer = {
    setVolume() {},
    async unlock() {
      return false;
    },
    voicesUsed() {
      return voices;
    },
    playLoop() {
      voices++;
      let active = true;
      return {
        get active() {
          return active;
        },
        setGain() {},
        setRate() {},
        setPan() {},
        stop() {
          if (active) {
            active = false;
            voices--;
            stopped++;
          }
        },
      };
    },
    play() {
      if (voices >= 32) return false;
      voices++;
      played++;
      return true;
    },
    async dispose() {},
  } as unknown as AudioMixer;
  const audio = new GameAudio(defaultPreferences(), mixer);
  try {
    audio.updateRolling(
      [{ id: "ball", x: 0, speed: 1, grounded: true, rolling: true }],
      0,
    );
    expect(voices).toBe(32);
    audio.play([
      { kind: "drain", source: "ball", tick: 10, x: 0, strength: 1 },
    ]);
    expect(stopped).toBe(0);
    expect(played).toBe(0);
    (audio as unknown as { loaded: Set<string> }).loaded.add("drain");
    audio.play([
      { kind: "drain", source: "ball", tick: 10, x: 0, strength: 1 },
    ]);
    expect(stopped).toBe(1);
    expect(played).toBe(1);
    expect(voices).toBe(32);
  } finally {
    audio.dispose();
  }
});

it("keeps rolling-audio telemetry in step with the current mute state", () => {
  let muted = true,
    volume = 0;
  const mixer = {
    setVolume(nextVolume: number, nextMuted: boolean) {
      volume = nextVolume;
      muted = nextMuted;
    },
    async unlock() {
      return false;
    },
    get isRunning() {
      return !muted && volume > 0;
    },
    voicesUsed() {
      return 0;
    },
    play() {
      return false;
    },
    playLoop() {
      return null;
    },
    async dispose() {},
  } as unknown as AudioMixer;
  // A match that starts muted must still hear rolling once unmuted.
  const audio = new GameAudio({ ...defaultPreferences(), muted: true }, mixer);
  try {
    (audio as unknown as { loaded: Set<string> }).loaded.add("rolling");
    expect(audio.needsRollingTelemetry).toBe(false);
    audio.setMuted(false);
    expect(audio.needsRollingTelemetry).toBe(true);
    audio.setMuted(true);
    expect(audio.needsRollingTelemetry).toBe(false);
  } finally {
    audio.dispose();
  }
});
