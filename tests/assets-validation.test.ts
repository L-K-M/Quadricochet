import { createHash } from "node:crypto";
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readFileSync,
  writeFileSync,
  symlinkSync,
  linkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { validateAssets } from "../scripts/validate-assets";

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "quad-assets-test-"));
  mkdirSync(join(root, "assets/source"), { recursive: true });
  mkdirSync(join(root, "public/assets"), { recursive: true });
  const content = Buffer.alloc(46);
  content.write("RIFF", 0);
  content.writeUInt32LE(38, 4);
  content.write("WAVEfmt ", 8);
  content.writeUInt32LE(16, 16);
  content.writeUInt16LE(1, 20);
  content.writeUInt16LE(1, 22);
  content.writeUInt32LE(8000, 24);
  content.writeUInt32LE(16000, 28);
  content.writeUInt16LE(2, 32);
  content.writeUInt16LE(16, 34);
  content.write("data", 36);
  content.writeUInt32LE(2, 40);
  writeFileSync(join(root, "assets/source/original.wav"), content);
  writeFileSync(join(root, "public/assets/mechanical.wav"), content);
  const asset = {
    id: "audio.mechanical.v1",
    status: "approved",
    kind: "audio",
    consumer: "mixer.mechanical",
    generator: "authored",
    creationDate: "2026-11-27",
    rightsNotes: "self-authored",
    review: {
      result: "approved",
      reviewer: "asset reviewer",
      date: "2026-11-27",
    },
    revision: 1,
    byteBudget: 1024,
    sourcePaths: ["assets/source/original.wav"],
    references: [],
    runtimePath: "mechanical.wav",
    sha256: createHash("sha256").update(content).digest("hex"),
  };
  return {
    root,
    asset,
    close: () => rmSync(root, { recursive: true, force: true }),
  };
}

