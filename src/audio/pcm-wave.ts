/** Decode a bounded RIFF/WAVE PCM fallback without relying on browser codecs. */
export function decodePcmWave(
  context: AudioContext,
  bytes: ArrayBuffer,
): AudioBuffer | null {
  if (bytes.byteLength < 44 || bytes.byteLength > 64 * 1024 * 1024) return null;
  const view = new DataView(bytes);
  const tag = (at: number) =>
    String.fromCharCode(
      view.getUint8(at),
      view.getUint8(at + 1),
      view.getUint8(at + 2),
      view.getUint8(at + 3),
    );
  if (
    tag(0) !== "RIFF" ||
    tag(8) !== "WAVE" ||
    view.getUint32(4, true) + 8 !== bytes.byteLength
  )
    return null;
  let format: {
    codec: number;
    channels: number;
    rate: number;
    bits: number;
    alignment: number;
  } | null = null;
  let samples: { start: number; size: number } | null = null;
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const kind = tag(offset),
      size = view.getUint32(offset + 4, true),
      start = offset + 8,
      end = start + size;
    if (end > bytes.byteLength) return null;
    if (kind === "fmt ") {
      if (format || samples || size < 16) return null;
      if (
        size !== 16 &&
        (size < 18 || 18 + view.getUint16(start + 16, true) !== size)
      )
        return null;
      const tagValue = view.getUint16(start, true),
        channels = view.getUint16(start + 2, true),
        rate = view.getUint32(start + 4, true),
        byteRate = view.getUint32(start + 8, true),
        alignment = view.getUint16(start + 12, true),
        bits = view.getUint16(start + 14, true);
      let codec = tagValue;
      if (tagValue === 0xfffe) {
        if (size !== 40 || view.getUint16(start + 18, true) !== bits)
          return null;
        const mask = view.getUint32(start + 20, true);
        if (
          channels > 2 ||
          (channels === 1 && mask !== 0 && mask !== 4) ||
          (channels === 2 && mask !== 0 && mask !== 3)
        )
          return null;
        codec = view.getUint32(start + 24, true);
        const guidTail = [0, 0, 16, 0, 128, 0, 0, 170, 0, 56, 155, 113];
        if (guidTail.some((byte, i) => view.getUint8(start + 28 + i) !== byte))
          return null;
      }
      if (
        ![1, 3].includes(codec) ||
        channels < 1 ||
        channels > 8 ||
        rate < 8000 ||
        rate > 192000 ||
        ![8, 16, 24, 32].includes(bits) ||
        (codec === 3 && bits !== 32) ||
        (codec === 3 &&
          tagValue !== 0xfffe &&
          size > 16 &&
          view.getUint16(start + 16, true) !== 0) ||
        alignment !== (channels * bits) / 8 ||
        byteRate !== rate * alignment
      )
        return null;
      format = { codec, channels, rate, bits, alignment };
    } else if (kind === "data") {
      if (!format || samples || size === 0 || size % format.alignment !== 0)
        return null;
      samples = { start, size };
    }
    offset = end + (size & 1);
  }
  if (!format || !samples || offset !== bytes.byteLength) return null;
  const { codec, channels, rate, bits, alignment } = format;
  const frames = samples.size / alignment;
  // Bound decoded allocation even for very small encoded sample formats.
  if (frames * channels > 16 * 1024 * 1024) return null;
  const buffer = context.createBuffer(channels, frames, rate);
  const output = Array.from({ length: channels }, (_, channel) =>
    buffer.getChannelData(channel),
  );
  const width = bits / 8;
  for (let frame = 0; frame < frames; frame++)
    for (let channel = 0; channel < channels; channel++) {
      const at = samples.start + frame * alignment + channel * width;
      let value: number;
      if (codec === 3) value = view.getFloat32(at, true);
      else if (bits === 8) value = (view.getUint8(at) - 128) / 128;
      else if (bits === 16) value = view.getInt16(at, true) / 32768;
      else if (bits === 24)
        value =
          (((view.getUint8(at) |
            (view.getUint8(at + 1) << 8) |
            (view.getUint8(at + 2) << 16)) <<
            8) >>
            8) /
          8388608;
      else value = view.getInt32(at, true) / 2147483648;
      if (!Number.isFinite(value)) return null;
      output[channel][frame] = Math.max(-1, Math.min(1, value));
    }
  return buffer;
}
