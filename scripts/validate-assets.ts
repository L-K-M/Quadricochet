import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from "node:fs";
import {
  dirname,
  extname,
  isAbsolute,
  relative,
  resolve,
  sep,
} from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

/** Release requires each visual/audio family, even when an atlas covers multiple variants. */
export const REQUIRED_ASSET_PREFIXES = [
  "concept.machine",
  "tex.playfield.base",
  "tex.cabinet.",
  "tex.material.",
  "tex.plastics.",
  "tex.corner.",
  "mesh.hardware.",
  "ui.",
  "audio.",
] as const;

type Entry = Record<string, unknown>;
const STABLE_ID = /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/;
const GODOT_ART = "godot/art/";
const nonempty = (v: unknown): v is string =>
  typeof v === "string" && v.trim().length > 0;
const dimensions = (v: unknown): v is [number, number] =>
  Array.isArray(v) &&
  v.length === 2 &&
  v.every((n) => Number.isSafeInteger(n) && n > 0);
const inside = (base: string, path: string): boolean => {
  const suffix = relative(base, path);
  return (
    suffix !== "" &&
    suffix !== ".." &&
    !suffix.startsWith(`..${sep}`) &&
    !isAbsolute(suffix)
  );
};
const httpsUrl = (v: unknown): boolean => {
  if (!nonempty(v)) return false;
  try {
    return new URL(v).protocol === "https:";
  } catch {
    return false;
  }
};

/** Resolve existing files without allowing traversal or symlinks outside the permitted root. */
function confinedFile(
  root: string,
  base: string,
  name: unknown,
): string | null {
  if (
    !nonempty(name) ||
    isAbsolute(name) ||
    !/^[A-Za-z0-9._/-]+$/.test(name) ||
    name.split("/").some((p) => p === ".." || p === "")
  )
    return null;
  const basePath = resolve(root, base),
    file = resolve(basePath, name);
  if (!inside(basePath, file) || !existsSync(file) || !existsSync(basePath))
    return null;
  try {
    const actualRoot = realpathSync(root),
      actualBase = realpathSync(basePath);
    if (
      (actualBase !== actualRoot && !inside(actualRoot, actualBase)) ||
      !inside(actualBase, realpathSync(file)) ||
      !statSync(file).isFile()
    )
      return null;
    return file;
  } catch {
    return null;
  }
}

interface ImageInfo {
  width: number;
  height: number;
  alpha: boolean;
  transparent: boolean;
}
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc >>> 0;
});
function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}
/** Inspect PNG headers and chunks; unsupported or malformed images are rejected. */
function pngInfo(bytes: Buffer): ImageInfo | null {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (
    bytes.length < 33 ||
    !bytes.subarray(0, 8).equals(signature) ||
    bytes.readUInt32BE(8) !== 13 ||
    bytes.toString("latin1", 12, 16) !== "IHDR"
  )
    return null;
  const width = bytes.readUInt32BE(16),
    height = bytes.readUInt32BE(20),
    color = bytes[25],
    depth = bytes[24],
    interlace = bytes[28];
  const depths: Record<number, number[]> = {
    0: [1, 2, 4, 8, 16],
    2: [8, 16],
    3: [1, 2, 4, 8],
    4: [8, 16],
    6: [8, 16],
  };
  if (
    !width ||
    !height ||
    width * height > 100_000_000 ||
    !depths[color]?.includes(depth) ||
    bytes[26] !== 0 ||
    bytes[27] !== 0 ||
    interlace !== 0
  )
    return null;
  const alpha = color === 4 || color === 6;
  let offset = 8,
    end = false;
  const compressed: Buffer[] = [];
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset),
      next = offset + 12 + length;
    if (next > bytes.length) return null;
    const type = bytes.toString("latin1", offset + 4, offset + 8);
    if (
      crc32(bytes.subarray(offset + 4, next - 4)) !==
      bytes.readUInt32BE(next - 4)
    )
      return null;
    if (type === "tRNS") return null; // Transparency palettes need a full indexed decoder.
    if (type === "IDAT") compressed.push(bytes.subarray(offset + 8, next - 4));
    if (type === "IEND") {
      end = length === 0 && next === bytes.length;
      break;
    }
    offset = next;
  }
  if (!end || !compressed.length) return null;
  try {
    const decoded = inflateSync(Buffer.concat(compressed), {
      maxOutputLength: 256 * 1024 * 1024,
    });
    if (!decoded.length) return null;
    let transparent = false;
    if (interlace === 0) {
      const channels: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
      const row = Math.ceil((width * channels[color] * depth) / 8) + 1;
      if (decoded.length !== row * height) return null;
      for (let y = 0; y < height; y++) if (decoded[y * row] > 4) return null;
      if (alpha) {
        if (depth !== 8) return null;
        const bpp = channels[color],
          length = row - 1;
        let previous = Buffer.alloc(length);
        for (let y = 0; y < height; y++) {
          const filter = decoded[y * row],
            current = Buffer.alloc(length);
          for (let x = 0; x < length; x++) {
            const left = x >= bpp ? current[x - bpp] : 0,
              up = previous[x],
              upperLeft = x >= bpp ? previous[x - bpp] : 0;
            const p = left + up - upperLeft,
              pa = Math.abs(p - left),
              pb = Math.abs(p - up),
              pc = Math.abs(p - upperLeft);
            const predictor =
              filter === 0
                ? 0
                : filter === 1
                  ? left
                  : filter === 2
                    ? up
                    : filter === 3
                      ? Math.floor((left + up) / 2)
                      : pa <= pb && pa <= pc
                        ? left
                        : pb <= pc
                          ? up
                          : upperLeft;
            current[x] = (decoded[y * row + 1 + x] + predictor) & 255;
          }
          for (let x = bpp - 1; x < length; x += bpp)
            if (current[x] !== 255) transparent = true;
          previous = current;
        }
      }
    }
    return { width, height, alpha, transparent };
  } catch {
    return null;
  }
}

