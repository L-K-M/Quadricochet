import { describe, expect, it } from "vitest";
import { CanonicalStateWriter } from "../src/input/canonical-state";

describe("canonical replay state encoding", () => {
  it("writes fixed little-endian fields and length-prefixed UTF-8", () => {
    const bytes = new CanonicalStateWriter()
      .boolean(true)
      .u32(0x12345678)
      .i32(-2)
      .f32(1.5)
      .string("é")
      .bytes();
    expect([...bytes]).toEqual([
      1, 0x78, 0x56, 0x34, 0x12, 0xfe, 0xff, 0xff, 0xff, 0, 0, 0xc0, 0x3f, 2, 0,
      0, 0, 0xc3, 0xa9,
    ]);
  });

  it("normalizes negative zero and rejects nonfinite or overflowing physics", () => {
    expect([...new CanonicalStateWriter().f32(-0).bytes()]).toEqual([
      0, 0, 0, 0,
    ]);
    expect([...new CanonicalStateWriter().f32(-1e-100).bytes()]).toEqual([
      0, 0, 0, 0,
    ]);
    for (const value of [NaN, Infinity, -Infinity, 1e100])
      expect(() => new CanonicalStateWriter().f32(value)).toThrow(/physics/);
    expect(() => new CanonicalStateWriter().string("\ud800")).toThrow(/string/);
  });

  it("uses explicit half-away-from-zero diagnostic rounding", () => {
    const bytes = new CanonicalStateWriter()
      .microunits(0.0000015)
      .microunits(-0.0000015)
      .microunits(-0.0000001)
      .bytes();
    const view = new DataView(bytes.buffer);
    expect([
      view.getInt32(0, true),
      view.getInt32(4, true),
      view.getInt32(8, true),
    ]).toEqual([2, -2, 0]);
    expect(() => new CanonicalStateWriter().microunits(3000)).toThrow(
      /integer/,
    );
    const justBelow = 0.0000024999999999999998;
    const edge = new CanonicalStateWriter()
      .microunits(justBelow)
      .microunits(-justBelow)
      .bytes();
    const edgeView = new DataView(edge.buffer);
    expect([edgeView.getInt32(0, true), edgeView.getInt32(4, true)]).toEqual([
      2, -2,
    ]);
    const ties = new CanonicalStateWriter()
      .microunits(1 / 128)
      .microunits(-1 / 128)
      .bytes();
    const tiesView = new DataView(ties.buffer);
    expect([tiesView.getInt32(0, true), tiesView.getInt32(4, true)]).toEqual([
      7813, -7813,
    ]);
  });

  it("encodes safe logical integers and doubles without losing precision", () => {
    const bytes = new CanonicalStateWriter()
      .i64(Number.MAX_SAFE_INTEGER)
      .i64(-Number.MAX_SAFE_INTEGER)
      .f64(Math.PI)
      .f64(-0)
      .bytes();
    const view = new DataView(bytes.buffer);
    expect(view.getBigInt64(0, true)).toBe(BigInt(Number.MAX_SAFE_INTEGER));
    expect(view.getBigInt64(8, true)).toBe(BigInt(-Number.MAX_SAFE_INTEGER));
    expect(view.getFloat64(16, true)).toBe(Math.PI);
    expect([...bytes.slice(24)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(() => new CanonicalStateWriter().i64(2 ** 53)).toThrow(/integer/);
    expect(() => new CanonicalStateWriter().f64(Infinity)).toThrow(/logical/);
  });

  it("copies length-prefixed opaque data", () => {
    const input = Uint8Array.of(1, 2, 3);
    const writer = new CanonicalStateWriter().blob(input);
    input[0] = 9;
    expect([...writer.bytes()]).toEqual([3, 0, 0, 0, 1, 2, 3]);
  });
});
