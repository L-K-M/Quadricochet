import { execFileSync } from "node:child_process";
import { expect, it } from "vitest";

type Vector = { x: number; y: number; z: number };
type Shot = {
  seat: number;
  microsteps: number;
  offset: number;
  gateCleared: boolean;
  shieldCleared: boolean;
  overflowImpulse: number;
  localEnd: { u: number; s: number; h: number };
  stageSpeed: Vector;
  service: {
    phase?: string;
    fault?: string | null;
    bodyValid?: boolean;
    evidence?: { impulse: number; crossings: object[] };
    error?: string;
  } | null;
};

// These fixtures do not establish complete airborne isolation, multi-ball
// contention, or game integration, even with the candidate enclosure.
it.each([false, true])(
  "carries the same body through the chute with enclosure=%s",
  (enclosure) => {
    const output = execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/service-uncovered-drop-scout.ts",
        "--serve",
        ...(enclosure ? ["--enclosure"] : []),
      ],
      {
        encoding: "utf8",
        timeout: 60000,
        maxBuffer: 8 * 1024 * 1024,
      },
    );
    const shots = JSON.parse(output) as Shot[];
    expect(shots).toHaveLength(24);
    for (const shot of shots) {
      const label = `seat ${shot.seat}, microsteps ${shot.microsteps}, offset ${shot.offset}`;
      expect(shot.gateCleared, label).toBe(true);
      expect(shot.shieldCleared, label).toBe(true);
      expect(shot.overflowImpulse, label).toBeGreaterThan(0);
      expect(
        Math.hypot(
          shot.localEnd.u - 0.285,
          shot.localEnd.s - 0.35,
          shot.localEnd.h - 0.0235,
        ),
        label,
      ).toBeLessThan(0.006);
      expect(
        Math.hypot(shot.stageSpeed.x, shot.stageSpeed.y, shot.stageSpeed.z),
        label,
      ).toBeLessThan(0.05);
      expect(shot.service?.error, label).toBeUndefined();
      expect(shot.service?.fault, label).toBeNull();
      expect(shot.service?.phase, label).toBe("done");
      expect(shot.service?.bodyValid, label).toBe(true);
      expect(shot.service?.evidence?.impulse, label).toBeGreaterThan(0);
      expect(shot.service?.evidence?.crossings.length, label).toBeGreaterThan(
        0,
      );
    }
  },
  90000,
);

it.each([false, true])(
  "samples chute openings and empty actuator strokes with enclosure=%s",
  (enclosure) => {
    const output = execFileSync(
      process.execPath,
      [
        "--import",
        "tsx",
        "scripts/service-chute-clearance-scout.ts",
        ...(enclosure ? ["--enclosure"] : []),
      ],
      {
        encoding: "utf8",
        timeout: 60000,
        maxBuffer: 4 * 1024 * 1024,
      },
    );
    const result = JSON.parse(output) as {
      staticHits: unknown[];
      openingHits: unknown[];
      movingHits: unknown[];
      wallOpenness: number[][];
      actuatorPhases: { service: string; feed: string; gates: number[] }[];
    };
    expect(result.staticHits).toEqual([]);
    expect(result.openingHits).toEqual([]);
    expect(result.movingHits).toEqual([]);
    expect(result.wallOpenness).toHaveLength(4);
    for (const walls of result.wallOpenness)
      for (const openness of walls) expect(openness).toBeGreaterThan(0.999);
    for (const actuator of result.actuatorPhases) {
      expect(actuator.service).toBe("parked");
      expect(actuator.feed).toBe("parked");
      for (const openness of actuator.gates)
        expect(openness).toBeGreaterThan(0.999);
    }
  },
  90000,
);
