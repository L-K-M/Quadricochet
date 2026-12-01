import { expect, it } from "vitest";
import { CrossfireMouthWitness } from "./crossfire-mouth";
import {
  CENTERED_OUTLET,
  centeredOutletZ,
} from "../src/physics/crossfire-centered-layout";

it.each([
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const)(
  "only counts a struck ball that crosses and clears the mouth (%s, %s)",
  (rx, rz) => {
    const length = Math.hypot(0.094, 0.068),
      fx = 0.094 / length,
      fz = 0.068 / length;
    const position = (along: number, lateral = 0, y = 0.155) => ({
      x: rx * (0.524 + along * fx - lateral * fz),
      y,
      z: rz * (0.178 + along * fz + lateral * fx),
    });
    const run = (path: number[], lateral = 0, y = 0.155, struck = true) => {
      const witness = new CrossfireMouthWitness(rx, rz);
      return path
        .slice(1)
        .map((v, i) =>
          witness.observe(
            position(path[i], lateral, y),
            position(v, lateral, y),
            struck,
          ),
        );
    };
    expect(run([-0.02, -0.01, 0.001, 0.016])).toEqual([false, false, true]);
    expect(run([-0.02, 0.001, 0.0145])).toEqual([false, false]);
    expect(run([-0.02, 0.001, 0.016], 0.1)).toEqual([false, false]);
    expect(run([-0.02, 0.001, 0.016], 0, 0.12)).toEqual([false, false]);
    expect(run([-0.02, 0.001, 0.016], 0, 0.19)).toEqual([false, false]);
    expect(run([-0.02, 0.001, 0.016], 0.0125, 0.182)).toEqual([false, true]);
    expect(run([-0.02, 0.001, 0.016], 0, 0.155, false)).toEqual([false, false]);
    const reversed = new CrossfireMouthWitness(rx, rz);
    expect(reversed.observe(position(-0.01), position(0.005), true)).toBe(
      false,
    );
    expect(reversed.observe(position(0.005), position(-0.01), true)).toBe(
      false,
    );
    expect(
      reversed.observe(position(-0.01, 0.1), position(0.02, 0.1), true),
    ).toBe(false);
  },
);

it.each([
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
] as const)("requires full centered-outlet clearance (%s, %s)", (rx, rz) => {
  const length = Math.hypot(1, CENTERED_OUTLET.slope);
  const fx = 1 / length,
    fz = CENTERED_OUTLET.slope / length;
  const position = (along: number, lateral = 0) => ({
    x: rx * (CENTERED_OUTLET.mouthX + along * fx - lateral * fz),
    y: 0.155,
    z:
      rz *
      (centeredOutletZ(CENTERED_OUTLET.mouthX) + along * fz + lateral * fx),
  });
  const witness = new CrossfireMouthWitness(rx, rz, true);
  expect(witness.observe(position(-0.01), position(0.001), true)).toBe(false);
  expect(witness.observe(position(0.001), position(0.014), true)).toBe(false);
  expect(witness.observe(position(0.014), position(0.015), true)).toBe(true);
  const missed = new CrossfireMouthWitness(rx, rz, true);
  expect(
    missed.observe(position(-0.01, 0.02), position(0.02, 0.02), true),
  ).toBe(false);
  const unstruck = new CrossfireMouthWitness(rx, rz, true);
  expect(unstruck.observe(position(-0.01), position(0.02), false)).toBe(false);
});