interface ImageSize {
  width: number;
  height: number;
}

/** Read WebP dimensions from the first chunk; lossy, lossless and extended headers differ in layout. */
function webpInfo(bytes: Buffer): ImageSize | null {
  if (
    bytes.length < 25 ||
    bytes.toString("latin1", 0, 4) !== "RIFF" ||
    bytes.toString("latin1", 8, 12) !== "WEBP" ||
    bytes.readUInt32LE(16) + 20 > bytes.length
  )
    return null;
  const kind = bytes.toString("latin1", 12, 16);
  if (kind === "VP8 ") {
    if (
      bytes.length < 30 ||
      !bytes.subarray(23, 26).equals(Buffer.from([0x9d, 0x01, 0x2a]))
    )
      return null;
    const width = bytes.readUInt16LE(26) & 0x3fff,
      height = bytes.readUInt16LE(28) & 0x3fff;
    return width && height ? { width, height } : null;
  }
  if (kind === "VP8L") {
    if (bytes[20] !== 0x2f) return null;
    const bits = bytes.readUInt32LE(21);
    return {
      width: (bits & 0x3fff) + 1,
      height: ((bits >>> 14) & 0x3fff) + 1,
    };
  }
  if (kind === "VP8X") {
    if (bytes.length < 30) return null;
    return {
      width: bytes.readUIntLE(24, 3) + 1,
      height: bytes.readUIntLE(27, 3) + 1,
    };
  }
  return null;
}

/** Read Radiance RGBE dimensions from the header's resolution line, which may put either axis first. */
function hdrInfo(bytes: Buffer): ImageSize | null {
  const lines = bytes.toString("latin1").split("\n"),
    line = (index: number) => (lines[index] ?? "").replace(/\r$/, "");
  if (!/^#\?(?:RADIANCE|RGBE)$/.test(line(0))) return null;
  const blank = lines.findIndex((_, index) => index > 0 && line(index) === "");
  if (blank < 0) return null;
  for (let i = 1; i < blank; i++)
    if (line(i).startsWith("FORMAT=") && line(i) !== "FORMAT=32-bit_rle_rgbe")
      return null;
  const resolution = /^([+-][XY]) (\d+) ([+-][XY]) (\d+)$/.exec(
    line(blank + 1),
  );
  if (!resolution || resolution[1][1] === resolution[3][1]) return null;
  const first = Number(resolution[2]),
    second = Number(resolution[4]);
  const [width, height] =
    resolution[1][1] === "X" ? [first, second] : [second, first];
  return width > 0 && height > 0 ? { width, height } : null;
}

function rejectSymlinks(
  dir: string,
  root: string,
  errors: string[],
  label = "public",
): void {
  if (!existsSync(dir)) return;
  if (lstatSync(dir).isSymbolicLink()) {
    errors.push(
      `${label}: symbolic link is not allowed: ${relative(root, dir)}`,
    );
    return;
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name),
      name = relative(root, path);
    if (lstatSync(path).isSymbolicLink())
      errors.push(`${label}: symbolic link is not allowed: ${name}`);
    else if (entry.isDirectory()) rejectSymlinks(path, root, errors, label);
  }
}

