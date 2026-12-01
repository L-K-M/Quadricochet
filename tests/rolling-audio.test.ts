import { afterEach, describe, expect, it, vi } from "vitest";
import { AUDIO_VOICE_LIMIT, AudioMixer } from "../src/audio/mixer";
import {
  RollingAudio,
  type RollingAudioOptions,
  type RollingBallSnapshot,
} from "../src/audio/rolling-audio";

interface FakeGain {
  gain: { value: number };
  connections: FakeNode[];
  connect(node: FakeNode): void;
  disconnect(): void;
}
interface FakePanner {
  pan: { value: number };
  connections: FakeNode[];
  connect(node: FakeNode): void;
  disconnect(): void;
}
interface FakeNode {
  connect(node: FakeNode): void;
  disconnect(): void;
}
interface FakeSource {
  buffer: unknown;
  loop: boolean;
  playbackRate: { value: number };
  onended: (() => void) | null;
  connections: FakeNode[];
  started: boolean;
  stopped: boolean;
  connect(node: FakeNode): void;
  disconnect(): void;
  start(): void;
  stop(): void;
}

function fakeGain(): FakeGain {
  const node: FakeGain = {
    gain: { value: 1 },
    connections: [],
    connect(next: FakeNode) {
      node.connections.push(next);
    },
    disconnect() {},
  };
  return node;
}

function fakePanner(): FakePanner {
  const node: FakePanner = {
    pan: { value: 0 },
    connections: [],
    connect(next: FakeNode) {
      node.connections.push(next);
    },
    disconnect() {},
  };
  return node;
}

function fakeSource(): FakeSource {
  const source: FakeSource = {
    buffer: null,
    loop: false,
    playbackRate: { value: 1 },
    onended: null,
    connections: [],
    started: false,
    stopped: false,
    connect(node: FakeNode) {
      source.connections.push(node);
    },
    disconnect() {},
    start() {
      source.started = true;
    },
    stop() {
      if (source.stopped) throw new Error("Illegal invocation");
      source.stopped = true;
      source.onended?.();
    },
  };
  return source;
}

class FakeAudioContext {
  static current: FakeAudioContext;
  state: AudioContextState = "suspended";
  destination: FakeNode = { connect() {}, disconnect() {} };
  sources: FakeSource[] = [];
  failSource = false;
  resumeCalls = 0;
  constructor() {
    FakeAudioContext.current = this;
  }
  createGain(): GainNode {
    return fakeGain() as unknown as GainNode;
  }
  createStereoPanner(): StereoPannerNode {
    return fakePanner() as unknown as StereoPannerNode;
  }
  createBufferSource(): AudioBufferSourceNode {
    if (this.failSource) throw new Error("audio unavailable");
    const source = fakeSource();
    this.sources.push(source);
    return source as unknown as AudioBufferSourceNode;
  }
  async resume(): Promise<void> {
    this.resumeCalls++;
    this.state = "running";
  }
  async close(): Promise<void> {
    this.state = "closed";
  }
  async decodeAudioData(): Promise<AudioBuffer> {
    return { duration: 1 } as AudioBuffer;
  }
}
class DeniedAudioContext extends FakeAudioContext {
  override async resume(): Promise<void> {
    this.resumeCalls++;
    throw new Error("autoplay denied");
  }
}

const ball = (
  id: string,
  x: number,
  speed: number,
  overrides: Partial<RollingBallSnapshot> = {},
): RollingBallSnapshot => ({
  id,
  x,
  speed,
  grounded: true,
  rolling: true,
  ...overrides,
});

const gainOf = (source: FakeSource) =>
  (source.connections[0] as FakeGain).gain.value;
const rateOf = (source: FakeSource) => source.playbackRate.value;
const panOf = (source: FakeSource) =>
  ((source.connections[0] as FakeGain).connections[0] as FakePanner).pan.value;