function tinyPng(alpha = 0, raw = Buffer.from([0, 20, 40, 60, alpha])): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const name = Buffer.from(type),
      size = Buffer.alloc(4),
      checksum = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
    return Buffer.concat([size, name, data, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const sha256 = (bytes: Buffer) =>
  createHash("sha256").update(bytes).digest("hex");

function tinyWebp(
  width: number,
  height: number,
  kind: "VP8 " | "VP8L" | "VP8X" = "VP8X",
): Buffer {
  const chunk = (fourcc: string, payload: Buffer) => {
    const head = Buffer.alloc(8);
    head.write(fourcc, 0, "latin1");
    head.writeUInt32LE(payload.length, 4);
    return Buffer.concat([head, payload]);
  };
  const canvas = Buffer.alloc(10),
    lossless = Buffer.alloc(5),
    lossy = Buffer.alloc(10);
  canvas.writeUIntLE(width - 1, 4, 3);
  canvas.writeUIntLE(height - 1, 7, 3);
  lossless[0] = 0x2f;
  lossless.writeUInt32LE(width - 1 + ((height - 1) << 14), 1);
  lossy.set([0x9d, 0x01, 0x2a], 3);
  lossy.writeUInt16LE(width, 6);
  lossy.writeUInt16LE(height, 8);
  const body = Buffer.concat([
    Buffer.from("WEBP", "latin1"),
    chunk(kind, { VP8X: canvas, VP8L: lossless, "VP8 ": lossy }[kind]),
  ]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length, 0);
  return Buffer.concat([Buffer.from("RIFF", "latin1"), size, body]);
}

function tinyHdr(width: number, height: number): Buffer {
  return Buffer.from(
    `#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`,
    "latin1",
  );
}

function godotFixture() {
  const f = fixture();
  mkdirSync(join(f.root, "godot/art"), { recursive: true });
  const webp = tinyWebp(1672, 941),
    hdr = tinyHdr(1024, 512);
  writeFileSync(join(f.root, "godot/art/playfield.webp"), webp);
  writeFileSync(join(f.root, "godot/art/foundry.hdr"), hdr);
  const record = {
    id: "tex.playfield.godot-v1",
    status: "approved",
    kind: "baseColor",
    consumer: "Godot playfield surface",
    generator: "authored",
    creationDate: "2026-12-09",
    rightsNotes: "self-authored",
    review: {
      result: "approved",
      reviewer: "asset reviewer",
      date: "2026-12-09",
    },
    revision: 1,
    byteBudget: 4096,
    sourcePaths: ["assets/source/original.wav"],
    references: [],
    sourceSha256: sha256(
      readFileSync(join(f.root, "assets/source/original.wav")),
    ),
    runtimePath: "godot/art/playfield.webp",
    targetDimensions: [1672, 941],
    actualDimensions: [1672, 941],
    sha256: sha256(webp),
  };
  const hdrRecord = {
    ...record,
    id: "tex.cabinet.foundry-v1",
    kind: "environment",
    runtimePath: "godot/art/foundry.hdr",
    targetDimensions: [1024, 512],
    actualDimensions: [1024, 512],
    sha256: sha256(hdr),
  };
  return { ...f, webp, hdr, record, hdrRecord };
}

function recalculateOggPage(bytes: Buffer, offset: number): void {
  const segments = bytes[offset + 26];
  const end =
    offset +
    27 +
    segments +
    bytes
      .subarray(offset + 27, offset + 27 + segments)
      .reduce((sum, value) => sum + value, 0);
  bytes.fill(0, offset + 22, offset + 26);
  let crc = 0;
  for (const byte of bytes.subarray(offset, end)) {
    crc ^= byte << 24;
    for (let i = 0; i < 8; i++)
      crc = (crc << 1) ^ (crc & 0x80000000 ? 0x04c11db7 : 0);
  }
  bytes.writeUInt32LE(crc >>> 0, offset + 22);
}

describe("release asset validation", () => {
  it("accepts a complete approved asset with a verified file hash", () => {
    const f = fixture();
    try {
      expect(validateAssets(f.root, { assets: [f.asset] }, ["audio."])).toEqual(
        [],
      );
    } finally {
      f.close();
    }
  });
  it("rejects draft, missing families, changed content and duplicate IDs", () => {
    const f = fixture();
    try {
      const bad = {
        ...f.asset,
        status: "draft",
        sha256: "0".repeat(64),
        byteBudget: 1,
      };
      const errors = validateAssets(f.root, { assets: [bad, bad] }, [
        "audio.",
        "tex.playfield.base",
      ]);
      expect(errors.join("\n")).toMatch(/approved/);
      expect(errors.join("\n")).toMatch(/sha256/);
      expect(errors.join("\n")).toMatch(/budget/);
      expect(errors.join("\n")).toMatch(/duplicate/);
      expect(errors.join("\n")).toMatch(/missing required family/);
    } finally {
      f.close();
    }
  });
  it("rejects traversal and symlinks escaping the permitted asset root", () => {
    const f = fixture();
    try {
      const outside = join(f.root, "outside.wav");
      writeFileSync(outside, "outside");
      symlinkSync(outside, join(f.root, "public/assets/escape.wav"));
      for (const runtimePath of [
        "../outside.wav",
        "/tmp/outside.wav",
        "escape.wav",
      ]) {
        expect(
          validateAssets(
            f.root,
            { assets: [{ ...f.asset, runtimePath }] },
            [],
          ).join("\n"),
        ).toMatch(/unsafe runtime/);
      }
    } finally {
      f.close();
    }
  });
  it("rejects unlisted public symlinks and audio disguised as a source-only asset", () => {
    const f = fixture();
    try {
      symlinkSync(
        join(f.root, "assets/source/original.wav"),
        join(f.root, "public/assets/unlisted.wav"),
      );
      const errors = validateAssets(
        f.root,
        { assets: [{ ...f.asset, kind: "parametric", runtimePath: null }] },
        [],
      );
      expect(errors.join("\n")).toMatch(/symbolic link/);
      expect(errors.join("\n")).toMatch(/audio assets must use audio kind/);
    } finally {
      f.close();
    }
  });
  it("rejects a fake WAV file even when its hash is correct", () => {
    const f = fixture();
    try {
      const fake = Buffer.from("runtime asset\n");
      writeFileSync(join(f.root, "public/assets/mechanical.wav"), fake);
      const asset = {
        ...f.asset,
        sha256: createHash("sha256").update(fake).digest("hex"),
      };
      expect(
        validateAssets(f.root, { assets: [asset] }, []).join("\n"),
      ).toMatch(/invalid audio/);
    } finally {
      f.close();
    }
  });
  it("rejects uncompressed release audio and repeated runtime files, including hard links", () => {
    const f = fixture();
    try {
      expect(validateAssets(f.root, { assets: [f.asset] }).join("\n")).toMatch(
        /requires compressed Opus/,
      );
      const same = { ...f.asset, id: "audio.other.v1" };
      expect(
        validateAssets(f.root, { assets: [f.asset, same] }, []).join("\n"),
      ).toMatch(/registered more than once/);
      linkSync(
        join(f.root, "public/assets/mechanical.wav"),
        join(f.root, "public/assets/hardlink.wav"),
      );
      expect(
        validateAssets(
          f.root,
          { assets: [f.asset, { ...same, runtimePath: "hardlink.wav" }] },
          [],
        ).join("\n"),
      ).toMatch(/registered more than once/);
      expect(
        validateAssets(
          f.root,
          { assets: [{ ...f.asset, id: "misc.sound" }] },
          [],
        ).join("\n"),
      ).toMatch(/audio kind requires/);
    } finally {
      f.close();
    }
  });
  it("rejects partial WAV sample frames and high-bit magic bytes", () => {
    const f = fixture();
    try {
      const wav = readFileSync(join(f.root, "public/assets/mechanical.wav"));
      for (const mutation of [
        (bytes: Buffer) => bytes.writeUInt32LE(1, 40),
        (bytes: Buffer) => {
          bytes[0] |= 128;
        },
      ]) {
        const broken = Buffer.from(wav);
        mutation(broken);
        writeFileSync(join(f.root, "public/assets/mechanical.wav"), broken);
        const asset = {
          ...f.asset,
          sha256: createHash("sha256").update(broken).digest("hex"),
        };
        expect(
          validateAssets(f.root, { assets: [asset] }, []).join("\n"),
        ).toMatch(/invalid audio/);
      }
      const invalidExtension = Buffer.concat([
        wav.subarray(0, 36),
        Buffer.from([2, 0]),
        wav.subarray(36),
      ]);
      invalidExtension.writeUInt32LE(18, 16);
      invalidExtension.writeUInt32LE(invalidExtension.length - 8, 4);
      writeFileSync(
        join(f.root, "public/assets/mechanical.wav"),
        invalidExtension,
      );
      expect(
        validateAssets(
          f.root,
          {
            assets: [
              {
                ...f.asset,
                sha256: createHash("sha256")
                  .update(invalidExtension)
                  .digest("hex"),
              },
            ],
          },
          [],
        ).join("\n"),
      ).toMatch(/invalid audio/);
      const invalidFloat = Buffer.alloc(64);
      invalidFloat.write("RIFF", 0);
      invalidFloat.writeUInt32LE(56, 4);
      invalidFloat.write("WAVEfmt ", 8);
      invalidFloat.writeUInt32LE(20, 16);
      invalidFloat.writeUInt16LE(3, 20);
      invalidFloat.writeUInt16LE(1, 22);
      invalidFloat.writeUInt32LE(8000, 24);
      invalidFloat.writeUInt32LE(32000, 28);
      invalidFloat.writeUInt16LE(4, 32);
      invalidFloat.writeUInt16LE(32, 34);
      invalidFloat.writeUInt16LE(2, 36);
      invalidFloat.write("fact", 40);
      invalidFloat.writeUInt32LE(4, 44);
      invalidFloat.writeUInt32LE(1, 48);
      invalidFloat.write("data", 52);
      invalidFloat.writeUInt32LE(4, 56);
      writeFileSync(join(f.root, "public/assets/mechanical.wav"), invalidFloat);
      expect(
        validateAssets(
          f.root,
          {
            assets: [
              {
                ...f.asset,
                sha256: createHash("sha256").update(invalidFloat).digest("hex"),
              },
            ],
          },
          [],
        ).join("\n"),
      ).toMatch(/invalid audio/);
      const fmt = wav.subarray(12, 36),
        data = wav.subarray(36);
      for (const chunks of [
        [data, fmt],
        [fmt, fmt, data],
        [fmt, data, data],
      ]) {
        const malformed = Buffer.concat([wav.subarray(0, 12), ...chunks]);
        malformed.writeUInt32LE(malformed.length - 8, 4);
        writeFileSync(join(f.root, "public/assets/mechanical.wav"), malformed);
        expect(
          validateAssets(
            f.root,
            {
              assets: [
                {
                  ...f.asset,
                  sha256: createHash("sha256").update(malformed).digest("hex"),
                },
              ],
            },
            [],
          ).join("\n"),
        ).toMatch(/invalid audio/);
      }
    } finally {
      f.close();
    }
  });
  it("checks Opus framing and its independently hashed WAV fallback", () => {
    const f = fixture();
    try {
      const opus = readFileSync(
        new URL("./fixtures/synthetic-tone.opus", import.meta.url),
      );
      const fallback = readFileSync(
        join(f.root, "public/assets/mechanical.wav"),
      );
      writeFileSync(join(f.root, "public/assets/mechanical.opus"), opus);
      const asset = {
        ...f.asset,
        runtimePath: "mechanical.opus",
        sha256: createHash("sha256").update(opus).digest("hex"),
        fallbackPath: "mechanical.wav",
        fallbackSha256: createHash("sha256").update(fallback).digest("hex"),
        fallbackByteBudget: 1024,
      };
      expect(validateAssets(f.root, { assets: [asset] }, [])).toEqual([]);
      for (const mutation of [
        (bytes: Buffer) => {
          bytes[6] = 1;
          recalculateOggPage(bytes, 0);
        },
        (bytes: Buffer) => {
          bytes[0] |= 128;
          recalculateOggPage(bytes, 0);
        },
        (bytes: Buffer) => {
          const second = 27 + bytes[26] + bytes[27];
          const third = second + 27 + bytes[second + 26] + bytes[second + 27];
          const audioStart = third + 27 + bytes[third + 26];
          bytes[audioStart] = (bytes[audioStart] & ~3) | 3;
          bytes[audioStart + 1] &= 0xc0;
          recalculateOggPage(bytes, third);
        },
      ]) {
        const invalid = Buffer.from(opus);
        mutation(invalid);
        writeFileSync(join(f.root, "public/assets/mechanical.opus"), invalid);
        expect(
          validateAssets(
            f.root,
            {
              assets: [
                {
                  ...asset,
                  sha256: createHash("sha256").update(invalid).digest("hex"),
                },
              ],
            },
            [],
          ).join("\n"),
        ).toMatch(/invalid audio/);
      }
      const second = 27 + opus[26] + opus[27];
      const third = second + 27 + opus[second + 26] + opus[second + 27];
      const segmentCount = opus[third + 26];
      const lacing = opus.subarray(third + 27, third + 27 + segmentCount);
      const payload = opus.subarray(third + 27 + segmentCount);
      const firstLength = lacing[0] + lacing[1];
      const firstHeader = Buffer.from(opus.subarray(third, third + 27));
      firstHeader[5] = 0;
      firstHeader[26] = 2;
      firstHeader.writeBigInt64LE(1920n, 6);
      const validFirst = Buffer.concat([
        firstHeader,
        lacing.subarray(0, 2),
        payload.subarray(0, firstLength),
      ]);
      recalculateOggPage(validFirst, 0);
      const lastHeader = Buffer.from(opus.subarray(third, third + 27));
      lastHeader[26] = segmentCount - 2;
      lastHeader.writeUInt32LE(lastHeader.readUInt32LE(18) + 1, 18);
      const validLast = Buffer.concat([
        lastHeader,
        lacing.subarray(2),
        payload.subarray(firstLength),
      ]);
      recalculateOggPage(validLast, 0);
      const split = Buffer.concat([
        opus.subarray(0, third),
        validFirst,
        validLast,
      ]);
      writeFileSync(join(f.root, "public/assets/mechanical.opus"), split);
      expect(
        validateAssets(
          f.root,
          {
            assets: [
              {
                ...asset,
                sha256: createHash("sha256").update(split).digest("hex"),
              },
            ],
          },
          [],
        ),
      ).toEqual([]);
      const offsetHeaders = Buffer.from(opus.subarray(0, third));
      offsetHeaders.writeUInt16LE(2000, 38);
      recalculateOggPage(offsetHeaders, 0);
      const makeAudioPage = (
        index: number,
        pageSequence: number,
        granule: bigint,
        flags: number,
      ) => {
        const header = Buffer.from(opus.subarray(third, third + 27));
        header[5] = flags;
        header[26] = 1;
        header.writeUInt32LE(pageSequence, 18);
        header.writeBigInt64LE(granule, 6);
        const start = index === 0 ? 0 : lacing[0];
        const page = Buffer.concat([
          header,
          lacing.subarray(index, index + 1),
          payload.subarray(start, start + lacing[index]),
        ]);
        recalculateOggPage(page, 0);
        return page;
      };
      const shortPreskip = Buffer.concat([
        offsetHeaders,
        makeAudioPage(0, 2, 10960n, 0),
        makeAudioPage(1, 3, 11920n, 4),
      ]);
      writeFileSync(
        join(f.root, "public/assets/mechanical.opus"),
        shortPreskip,
      );
      expect(
        validateAssets(
          f.root,
          {
            assets: [
              {
                ...asset,
                sha256: createHash("sha256").update(shortPreskip).digest("hex"),
              },
            ],
          },
          [],
        ).join("\n"),
      ).toMatch(/invalid audio/);
      const firstAudio = Buffer.from(opus.subarray(third));
      firstAudio[5] = 0;
      firstAudio.writeBigInt64LE(0n, 6);
      recalculateOggPage(firstAudio, 0);
      const finalAudio = Buffer.from(opus.subarray(third));
      finalAudio.writeUInt32LE(finalAudio.readUInt32LE(18) + 1, 18);
      recalculateOggPage(finalAudio, 0);
      const invalidGranule = Buffer.concat([
        opus.subarray(0, third),
        firstAudio,
        finalAudio,
      ]);
      writeFileSync(
        join(f.root, "public/assets/mechanical.opus"),
        invalidGranule,
      );
      expect(
        validateAssets(
          f.root,
          {
            assets: [
              {
                ...asset,
                sha256: createHash("sha256")
                  .update(invalidGranule)
                  .digest("hex"),
              },
            ],
          },
          [],
        ).join("\n"),
      ).toMatch(/invalid audio/);
      writeFileSync(join(f.root, "public/assets/mechanical.opus"), opus);
      expect(
        validateAssets(
          f.root,
          { assets: [{ ...asset, fallbackSha256: "0".repeat(64) }] },
          [],
        ).join("\n"),
      ).toMatch(/fallback sha256/);
      expect(
        validateAssets(
          f.root,
          { assets: [{ ...asset, fallbackPath: "../outside.wav" }] },
          [],
        ).join("\n"),
      ).toMatch(/unsafe WAV fallback/);
      const damaged = Buffer.from(opus);
      damaged[damaged.length - 1] ^= 1;
      writeFileSync(join(f.root, "public/assets/mechanical.opus"), damaged);
      asset.sha256 = createHash("sha256").update(damaged).digest("hex");
      expect(
        validateAssets(f.root, { assets: [asset] }, []).join("\n"),
      ).toMatch(/invalid audio/);
    } finally {
      f.close();
    }
  });
  it("does not silently accept an image it cannot inspect", () => {
    const f = fixture();
    try {
      writeFileSync(join(f.root, "public/assets/image.webp"), "not an image");
      const bad = {
        ...f.asset,
        runtimePath: "image.webp",
        sha256: createHash("sha256").update("not an image").digest("hex"),
      };
      expect(validateAssets(f.root, { assets: [bad] }, []).join("\n")).toMatch(
        /unsupported or invalid image/,
      );
    } finally {
      f.close();
    }
  });
  it("checks actual PNG dimensions, alpha, checksums and compressed data", () => {
    const f = fixture();
    try {
      const png = tinyPng();
      const image = {
        ...f.asset,
        id: "tex.playfield.base.v1",
        kind: "baseColor",
        runtimePath: "image.png",
        targetDimensions: [1, 1],
        actualDimensions: [1, 1],
        alphaRequired: true,
        colorSpace: "sRGB",
        uvLayout: "mesh.playfield",
        sha256: createHash("sha256").update(png).digest("hex"),
      };
      writeFileSync(join(f.root, "public/assets/image.png"), png);
      expect(validateAssets(f.root, { assets: [image] }, [])).toEqual([]);
      expect(
        validateAssets(
          f.root,
          {
            assets: [
              { ...image, actualDimensions: [2, 1], alphaRequired: false },
            ],
          },
          [],
        ).join("\n"),
      ).toMatch(/dimensions/);
      const damaged = Buffer.from(png);
      damaged[45] ^= 1;
      writeFileSync(join(f.root, "public/assets/image.png"), damaged);
      image.sha256 = createHash("sha256").update(damaged).digest("hex");
      expect(
        validateAssets(f.root, { assets: [image] }, []).join("\n"),
      ).toMatch(/invalid image/);
      const opaque = tinyPng(255);
      writeFileSync(join(f.root, "public/assets/image.png"), opaque);
      image.sha256 = createHash("sha256").update(opaque).digest("hex");
      expect(
        validateAssets(f.root, { assets: [image] }, []).join("\n"),
      ).toMatch(/no transparency/);
      const truncated = tinyPng(0, Buffer.from([0]));
      writeFileSync(join(f.root, "public/assets/image.png"), truncated);
      image.sha256 = createHash("sha256").update(truncated).digest("hex");
      expect(
        validateAssets(f.root, { assets: [image] }, []).join("\n"),
      ).toMatch(/invalid image/);
    } finally {
      f.close();
    }
  });
});

it("validates retained draft sources without weakening release checks", () => {
  const f = fixture();
  try {
    const draft = {
      ...f.asset,
      status: "draft",
      runtimePath: null,
      review: {
        result: "draft",
        reviewer: "work in progress",
        date: "2026-11-28",
      },
    };
    expect(validateAssets(f.root, { assets: [draft] }, [], true)).toEqual([]);
    const strict = validateAssets(f.root, { assets: [draft] }, []);
    expect(strict.join("\n")).toContain("status must be approved for release");
    expect(strict.join("\n")).toContain("missing or unsafe runtime path");
    const release = validateAssets(f.root, { assets: [draft] });
    expect(release.join("\n")).toContain("status must be approved for release");
    expect(release.join("\n")).toContain(
      "missing required family tex.playfield.base",
    );
    expect(release.join("\n")).toContain(
      "missing production coverage audio.rolling",
    );
    expect(
      validateAssets(
        f.root,
        { assets: [{ ...draft, sha256: "0".repeat(64) }] },
        [],
        true,
      ).join("\n"),
    ).toContain("sha256 does not match");
  } finally {
    f.close();
  }
});

describe("Godot asset validation", () => {
  const messages = (
    root: string,
    godotAssets: unknown,
    required: string[] = [],
  ) => validateAssets(root, { assets: [], godotAssets }, required).join("\n");

  it("accepts a valid Godot asset record with no errors", () => {
    const f = godotFixture();
    try {
      expect(
        validateAssets(
          f.root,
          { assets: [f.asset], godotAssets: [f.record, f.hdrRecord] },
          ["audio."],
        ),
      ).toEqual([]);
      expect(validateAssets(f.root, { assets: [f.asset] }, ["audio."])).toEqual(
        [],
      );
      expect(messages(f.root, [])).toBe("");
      const png = tinyPng();
      writeFileSync(join(f.root, "godot/art/occlusion.png"), png);
      expect(
        messages(f.root, [
          {
            ...f.record,
            runtimePath: "godot/art/occlusion.png",
            targetDimensions: [1, 1],
            actualDimensions: [1, 1],
            sha256: sha256(png),
          },
        ]),
      ).toBe("");
    } finally {
      f.close();
    }
  });

  it("rejects a wrong runtime sha256 and an exceeded byte budget", () => {
    const f = godotFixture();
    try {
      expect(
        messages(f.root, [{ ...f.record, sha256: "0".repeat(64) }]),
      ).toMatch(/sha256 does not match file contents/);
      expect(
        messages(f.root, [{ ...f.record, byteBudget: f.webp.length - 1 }]),
      ).toMatch(/byte budget exceeded/);
      expect(
        messages(f.root, [{ ...f.record, byteBudget: f.webp.length }]),
      ).toBe("");
    } finally {
      f.close();
    }
  });

  it("rejects dimension mismatches in WebP and Radiance HDR files", () => {
    const f = godotFixture();
    try {
      for (const kind of ["VP8 ", "VP8L", "VP8X"] as const) {
        const webp = tinyWebp(1672, 941, kind);
        writeFileSync(join(f.root, "godot/art/playfield.webp"), webp);
        const record = { ...f.record, sha256: sha256(webp) };
        expect(messages(f.root, [record])).toBe("");
        for (const actualDimensions of [
          [941, 1672],
          [1673, 941],
          [1672, 940],
        ])
          expect(messages(f.root, [{ ...record, actualDimensions }])).toMatch(
            /actual dimensions do not match file/,
          );
      }
      expect(messages(f.root, [f.hdrRecord])).toBe("");
      for (const actualDimensions of [
        [512, 1024],
        [1024, 511],
        [1025, 512],
      ])
        expect(
          messages(f.root, [{ ...f.hdrRecord, actualDimensions }]),
        ).toMatch(/actual dimensions do not match file/);
      for (const actualDimensions of [[0, 941], [1672], "1672x941"])
        expect(messages(f.root, [{ ...f.record, actualDimensions }])).toMatch(
          /image dimensions are required/,
        );
      expect(
        messages(f.root, [{ ...f.record, targetDimensions: undefined }]),
      ).toMatch(/image dimensions are required/);
    } finally {
      f.close();
    }
  });

  it("rejects a wrong sourceSha256", () => {
    const f = godotFixture();
    try {
      expect(
        messages(f.root, [{ ...f.record, sourceSha256: "0".repeat(64) }]),
      ).toMatch(/sourceSha256 does not match the first source path/);
      writeFileSync(join(f.root, "assets/source/original.wav"), "replaced");
      expect(messages(f.root, [f.record])).toMatch(
        /sourceSha256 does not match/,
      );
      expect(messages(f.root, [{ ...f.record, sourceSha256: undefined }])).toBe(
        "",
      );
    } finally {
      f.close();
    }
  });

  it("rejects symlinks under godot/art and invalid Godot references", () => {
    const f = godotFixture();
    try {
      mkdirSync(join(f.root, "elsewhere"));
      writeFileSync(join(f.root, "elsewhere/hidden.png"), tinyPng());
      symlinkSync(
        join(f.root, "elsewhere/hidden.png"),
        join(f.root, "godot/art/linked.png"),
      );
      symlinkSync(join(f.root, "elsewhere"), join(f.root, "godot/art/linked"));
      const errors = messages(f.root, [f.record]);
      expect(errors).toContain(
        "godot: symbolic link is not allowed: godot/art/linked.png",
      );
      expect(errors).toContain(
        "godot: symbolic link is not allowed: godot/art/linked",
      );
    } finally {
      f.close();
    }
    const g = godotFixture();
    try {
      expect(messages(g.root, [{ ...g.record, references: "nope" }])).toContain(
        "references must be an array with explicit roles",
      );
      for (const reference of [
        { role: "not-a-role", path: "assets/source/original.wav" },
        { role: "style-reference", path: "../escape.png" },
      ])
        expect(
          messages(g.root, [{ ...g.record, references: [reference] }]),
        ).toContain("invalid reference path or role");
      expect(
        messages(g.root, [
          {
            ...g.record,
            references: [
              { role: "style-reference", path: "assets/source/original.wav" },
            ],
          },
        ]),
      ).toBe("");
    } finally {
      g.close();
    }
  });

  it("rejects Godot runtime paths outside godot/art", () => {
    const f = godotFixture();
    try {
      const outside = join(f.root, "outside.webp");
      writeFileSync(outside, f.webp);
      symlinkSync(outside, join(f.root, "godot/art/escape.webp"));
      for (const runtimePath of [
        "public/assets/mechanical.wav",
        "godot/artx/playfield.webp",
        "godot/art",
        null,
      ]) {
        const errors = messages(f.root, [{ ...f.record, runtimePath }]);
        expect(errors).toContain("runtime path must lie under godot/art/");
        expect(errors).not.toContain("sha256 does not match");
      }
      for (const runtimePath of [
        "godot/art/../playfield.webp",
        "godot/art/escape.webp",
        "godot/art/missing.webp",
        "godot/art/",
      ]) {
        const errors = messages(f.root, [{ ...f.record, runtimePath }]);
        expect(errors).toContain("missing or unsafe runtime path");
        expect(errors).not.toContain("runtime path must lie under");
      }
    } finally {
      f.close();
    }
  });

  it("reports unregistered Godot runtime files in strict mode", () => {
    const f = godotFixture();
    try {
      const manifest = {
        assets: [f.asset],
        godotAssets: [f.record, f.hdrRecord],
      };
      const clean = validateAssets(f.root, manifest);
      expect(clean).toContain(
        "manifest: missing production coverage audio.rolling",
      );
      expect(clean.filter((error) => error.includes("unregistered"))).toEqual(
        [],
      );
      writeFileSync(
        join(f.root, "godot/art/playfield.webp.import"),
        "[remap]\n",
      );
      expect(
        validateAssets(f.root, manifest).filter((error) =>
          error.includes("Godot runtime"),
        ),
      ).toEqual([]);
      mkdirSync(join(f.root, "godot/art/nested"));
      writeFileSync(join(f.root, "godot/art/nested/stray.png"), "stray");
      const errors = validateAssets(f.root, manifest);
      expect(errors).toContain(
        "manifest: unregistered Godot runtime file godot/art/nested/stray.png",
      );
      expect(errors).not.toContain(
        "manifest: unregistered Godot runtime file godot/art/playfield.webp.import",
      );
      expect(validateAssets(f.root, manifest, ["audio."])).toEqual([]);
    } finally {
      f.close();
    }
  });

  it("enforces the record rules shared with release assets", () => {
    const f = godotFixture();
    try {
      const run = (godotAssets: unknown, allowDraft = false) =>
        validateAssets(
          f.root,
          { assets: [f.asset], godotAssets },
          ["audio."],
          allowDraft,
        ).join("\n");
      expect(run("tex.playfield.godot-v1")).toContain(
        "manifest: godotAssets must be an array",
      );
      expect(run([f.record, "text"])).toContain(
        "manifest: Godot asset must be an object",
      );
      expect(run([{ ...f.record, id: "Invalid ID" }])).toMatch(
        /invalid stable id/,
      );
      expect(run([{ ...f.record, id: f.asset.id }])).toMatch(
        /audio\.mechanical\.v1: duplicate id/,
      );
      expect(run([f.record, { ...f.hdrRecord, id: f.record.id }])).toMatch(
        /duplicate id/,
      );
      const alias = {
        ...f.hdrRecord,
        sha256: f.record.sha256,
        actualDimensions: f.record.actualDimensions,
        targetDimensions: f.record.targetDimensions,
      };
      expect(
        run([f.record, { ...alias, runtimePath: f.record.runtimePath }]),
      ).toMatch(/registered more than once/);
      linkSync(
        join(f.root, "godot/art/playfield.webp"),
        join(f.root, "godot/art/copy.webp"),
      );
      expect(
        run([f.record, { ...alias, runtimePath: "godot/art/copy.webp" }]),
      ).toMatch(/registered more than once/);
      const draft = {
        ...f.record,
        status: "draft",
        review: {
          result: "draft",
          reviewer: "work in progress",
          date: "2026-12-09",
        },
      };
      expect(run([draft], true)).toBe("");
      expect(run([draft])).toMatch(/status must be approved for release/);
      expect(run([{ ...f.record, review: draft.review }])).toMatch(
        /review must record an approval/,
      );
      expect(
        run([
          {
            ...f.record,
            review: { ...f.record.review, date: "2026-12-9" },
          },
        ]),
      ).toMatch(/review must record an approval/);
      for (const [patch, message] of [
        [{ kind: "" }, /kind is required/],
        [{ consumer: " " }, /consumer is required/],
        [{ generator: undefined }, /generator is required/],
        [{ creationDate: "2026-12-9" }, /creationDate must be YYYY-MM-DD/],
        [{ rightsNotes: 1 }, /rightsNotes is required/],
        [{ revision: 0 }, /revision must be positive/],
        [{ byteBudget: 1.5 }, /byteBudget must be positive/],
        [{ sourcePaths: [] }, /sourcePaths must identify retained sources/],
        [{ sourcePaths: ["../outside.wav"] }, /missing or unsafe source path/],
        [
          { sourceUrl: "http://polyhaven.com/a/foundry" },
          /sourceUrl must be an https URL/,
        ],
        [
          { sourceUrl: "https://polyhaven.com/a/foundry" },
          /licenseUrl must be an https URL/,
        ],
        [
          {
            sourceUrl: "https://polyhaven.com/a/foundry",
            licenseUrl: "ftp://polyhaven.com/license",
          },
          /licenseUrl must be an https URL/,
        ],
        [
          { generator: "Codex imagegen skill" },
          /image generation requires a retained prompt path/,
        ],
      ] as const)
        expect(run([{ ...f.record, ...patch }])).toMatch(message);
      expect(
        run([
          {
            ...f.record,
            sourceUrl: "https://polyhaven.com/a/foundry",
            licenseUrl: "https://polyhaven.com/license",
          },
        ]),
      ).toBe("");
      expect(
        run([
          {
            ...f.record,
            generator: "Codex imagegen skill",
            promptPath: "assets/source/original.wav",
          },
        ]),
      ).toBe("");
    } finally {
      f.close();
    }
  });

  it("does not silently accept a Godot image it cannot inspect", () => {
    const f = godotFixture();
    try {
      const register = (
        name: string,
        bytes: Buffer,
        actualDimensions = [1672, 941],
      ) => {
        writeFileSync(join(f.root, "godot/art", name), bytes);
        return messages(f.root, [
          {
            ...f.record,
            runtimePath: `godot/art/${name}`,
            sha256: sha256(bytes),
            actualDimensions,
            targetDimensions: actualDimensions,
          },
        ]);
      };
      expect(register("photo.jpg", f.webp)).toMatch(
        /unsupported or invalid image: \.jpg/,
      );
      const damaged = Buffer.from(tinyPng());
      damaged[45] ^= 1;
      expect(register("occlusion.png", damaged, [1, 1])).toMatch(
        /unsupported or invalid image: \.png/,
      );
      for (const kind of ["VP8 ", "VP8L", "VP8X"] as const) {
        for (const mutate of [
          (bytes: Buffer) => bytes.write("RIFX", 0, "latin1"),
          (bytes: Buffer) => bytes.write("VP8Z", 12, "latin1"),
          (bytes: Buffer) => bytes.writeUInt32LE(1 << 20, 16),
        ]) {
          const broken = tinyWebp(1672, 941, kind);
          mutate(broken);
          expect(register("playfield.webp", broken)).toMatch(
            /unsupported or invalid image: \.webp/,
          );
        }
      }
      const noStartCode = tinyWebp(1672, 941, "VP8 ");
      noStartCode[24] = 0;
      const zeroHeight = tinyWebp(1672, 941, "VP8 ");
      zeroHeight.writeUInt16LE(0, 28);
      const noSignature = tinyWebp(1672, 941, "VP8L");
      noSignature[20] = 0x2e;
      for (const broken of [noStartCode, zeroHeight, noSignature])
        expect(register("playfield.webp", broken)).toMatch(
          /unsupported or invalid image: \.webp/,
        );
      const header = (text: string) =>
        register("foundry.hdr", Buffer.from(text, "latin1"), [1024, 512]);
      for (const text of [
        "not an image",
        "#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n-Y 512 +X 1024\n",
        "#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n",
        "#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 512\n",
        "#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 0 +X 1024\n",
        "#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 512 -Y 1024\n",
        "#?RADIANCE\nFORMAT=32-bit_rle_xyze\n\n-Y 512 +X 1024\n",
        "#?JPEG\nFORMAT=32-bit_rle_rgbe\n\n-Y 512 +X 1024\n",
      ])
        expect(header(text)).toMatch(/unsupported or invalid image: \.hdr/);
      expect(
        header(
          "#?RADIANCE\r\nFORMAT=32-bit_rle_rgbe\r\n\r\n+X 1024 -Y 512\r\n",
        ),
      ).toBe("");
      expect(header("#?RGBE\n\n-Y 512 +X 1024\n")).toBe("");
    } finally {
      f.close();
    }
  });
});