/** References name their role and a retained file inside the repository. */
function checkReferences(
  root: string,
  a: Entry,
  error: (message: string) => void,
): void {
  if (!Array.isArray(a.references)) {
    error("references must be an array with explicit roles");
    return;
  }
  for (const ref of a.references)
    if (
      !ref ||
      typeof ref !== "object" ||
      !["style-reference", "edit-target", "layout-constraint"].includes(
        String((ref as Entry).role),
      ) ||
      !confinedFile(root, ".", (ref as Entry).path)
    )
      error("invalid reference path or role");
}

function listFiles(dir: string): string[] {
  if (!existsSync(dir) || lstatSync(dir).isSymbolicLink()) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(dir, entry.name);
    if (entry.isSymbolicLink()) return [];
    return entry.isDirectory()
      ? listFiles(path)
      : entry.isFile()
        ? [realpathSync(path)]
        : [];
  });
}

/** Validate a PCM/IEEE-float WAV container without relying on its filename. */
function validWav(bytes: Buffer): boolean {
  if (
    bytes.length < 44 ||
    bytes.toString("latin1", 0, 4) !== "RIFF" ||
    bytes.toString("latin1", 8, 12) !== "WAVE" ||
    bytes.readUInt32LE(4) + 8 !== bytes.length
  )
    return false;
  let offset = 12,
    format = false,
    data = false,
    blockAlignment = 0;
  while (offset + 8 <= bytes.length) {
    const kind = bytes.toString("latin1", offset, offset + 4),
      size = bytes.readUInt32LE(offset + 4),
      start = offset + 8,
      end = start + size;
    if (end > bytes.length) return false;
    if (kind === "fmt ") {
      if (format || data || size < 16) return false;
      if (
        size !== 16 &&
        (size < 18 || 18 + bytes.readUInt16LE(start + 16) !== size)
      )
        return false;
      const codec = bytes.readUInt16LE(start),
        channels = bytes.readUInt16LE(start + 2),
        rate = bytes.readUInt32LE(start + 4),
        byteRate = bytes.readUInt32LE(start + 8),
        alignment = bytes.readUInt16LE(start + 12),
        bits = bytes.readUInt16LE(start + 14);
      if (codec === 3 && size > 16 && bytes.readUInt16LE(start + 16) !== 0)
        return false;
      if (
        ![1, 3].includes(codec) ||
        channels < 1 ||
        channels > 8 ||
        rate < 8000 ||
        rate > 192000 ||
        ![8, 16, 24, 32].includes(bits) ||
        (codec === 3 && bits !== 32) ||
        alignment !== (channels * bits) / 8 ||
        byteRate !== rate * alignment
      )
        return false;
      blockAlignment = alignment;
      format = true;
    }
    if (kind === "data") {
      if (!format || data || size === 0 || size % blockAlignment !== 0)
        return false;
      data = true;
    }
    offset = end + (size & 1);
  }
  return format && data && offset === bytes.length;
}

// Ogg uses the non-reflected CRC-32 polynomial, with the checksum field zeroed.
const oggCrcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value << 24;
  for (let i = 0; i < 8; i++)
    crc = (crc << 1) ^ (crc & 0x80000000 ? 0x04c11db7 : 0);
  return crc >>> 0;
});