async function setup(options: Partial<RollingAudioOptions> = {}) {
  vi.stubGlobal("AudioContext", FakeAudioContext);
  const mixer = new AudioMixer();
  await mixer.unlock();
  await mixer.load("roll", new ArrayBuffer(4));
  const rolling = new RollingAudio(mixer, { sampleId: "roll", ...options });
  return { mixer, rolling, context: FakeAudioContext.current };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("rolling audio", () => {
  it("gives each stable ball id a looping voice with pan and speed-scaled rate", async () => {
    const { rolling, context } = await setup();
    try {
      rolling.update([ball("a", -1, 1), ball("b", 1, 2)]);
      expect(context.sources).toHaveLength(2);
      for (const source of context.sources) {
        expect(source.loop).toBe(true);
        expect(source.started).toBe(true);
      }
      const rates = context.sources.map(rateOf).sort((a, b) => a - b);
      expect(rates[0]).toBeCloseTo(
        0.7 + (1.5 - 0.7) * ((1 - 0.05) / (2 - 0.05)),
        6,
      );
      expect(rates[1]).toBe(1.5);
      expect(context.sources.map(panOf).sort((a, b) => a - b)).toEqual([
        -1 / 1.2,
        1 / 1.2,
      ]);
      expect(rolling.activeVoices).toBe(2);
    } finally {
      rolling.dispose();
    }
  });

  it("smooths gain, rate and pan toward updated speed and position", async () => {
    const { rolling, context } = await setup();
    try {
      rolling.update([ball("a", -1, 0.1)], 0);
      const source = context.sources[0];
      const startRate = rateOf(source),
        startPan = panOf(source);
      expect(startRate).toBeGreaterThan(0.7);
      expect(startRate).toBeLessThan(1.5);
      expect(startPan).toBeLessThan(0);

      rolling.update([ball("a", 1, 2)], 1000 / 60);
      expect(rateOf(source)).toBeGreaterThan(startRate);
      expect(rateOf(source)).toBeLessThan(1.5);
      expect(panOf(source)).toBeGreaterThan(startPan);
      expect(panOf(source)).toBeLessThan(1 / 1.2);

      for (let frame = 2; frame < 102; frame++)
        rolling.update([ball("a", 1, 2)], (frame * 1000) / 60);
      expect(rateOf(source)).toBeCloseTo(1.5, 6);
      expect(gainOf(source)).toBeCloseTo(0.45, 6);
      expect(panOf(source)).toBeCloseTo(1 / 1.2, 6);
      expect(context.sources).toHaveLength(1);
      expect(source.stopped).toBe(false);
    } finally {
      rolling.dispose();
    }
  });

  it("stops a ball that stops rolling, leaves the ground, or disappears", async () => {
    const { rolling, context } = await setup();
    try {
      rolling.update([ball("a", -0.5, 1), ball("b", 0.5, 1)], 0);
      const [a, b] = context.sources;
      expect(a.stopped).toBe(false);
      expect(b.stopped).toBe(false);

      rolling.update(
        [
          { ...ball("a", -0.5, 1), rolling: false },
          { ...ball("b", 0.5, 1), grounded: false },
        ],
        10,
      );
      expect(a.stopped).toBe(true);
      expect(b.stopped).toBe(false);
      rolling.update([{ ...ball("b", 0.5, 1), grounded: false }], 100);
      expect(b.stopped).toBe(true);
      expect(rolling.activeVoices).toBe(0);

      rolling.update([ball("a", -0.5, 1)]);
      const restarted = context.sources[2];
      expect(restarted.stopped).toBe(false);
      rolling.update([]);
      expect(restarted.stopped).toBe(true);
      expect(rolling.activeVoices).toBe(0);
    } finally {
      rolling.dispose();
    }
  });

  it("ignores malformed, slow and duplicate snapshots without leaking voices", async () => {
    const { rolling, context } = await setup();
    try {
      rolling.update([
        ball("a", 0, 0),
        ball("b", Number.NaN, 1),
        ball("c", 0, Number.POSITIVE_INFINITY),
        ball("d", 0, 0.05),
        ball("dup", 0, 1),
        ball("dup", 1, 1),
        { ...ball("e", 0, 1), id: "" },
      ]);
      expect(context.sources).toHaveLength(1);
      expect(context.sources[0].started).toBe(true);
      expect(rolling.activeVoices).toBe(1);
    } finally {
      rolling.dispose();
    }
  });

  it("shares the mixer's 32-voice pool with one-shot cues", async () => {
    const { mixer, rolling, context } = await setup();
    try {
      await mixer.load("click", new ArrayBuffer(4));
      for (let cue = 0; cue < AUDIO_VOICE_LIMIT - 1; cue++)
        expect(mixer.play("click")).toBe(true);
      expect(mixer.voicesUsed()).toBe(AUDIO_VOICE_LIMIT - 1);

      rolling.update([ball("a", 0, 1), ball("b", 0.5, 1)]);
      expect(rolling.activeVoices).toBe(1);
      expect(mixer.voicesUsed()).toBe(AUDIO_VOICE_LIMIT);
      expect(context.sources).toHaveLength(AUDIO_VOICE_LIMIT);
      expect(context.sources.at(-1)?.loop).toBe(true);
    } finally {
      rolling.dispose();
      await mixer.dispose();
    }
  });

  it("caps its own voices and keeps the fastest balls", async () => {
    const { rolling, context } = await setup({ maxVoices: 2 });
    try {
      rolling.update([
        ball("slow", 0, 0.5),
        ball("fast", 0.5, 2),
        ball("mid", 0.25, 1),
      ]);
      expect(rolling.activeVoices).toBe(2);
      expect(context.sources).toHaveLength(2);
      const rates = context.sources.map(rateOf).sort((a, b) => b - a);
      expect(rates[0]).toBe(1.5);
      expect(rates[1]).toBeCloseTo(
        0.7 + (1.5 - 0.7) * ((1 - 0.05) / (2 - 0.05)),
        6,
      );

      // Releasing a voice lets a previously excluded ball in on the next update.
      rolling.update([ball("slow", 0, 0.5)]);
      expect(rolling.activeVoices).toBe(1);
      expect(context.sources).toHaveLength(3);
      expect(context.sources[2].stopped).toBe(false);
    } finally {
      rolling.dispose();
    }
  });

  it("retries a voice the shared pool refused on a later update", async () => {
    const { mixer, rolling, context } = await setup();
    try {
      await mixer.load("click", new ArrayBuffer(4));
      for (let cue = 0; cue < AUDIO_VOICE_LIMIT; cue++)
        expect(mixer.play("click")).toBe(true);
      rolling.update([ball("a", 0, 1)]);
      expect(rolling.activeVoices).toBe(0);
      expect(context.sources).toHaveLength(AUDIO_VOICE_LIMIT);

      mixer.stop();
      rolling.update([ball("a", 0, 1)]);
      expect(rolling.activeVoices).toBe(1);
      expect(context.sources).toHaveLength(AUDIO_VOICE_LIMIT + 1);
    } finally {
      rolling.dispose();
      await mixer.dispose();
    }
  });

  it("stops on pause and resumes from fresh authoritative snapshots", async () => {
    const { rolling, context } = await setup();
    try {
      rolling.update([ball("a", -0.3, 1)]);
      const first = context.sources[0];
      rolling.setPaused(true);
      expect(first.stopped).toBe(true);
      expect(rolling.activeVoices).toBe(0);

      rolling.update([ball("a", -0.3, 1)]);
      expect(context.sources).toHaveLength(1);

      rolling.setPaused(false);
      rolling.update([ball("a", -0.3, 1)]);
      expect(context.sources).toHaveLength(2);
      expect(context.sources[1].started).toBe(true);
      expect(rolling.activeVoices).toBe(1);
    } finally {
      rolling.dispose();
    }
  });

  it("stays silent when Web Audio is denied, muted or cannot start a source", async () => {
    vi.stubGlobal("AudioContext", DeniedAudioContext);
    const denied = new AudioMixer();
    expect(await denied.unlock()).toBe(false);
    const deniedRolling = new RollingAudio(denied, { sampleId: "roll" });
    expect(() => deniedRolling.update([ball("a", 0, 1)])).not.toThrow();
    expect(deniedRolling.activeVoices).toBe(0);
    deniedRolling.dispose();
    await denied.dispose();

    const failing = await setup();
    try {
      failing.context.failSource = true;
      expect(() => failing.rolling.update([ball("a", 0, 1)])).not.toThrow();
      expect(failing.rolling.activeVoices).toBe(0);
      failing.context.failSource = false;
      failing.rolling.update([ball("a", 0, 1)]);
      expect(failing.rolling.activeVoices).toBe(1);
    } finally {
      failing.rolling.dispose();
      await failing.mixer.dispose();
    }

    const muted = await setup();
    try {
      muted.mixer.setVolume(1, true);
      expect(() => muted.rolling.update([ball("a", 0, 1)])).not.toThrow();
      expect(muted.rolling.activeVoices).toBe(0);
      expect(muted.context.sources).toHaveLength(0);
    } finally {
      muted.rolling.dispose();
      await muted.mixer.dispose();
    }
  });

  it("disposes every voice and ignores later updates", async () => {
    const { rolling, context } = await setup();
    rolling.update([ball("a", -1, 1), ball("b", 1, 1)]);
    const sources = [...context.sources];
    rolling.dispose();
    expect(sources.every((source) => source.stopped)).toBe(true);
    expect(rolling.activeVoices).toBe(0);
    expect(rolling.isDisposed).toBe(true);

    rolling.update([ball("c", 0, 2)]);
    rolling.setPaused(false);
    rolling.stop();
    expect(context.sources).toHaveLength(2);
    rolling.dispose();
  });
});

it("smooths at the same rate at 30 and 120 Hz", async () => {
  const rates: number[] = [];
  for (const hz of [30, 120]) {
    const { rolling, context } = await setup();
    try {
      rolling.update([ball("a", 0, 0.1)], 0);
      for (let frame = 1; frame <= hz; frame++)
        rolling.update([ball("a", 0, 2)], (frame * 1000) / hz);
      rates.push(rateOf(context.sources[0]));
    } finally {
      rolling.dispose();
    }
  }
  expect(rates[0]).toBeCloseTo(rates[1], 10);
});

it("does not restart when speed oscillates between entry and exit thresholds", async () => {
  const { rolling, context } = await setup();
  try {
    rolling.update([ball("a", 0, 0.06)], 0);
    rolling.update([ball("a", 0, 0.045)], 20);
    rolling.update([ball("a", 0, 0.055)], 40);
    expect(context.sources).toHaveLength(1);
    expect(context.sources[0].stopped).toBe(false);
    rolling.update([ball("a", 0, 0.03)], 60);
    expect(context.sources[0].stopped).toBe(true);
  } finally {
    rolling.dispose();
  }
});

it("does not restart an unexpectedly ended loop during airborne grace", async () => {
  const { rolling, context } = await setup();
  try {
    rolling.update([ball("a", 0, 1)], 0);
    context.sources[0].onended?.();
    rolling.update([ball("a", 0, 1, { grounded: false })], 20);
    expect(context.sources).toHaveLength(1);
    expect(rolling.activeVoices).toBe(0);
  } finally {
    rolling.dispose();
  }
});
