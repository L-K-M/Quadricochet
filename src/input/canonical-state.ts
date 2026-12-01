/**
 * Little-endian replay state encoding with fixed-width numbers and
 * length-prefixed strings and blobs. Callers define a versioned schema and
 * write every field in that schema's order; this is not a snapshot.
 */
export class CanonicalStateWriter {
  private readonly parts: Uint8Array[] = [];

  boolean(value: boolean): this {
    if (typeof value !== "boolean") throw new RangeError("Invalid boolean");
    this.parts.push(Uint8Array.of(value ? 1 : 0));
    return this;
  }

  u32(value: number): this {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff)
      throw new RangeError("Invalid unsigned integer");
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setUint32(0, value, true);
    this.parts.push(bytes);
    return this;
  }

  i32(value: number): this {
    if (!Number.isInteger(value) || value < -0x80000000 || value > 0x7fffffff)
      throw new RangeError("Invalid signed integer");
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setInt32(0, value, true);
    this.parts.push(bytes);
    return this;
  }

  /** Logical counters may exceed 32 bits, but must remain exact JS integers. */
  i64(value: number): this {
    if (!Number.isSafeInteger(value))
      throw new RangeError("Invalid safe integer");
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setBigInt64(0, BigInt(value), true);
    this.parts.push(bytes);
    return this;
  }

  f32(value: number): this {
    const rounded = Math.fround(value);
    if (!Number.isFinite(value) || !Number.isFinite(rounded))
      throw new RangeError("Non-finite physics value");
    const bytes = new Uint8Array(4);
    new DataView(bytes.buffer).setFloat32(0, rounded === 0 ? 0 : rounded, true);
    this.parts.push(bytes);
    return this;
  }

  /** Exact JavaScript numbers for logical calculations that are not Rapier f32s. */
  f64(value: number): this {
    if (!Number.isFinite(value))
      throw new RangeError("Non-finite logical value");
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setFloat64(0, value === 0 ? 0 : value, true);
    this.parts.push(bytes);
    return this;
  }

  /** Diagnostic only: nearest microunit, with half ties away from zero. */
  microunits(value: number): this {
    if (!Number.isFinite(value))
      throw new RangeError("Non-finite diagnostic value");
    if (value === 0) return this.i32(0);
    // Decode the exact binary64 input before scaling; multiplying as a JS
    // number first can round a value just below a half boundary up to it.
    const bytes = new ArrayBuffer(8),
      view = new DataView(bytes);
    view.setFloat64(0, Math.abs(value), true);
    const bits = view.getBigUint64(0, true),
      exponent = Number((bits >> 52n) & 0x7ffn),
      fraction = bits & ((1n << 52n) - 1n),
      mantissa = exponent === 0 ? fraction : fraction | (1n << 52n),
      shift = exponent === 0 ? -1074 : exponent - 1023 - 52;
    let scaled = mantissa * 1_000_000n;
    if (shift >= 0) scaled <<= BigInt(shift);
    else {
      const divisor = 1n << BigInt(-shift);
      scaled = (scaled + divisor / 2n) / divisor;
    }
    if (value < 0) scaled = -scaled;
    if (scaled < -0x80000000n || scaled > 0x7fffffffn)
      throw new RangeError("Invalid signed integer");
    return this.i32(Number(scaled));
  }

  string(value: string): this {
    if (typeof value !== "string") throw new RangeError("Invalid state string");
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = value.charCodeAt(++i);
        if (next < 0xdc00 || next > 0xdfff || Number.isNaN(next))
          throw new RangeError("Invalid state string");
      } else if (code >= 0xdc00 && code <= 0xdfff)
        throw new RangeError("Invalid state string");
    }
    const bytes = new TextEncoder().encode(value);
    this.u32(bytes.length);
    this.parts.push(bytes);
    return this;
  }

  blob(value: Uint8Array): this {
    if (!(value instanceof Uint8Array))
      throw new RangeError("Invalid state bytes");
    this.u32(value.length);
    this.parts.push(value.slice());
    return this;
  }

  bytes(): Uint8Array {
    const size = this.parts.reduce((sum, part) => sum + part.length, 0);
    const result = new Uint8Array(size);
    let offset = 0;
    for (const part of this.parts) {
      result.set(part, offset);
      offset += part.length;
    }
    return result;
  }
}
