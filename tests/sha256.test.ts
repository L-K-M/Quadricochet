import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { sha256 } from "../src/input/sha256";

function reference(data: Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function pattern(length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    out[i] = (i * 31 + 7) & 0xff;
  }
  return out;
}

function largeDeterministic(length: number): Uint8Array {
  const out = new Uint8Array(length);
  let state = 0x9e3779b9 >>> 0;
  for (let i = 0; i < length; i++) {
    state = (state ^ (state << 13)) >>> 0;
    state = (state ^ (state >>> 17)) >>> 0;
    state = (state ^ (state << 5)) >>> 0;
    out[i] = state & 0xff;
  }
  return out;
}

describe("sha256", () => {
  it("matches Node crypto for empty input", () => {
    const input = new Uint8Array(0);
    expect(sha256(input)).toBe(reference(input));
    expect(sha256(input)).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
  });

  it("matches Node crypto for abc", () => {
    const input = new TextEncoder().encode("abc");
    expect(sha256(input)).toBe(reference(input));
    expect(sha256(input)).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("matches Node crypto for UTF-8 text", () => {
    const text = "héllo wörld — 🦀 Grüße 𝄞 你好";
    const input = new TextEncoder().encode(text);
    expect(sha256(input)).toBe(reference(input));
    expect(sha256(input)).toBe(
      createHash("sha256").update(text, "utf8").digest("hex"),
    );
  });

  for (const length of [55, 56, 63, 64, 65]) {
    it(`matches Node crypto for byte length ${length}`, () => {
      const input = pattern(length);
      expect(sha256(input)).toBe(reference(input));
    });
  }

  it("matches Node crypto for large deterministic data", () => {
    const input = largeDeterministic(1_000_003);
    expect(sha256(input)).toBe(reference(input));
  });

  it("matches Node crypto on subarrays with arbitrary byte offsets", () => {
    const backing = largeDeterministic(4096);
    const backingBefore = backing.slice();
    const cases: [number, number][] = [
      [1, 55],
      [3, 56],
      [7, 63],
      [8, 64],
      [13, 65],
      [64, 1024],
      [255, 1],
      [100, 0],
      [0, 4096],
    ];
    for (const [offset, length] of cases) {
      const view = backing.subarray(offset, offset + length);
      expect(view.byteOffset).toBe(offset);
      expect(sha256(view)).toBe(reference(view));
    }
    expect(Array.from(backing)).toEqual(Array.from(backingBefore));
  });

  it("does not mutate input and is deterministic", () => {
    const input = pattern(200);
    const before = input.slice();
    const first = sha256(input);
    const second = sha256(input);
    expect(first).toBe(second);
    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(Array.from(input)).toEqual(Array.from(before));
    expect(input.length).toBe(before.length);
  });

  it("does not mutate a subarray or its backing buffer", () => {
    const backing = pattern(256);
    const backingBefore = backing.slice();
    const view = backing.subarray(32, 192);
    const viewBefore = view.slice();
    sha256(view);
    expect(Array.from(view)).toEqual(Array.from(viewBefore));
    expect(Array.from(backing)).toEqual(Array.from(backingBefore));
    expect(view.byteOffset).toBe(32);
    expect(view.length).toBe(160);
  });
});