/** Check Opus packet framing and frame lengths without decoding samples. */
function validOpusPacket(packet: Buffer): boolean {
  if (!packet.length) return false;
  const code = packet[0] & 3,
    config = packet[0] >>> 3;
  const duration =
    config < 12
      ? [10, 20, 40, 60][config % 4]
      : config < 16
        ? [10, 20][config % 2]
        : [2.5, 5, 10, 20][config % 4];
  let cursor = 1,
    end = packet.length;
  const readLength = (): number | null => {
    if (cursor >= end) return null;
    const first = packet[cursor++];
    if (first < 252) return first;
    if (cursor >= end) return null;
    return first + 4 * packet[cursor++];
  };
  if (code === 0) return end - cursor <= 1275;
  if (code === 1) return (end - cursor) % 2 === 0 && (end - cursor) / 2 <= 1275;
  if (code === 2) {
    const first = readLength();
    return (
      first !== null && first <= end - cursor && end - cursor - first <= 1275
    );
  }
  if (cursor >= end) return false;
  const control = packet[cursor++],
    count = control & 63;
  if (!count || count * duration > 120) return false;
  if (control & 64) {
    let padding = 0,
      value = 255;
    while (value === 255) {
      if (cursor >= end) return false;
      value = packet[cursor++];
      padding += value === 255 ? 254 : value;
    }
    end -= padding;
    if (end < cursor) return false;
  }
  if (!(control & 128))
    return (end - cursor) % count === 0 && (end - cursor) / count <= 1275;
  let total = 0;
  for (let i = 1; i < count; i++) {
    const length = readLength();
    if (length === null) return false;
    total += length;
  }
  return total <= end - cursor && end - cursor - total <= 1275;
}

function opusPacketSamples(packet: Buffer): number {
  const config = packet[0] >>> 3,
    code = packet[0] & 3;
  const duration =
    config < 12
      ? [10, 20, 40, 60][config % 4]
      : config < 16
        ? [10, 20][config % 2]
        : [2.5, 5, 10, 20][config % 4];
  const count = code === 0 ? 1 : code === 3 ? packet[1] & 63 : 2;
  return duration * 48 * count;
}

/** Validate a single mono/stereo Ogg Opus stream's framing and headers.
 * See RFC 7845 and https://xiph.org/ogg/doc/framing.html.
 * This checks container integrity, not whether an audio decoder can play it.
 */
function validOpus(bytes: Buffer): boolean {
  let offset = 0,
    serial: number | null = null,
    sequence = 0;
  let continuation = false,
    ended = false,
    packetParts: Buffer[] = [],
    lastAudioGranule: bigint | null = null,
    initialAudioGranule: bigint | null = null;
  const packets: Buffer[] = [];
  while (offset < bytes.length) {
    if (
      ended ||
      offset + 27 > bytes.length ||
      bytes.toString("latin1", offset, offset + 4) !== "OggS" ||
      bytes[offset + 4] !== 0
    )
      return false;
    const flags = bytes[offset + 5],
      segments = bytes[offset + 26];
    if (
      flags & ~7 ||
      !segments ||
      offset + 27 + segments > bytes.length ||
      !!(flags & 1) !== continuation ||
      (sequence === 0 ? !(flags & 2) : !!(flags & 2))
    )
      return false;
    const stream = bytes.readUInt32LE(offset + 14);
    if (serial === null) serial = stream;
    if (stream !== serial || bytes.readUInt32LE(offset + 18) !== sequence++)
      return false;
    let length = 0;
    for (let i = 0; i < segments; i++) length += bytes[offset + 27 + i];
    const dataStart = offset + 27 + segments,
      end = dataStart + length;
    if (end > bytes.length) return false;
    let crc = 0;
    for (let i = offset; i < end; i++) {
      const byte = i >= offset + 22 && i < offset + 26 ? 0 : bytes[i];
      crc = ((crc << 8) ^ oggCrcTable[((crc >>> 24) ^ byte) & 255]) >>> 0;
    }
    if (crc !== bytes.readUInt32LE(offset + 22)) return false;
    let cursor = dataStart;
    const countBefore = packets.length;
    for (let i = 0; i < segments; i++) {
      const size = bytes[offset + 27 + i];
      packetParts.push(bytes.subarray(cursor, cursor + size));
      cursor += size;
      if (size < 255) {
        packets.push(Buffer.concat(packetParts));
        packetParts = [];
      }
    }
    continuation = packetParts.length > 0;
    const granule = bytes.readBigInt64LE(offset + 6);
    if (
      sequence === 1 &&
      (packets.length - countBefore !== 1 || continuation || granule !== 0n)
    )
      return false;
    if (
      countBefore < 2 &&
      packets.length >= 2 &&
      (packets.length !== 2 || continuation || granule !== 0n)
    )
      return false;
    if (sequence > 1 && packets.length === countBefore && granule !== -1n)
      return false;
    if (countBefore >= 2 && packets.length > countBefore) {
      const completed = packets.slice(countBefore);
      if (!completed.every(validOpusPacket)) return false;
      const samples = BigInt(
        completed.reduce((sum, packet) => sum + opusPacketSamples(packet), 0),
      );
      if (granule < 0n) return false;
      if (lastAudioGranule === null) {
        if (!(flags & 4) && granule < samples) return false;
        initialAudioGranule = granule >= samples ? granule - samples : 0n;
      } else if (flags & 4) {
        if (granule < lastAudioGranule || granule > lastAudioGranule + samples)
          return false;
      } else if (granule !== lastAudioGranule + samples) return false;
      lastAudioGranule = granule;
    }
    ended = !!(flags & 4);
    if (ended && (continuation || end !== bytes.length)) return false;
    offset = end;
  }
  if (!ended || packets.length < 3) return false;
  const [head, tags, ...audio] = packets;
  if (
    head.length !== 19 ||
    head.toString("latin1", 0, 8) !== "OpusHead" ||
    head[8] !== 1 ||
    ![1, 2].includes(head[9]) ||
    head[18] !== 0 ||
    tags.length < 16 ||
    tags.toString("latin1", 0, 8) !== "OpusTags" ||
    !audio.every(validOpusPacket) ||
    lastAudioGranule === null ||
    initialAudioGranule === null ||
    lastAudioGranule - initialAudioGranule < BigInt(head.readUInt16LE(10))
  )
    return false;
  const vendorLength = tags.readUInt32LE(8);
  let cursor = 12 + vendorLength;
  if (cursor + 4 > tags.length) return false;
  const comments = tags.readUInt32LE(cursor);
  cursor += 4;
  for (let i = 0; i < comments; i++) {
    if (cursor + 4 > tags.length) return false;
    const size = tags.readUInt32LE(cursor);
    cursor += 4 + size;
    if (cursor > tags.length) return false;
  }
  return true;
}

