import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { decodePcmWave } from "../src/audio/pcm-wave";

const context = {
  createBuffer(channels: number, frames: number, rate: number) {
    const data = Array.from(
      { length: channels },
      () => new Float32Array(frames),
    );
    return {
      numberOfChannels: channels,
      length: frames,
      sampleRate: rate,
      getChannelData: (channel: number) => data[channel],
    };
  },
} as unknown as AudioContext;

function wave(
  bits: number,
  channels: number,
  values: number[],
  floating = false,
): ArrayBuffer {
  const width = bits / 8,
    size = values.length * width;
  const bytes = new ArrayBuffer(44 + size + (size & 1));
  const view = new DataView(bytes);
  const tag = (offset: number, value: string) =>
    [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  tag(0, "RIFF");
  view.setUint32(4, bytes.byteLength - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, floating ? 3 : 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, 44100, true);
  view.setUint32(28, 44100 * width * channels, true);
  view.setUint16(32, width * channels, true);
  view.setUint16(34, bits, true);
  tag(36, "data");
  view.setUint32(40, size, true);
  values.forEach((value, i) => {
    const at = 44 + i * width;
    if (floating) view.setFloat32(at, value, true);
    else if (bits === 8) view.setUint8(at, value);
    else if (bits === 16) view.setInt16(at, value, true);
    else if (bits === 24) {
      view.setUint8(at, value & 255);
      view.setUint8(at + 1, (value >> 8) & 255);
      view.setUint8(at + 2, (value >> 16) & 255);
    } else view.setInt32(at, value, true);
  });
  return bytes;
}

it("decodes interleaved 24-bit stereo with signed samples", () => {
  const decoded = decodePcmWave(
    context,
    wave(24, 2, [-8388608, 8388607, 0, -4194304]),
  );
  expect(decoded?.numberOfChannels).toBe(2);
  expect([...decoded!.getChannelData(0)]).toEqual([-1, 0]);
  expect(decoded!.getChannelData(1)[0]).toBeCloseTo(8388607 / 8388608);
  expect(decoded!.getChannelData(1)[1]).toBe(-0.5);
});

it.each([
  [8, [0, 128, 255], [-1, 0, 127 / 128]],
  [16, [-32768, 0, 16384], [-1, 0, 0.5]],
  [32, [-2147483648, 0, 1073741824], [-1, 0, 0.5]],
] as const)("decodes %s-bit PCM", (bits, samples, expected) => {
  const decoded = decodePcmWave(context, wave(bits, 1, [...samples]));
  expect([...decoded!.getChannelData(0)]).toEqual([...expected]);
});

it("decodes finite 32-bit float PCM and rejects corrupt or non-finite samples", () => {
  expect([
    ...decodePcmWave(context, wave(32, 1, [-0.25, 0.5], true))!.getChannelData(
      0,
    ),
  ]).toEqual([-0.25, 0.5]);
  expect(decodePcmWave(context, wave(32, 1, [NaN], true))).toBeNull();
  const truncated = wave(16, 1, [0]).slice(0, 45);
  expect(decodePcmWave(context, truncated)).toBeNull();
  expect(decodePcmWave(context, new Uint8Array([1, 2, 3]).buffer)).toBeNull();
});

it("decodes the shipped extensible rolling WAV and rejects a modified subtype", () => {
  const file = readFileSync(
    new URL("../assets/draft-audio/rolling-noise.wav", import.meta.url),
  );
  const bytes = Uint8Array.from(file).buffer;
  const decoded = decodePcmWave(context, bytes);
  expect(decoded?.numberOfChannels).toBe(1);
  expect(decoded?.length).toBeGreaterThan(1000);
  expect(decoded!.getChannelData(0).some((sample) => sample !== 0)).toBe(true);
  const invalid = bytes.slice(0);
  new DataView(invalid).setUint8(55, 0);
  expect(decodePcmWave(context, invalid)).toBeNull();
  const invalidBits = bytes.slice(0);
  new DataView(invalidBits).setUint16(38, 16, true);
  expect(decodePcmWave(context, invalidBits)).toBeNull();
  const invalidSubtype = bytes.slice(0);
  new DataView(invalidSubtype).setUint32(44, 7, true);
  expect(decodePcmWave(context, invalidSubtype)).toBeNull();
  for (const mask of [1, 0x40000]) {
    const invalidMask = bytes.slice(0);
    new DataView(invalidMask).setUint32(40, mask, true);
    expect(decodePcmWave(context, invalidMask)).toBeNull();
  }
});