/** Return all diagnostics, rather than stopping at the first bad asset. */
export function validateAssets(
  root: string,
  value: unknown,
  required: readonly string[] = REQUIRED_ASSET_PREFIXES,
  allowDraft = false,
): string[] {
  const errors: string[] = [];
  if (
    !value ||
    typeof value !== "object" ||
    !Array.isArray((value as Entry).assets)
  )
    return ["manifest: expected an object containing an assets array"];
  const assets = (value as { assets: unknown[] }).assets;
  const ids = new Set<string>();
  const coverage = new Set<string>();
  const strict = required === REQUIRED_ASSET_PREFIXES && !allowDraft;
  const runtimeFiles = new Set<string>();
  const runtimeInodes = new Set<string>();
  const registerRuntime = (path: string, error: (message: string) => void) => {
    const real = realpathSync(path),
      stat = statSync(path, { bigint: true });
    const inode = `${stat.dev}:${stat.ino}`;
    if (runtimeFiles.has(real) || runtimeInodes.has(inode))
      error("runtime file is registered more than once");
    runtimeFiles.add(real);
    runtimeInodes.add(inode);
  };
  rejectSymlinks(resolve(root, "public"), root, errors);
  rejectSymlinks(resolve(root, GODOT_ART), root, errors, "godot");
  for (const item of assets) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push("manifest: asset must be an object");
      continue;
    }
    const a = item as Entry;
    const id = nonempty(a.id) ? a.id : "<missing id>";
    const error = (message: string) => errors.push(`${id}: ${message}`);
    if (!STABLE_ID.test(id)) error("invalid stable id");
    if (ids.has(id)) error("duplicate id");
    ids.add(id);
    if (a.status !== "approved" && !(allowDraft && a.status === "draft"))
      error(
        allowDraft
          ? "status must be approved or draft"
          : "status must be approved for release",
      );
    if (Array.isArray(a.covers))
      for (const entry of a.covers) {
        if (
          nonempty(entry) &&
          ((entry.startsWith("corner.") && id.startsWith("tex.corner.")) ||
            (entry.startsWith("hardware.") &&
              id.startsWith("mesh.hardware.")) ||
            (entry.startsWith("audio.") && id.startsWith("audio.")))
        )
          coverage.add(entry);
        else error("coverage entries must be nonempty strings");
      }
    if (id.startsWith("audio.") && a.kind !== "audio")
      error("audio assets must use audio kind");
    if (a.kind === "audio" && !id.startsWith("audio."))
      error("audio kind requires an audio asset id");
    if (
      id.startsWith("tex.") &&
      // A ui-code texture is painted at runtime from its source file.
      !["baseColor", "dataMap", "texture", "ui-code"].includes(String(a.kind))
    )
      error("texture asset kind is invalid");
    for (const key of [
      "kind",
      "consumer",
      "generator",
      "creationDate",
      "rightsNotes",
    ])
      if (!nonempty(a[key])) error(`${key} is required`);
    if (
      !a.review ||
      typeof a.review !== "object" ||
      Array.isArray(a.review) ||
      (a.review as Entry).result !==
        (allowDraft && a.status === "draft" ? "draft" : "approved") ||
      !nonempty((a.review as Entry).reviewer) ||
      !nonempty((a.review as Entry).date) ||
      !/^\d{4}-\d{2}-\d{2}$/.test((a.review as Entry).date as string)
    )
      error(
        allowDraft && a.status === "draft"
          ? "review must record draft status, reviewer and date"
          : "review must record an approval, reviewer and date",
      );
    if (nonempty(a.creationDate) && !/^\d{4}-\d{2}-\d{2}$/.test(a.creationDate))
      error("creationDate must be YYYY-MM-DD");
    if (!Number.isSafeInteger(a.revision) || (a.revision as number) < 1)
      error("revision must be positive");
    if (!Number.isSafeInteger(a.byteBudget) || (a.byteBudget as number) <= 0)
      error("byteBudget must be positive");
    if (!Array.isArray(a.sourcePaths) || !a.sourcePaths.length)
      error("sourcePaths must identify retained sources");
    else
      for (const source of a.sourcePaths)
        if (!confinedFile(root, ".", source))
          error(`missing or unsafe source path: ${String(source)}`);
    checkReferences(root, a, error);
    if (
      nonempty(a.generator) &&
      /imagegen/i.test(a.generator) &&
      !confinedFile(root, ".", a.promptPath)
    )
      error("image generation requires a retained prompt path");
    const sourceOnly =
      a.kind === "concept" ||
      a.kind === "parametric" ||
      a.kind === "ui-code" ||
      (allowDraft && a.status === "draft" && a.runtimePath === null);
    let file: string | null;
    if (
      sourceOnly &&
      a.runtimePath === null &&
      Array.isArray(a.sourcePaths) &&
      a.sourcePaths.length
    )
      file = confinedFile(root, ".", a.sourcePaths[0]);
    else file = confinedFile(root, "public/assets", a.runtimePath);
    if (!file) {
      error("missing or unsafe runtime path (or source for source-only asset)");
      continue;
    }
    if (!(sourceOnly && a.runtimePath === null)) {
      registerRuntime(file, error);
    }
    const bytes = readFileSync(file);
    if (typeof a.byteBudget === "number" && bytes.length > a.byteBudget)
      error("byte budget exceeded");
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (a.sha256 !== digest) error("sha256 does not match file contents");
    const extension = extname(file).toLowerCase();
    if (id.startsWith("audio.")) {
      const compressed = extension === ".opus" || extension === ".ogg";
      if (
        compressed
          ? !validOpus(bytes)
          : extension !== ".wav" || !validWav(bytes)
      )
        error("unsupported or invalid audio file");
      if (strict && !compressed)
        error("release audio requires compressed Opus");
      if (compressed) {
        const fallback = confinedFile(root, "public/assets", a.fallbackPath);
        if (!fallback || extname(fallback).toLowerCase() !== ".wav") {
          error("missing or unsafe WAV fallback");
        } else {
          registerRuntime(fallback, error);
          const fallbackBytes = readFileSync(fallback);
          if (!validWav(fallbackBytes)) error("invalid WAV fallback");
          if (
            a.fallbackSha256 !==
            createHash("sha256").update(fallbackBytes).digest("hex")
          )
            error("fallback sha256 does not match file contents");
          if (
            !Number.isSafeInteger(a.fallbackByteBudget) ||
            (a.fallbackByteBudget as number) <= 0 ||
            fallbackBytes.length > (a.fallbackByteBudget as number)
          )
            error("fallback byte budget is invalid or exceeded");
        }
      }
    }
    if (
      (id.startsWith("tex.") && a.kind !== "ui-code") ||
      id.startsWith("concept.") ||
      [".png", ".webp", ".jpg", ".jpeg", ".avif"].includes(extension)
    ) {
      const info = extension === ".png" ? pngInfo(bytes) : null;
      if (!info) {
        error(`unsupported or invalid image: ${extension}`);
        continue;
      }
      if (!dimensions(a.targetDimensions) || !dimensions(a.actualDimensions))
        error("image dimensions are required");
      else if (
        a.actualDimensions[0] !== info.width ||
        a.actualDimensions[1] !== info.height
      )
        error("actual dimensions do not match file");
      if (strict && (info.width < 256 || info.height < 256))
        error("image is too small for production review");
      if (
        dimensions(a.targetDimensions) &&
        dimensions(a.actualDimensions) &&
        (a.targetDimensions[0] !== a.actualDimensions[0] ||
          a.targetDimensions[1] !== a.actualDimensions[1]) &&
        !nonempty(a.resolutionException)
      )
        error(
          "different target dimensions require a reviewed resolution exception",
        );
      if (
        typeof a.alphaRequired !== "boolean" ||
        a.alphaRequired !== info.alpha
      )
        error("alpha policy does not match image channels");
      if (a.alphaRequired === true && !info.transparent)
        error("required transparent image contains no transparency");
      if (!["sRGB", "linear"].includes(String(a.colorSpace)))
        error("image colorSpace must be sRGB or linear");
      if (
        (a.kind === "baseColor" || id.startsWith("tex.playfield.base")) &&
        a.colorSpace !== "sRGB"
      )
        error("base color images must use sRGB");
      if (a.kind === "dataMap" && a.colorSpace !== "linear")
        error("numeric texture maps must use linear color space");
      if (!nonempty(a.uvLayout))
        error("image UV or mesh consumer layout is required");
      else if (a.uvLayout.includes("/") && !confinedFile(root, ".", a.uvLayout))
        error("UV layout path is missing or unsafe");
    }
  }
  const godotAssets = (value as Entry).godotAssets;
  if (godotAssets !== undefined && !Array.isArray(godotAssets))
    errors.push("manifest: godotAssets must be an array");
  const godotIds = new Set<string>();
  for (const item of Array.isArray(godotAssets) ? godotAssets : []) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push("manifest: Godot asset must be an object");
      continue;
    }
    const a = item as Entry;
    const id = nonempty(a.id) ? a.id : "<missing id>";
    const error = (message: string) => errors.push(`${id}: ${message}`);
    const draft = allowDraft && a.status === "draft";
    if (!STABLE_ID.test(id)) error("invalid stable id");
    if (ids.has(id) || godotIds.has(id)) error("duplicate id");
    godotIds.add(id);
    if (a.status !== "approved" && !draft)
      error(
        allowDraft
          ? "status must be approved or draft"
          : "status must be approved for release",
      );
    if (
      !a.review ||
      typeof a.review !== "object" ||
      Array.isArray(a.review) ||
      (a.review as Entry).result !== (draft ? "draft" : "approved") ||
      !nonempty((a.review as Entry).reviewer) ||
      !nonempty((a.review as Entry).date) ||
      !/^\d{4}-\d{2}-\d{2}$/.test((a.review as Entry).date as string)
    )
      error(
        draft
          ? "review must record draft status, reviewer and date"
          : "review must record an approval, reviewer and date",
      );
    for (const key of [
      "kind",
      "consumer",
      "generator",
      "creationDate",
      "rightsNotes",
    ])
      if (!nonempty(a[key])) error(`${key} is required`);
    if (nonempty(a.creationDate) && !/^\d{4}-\d{2}-\d{2}$/.test(a.creationDate))
      error("creationDate must be YYYY-MM-DD");
    if (!Number.isSafeInteger(a.revision) || (a.revision as number) < 1)
      error("revision must be positive");
    if (!Number.isSafeInteger(a.byteBudget) || (a.byteBudget as number) <= 0)
      error("byteBudget must be positive");
    if (!Array.isArray(a.sourcePaths) || !a.sourcePaths.length)
      error("sourcePaths must identify retained sources");
    else
      for (const source of a.sourcePaths)
        if (!confinedFile(root, ".", source))
          error(`missing or unsafe source path: ${String(source)}`);
    const source = Array.isArray(a.sourcePaths)
      ? confinedFile(root, ".", a.sourcePaths[0])
      : null;
    if (
      source &&
      a.sourceSha256 !== undefined &&
      a.sourceSha256 !==
        createHash("sha256").update(readFileSync(source)).digest("hex")
    )
      error("sourceSha256 does not match the first source path");
    if (
      nonempty(a.generator) &&
      /imagegen/i.test(a.generator) &&
      !confinedFile(root, ".", a.promptPath)
    )
      error("image generation requires a retained prompt path");
    checkReferences(root, a, error);
    if (a.sourceUrl !== undefined) {
      if (!httpsUrl(a.sourceUrl)) error("sourceUrl must be an https URL");
      if (!httpsUrl(a.licenseUrl))
        error("licenseUrl must be an https URL when sourceUrl is present");
    }
    const name =
      nonempty(a.runtimePath) && a.runtimePath.startsWith(GODOT_ART)
        ? a.runtimePath.slice(GODOT_ART.length)
        : null;
    if (name === null) error(`runtime path must lie under ${GODOT_ART}`);
    const file = name === null ? null : confinedFile(root, GODOT_ART, name);
    if (name !== null && !file) error("missing or unsafe runtime path");
    if (!file) continue;
    registerRuntime(file, error);
    const bytes = readFileSync(file);
    if (typeof a.byteBudget === "number" && bytes.length > a.byteBudget)
      error("byte budget exceeded");
    if (a.sha256 !== createHash("sha256").update(bytes).digest("hex"))
      error("sha256 does not match file contents");
    const extension = extname(file).toLowerCase();
    const size =
      extension === ".png"
        ? pngInfo(bytes)
        : extension === ".webp"
          ? webpInfo(bytes)
          : extension === ".hdr"
            ? hdrInfo(bytes)
            : null;
    if (!size) {
      error(`unsupported or invalid image: ${extension}`);
      continue;
    }
    if (!dimensions(a.targetDimensions) || !dimensions(a.actualDimensions))
      error("image dimensions are required");
    else if (
      a.actualDimensions[0] !== size.width ||
      a.actualDimensions[1] !== size.height
    )
      error("actual dimensions do not match file");
  }
  for (const prefix of required)
    if (
      ![...ids].some((id) =>
        prefix.endsWith(".")
          ? id.startsWith(prefix)
          : id === prefix || id.startsWith(`${prefix}.`),
      )
    )
      errors.push(`manifest: missing required family ${prefix}`);
  if (strict) {
    for (const file of listFiles(resolve(root, "public/assets")))
      if (!runtimeFiles.has(file))
        errors.push(
          `manifest: unregistered runtime file ${relative(root, file)}`,
        );
    const unregistered = listFiles(resolve(root, GODOT_ART)).filter(
      (file) => !file.endsWith(".import") && !runtimeFiles.has(file),
    );
    if (unregistered.length) {
      const realRoot = realpathSync(root);
      for (const file of unregistered)
        errors.push(
          `manifest: unregistered Godot runtime file ${relative(realRoot, file)}`,
        );
    }
    for (const item of [
      ...[1, 2, 3, 4].map((n) => `corner.${n}`),
      ...[
        "ball",
        "flipper",
        "bumper",
        "post",
        "target",
        "spinner",
        "kicker",
        "gate",
        "ramp",
      ].map((name) => `hardware.${name}`),
      ...[
        "coil",
        "rubber",
        "steel",
        "rolling",
        "gate",
        "target",
        "spinner",
        "drain",
        "trough",
        "launch",
        "score",
      ].map((name) => `audio.${name}`),
    ])
      if (!coverage.has(item))
        errors.push(`manifest: missing production coverage ${item}`);
  }
  return errors;
}

const isCli =
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && args[0] !== "--draft"))
      throw new Error("Use --draft or no arguments");
    const draft = args[0] === "--draft";
    const manifest = JSON.parse(
      readFileSync(resolve(root, "assets/manifests/assets.json"), "utf8"),
    ) as unknown;
    const errors = validateAssets(
      root,
      manifest,
      draft ? [] : REQUIRED_ASSET_PREFIXES,
      draft,
    );
    if (errors.length) {
      for (const error of errors) console.error(error);
      process.exitCode = 1;
    } else
      console.log(
        draft
          ? "Draft source records are valid; release validation is still required."
          : "Release asset manifest is valid.",
      );
  } catch (error) {
    console.error(
      `manifest: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  }
}
