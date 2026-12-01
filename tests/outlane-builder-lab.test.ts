import { beforeAll, expect, it, vi } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { installOutlaneLab } from "../src/physics/outlane-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([1, 2, 3, 4] as const)(
  "rejects another corner before replacing the correct sump wall for corner %s",
  (player) => {
    const game = new GameSimulation();
    try {
      const index = (player - 1) * 5,
        correct = game.sumps.slice(index, index + 5),
        wrong = game.sumps.slice((player % 4) * 5, (player % 4) * 5 + 5),
        count = game.world.colliders.len();
      expect(() => installOutlaneLab(game.world, player, wrong)).toThrow();
      expect(game.world.colliders.len()).toBe(count);
      expect(correct.every((collider) => collider.isValid())).toBe(true);
      const result = installOutlaneLab(game.world, player, correct);
      expect(result.trough).toHaveLength(4);
      expect(result.sumpStrips).toHaveLength(2);
      expect(correct[4].isValid()).toBe(false);
      expect(correct.slice(0, 4).every((collider) => collider.isValid())).toBe(
        true,
      );
      expect(game.world.colliders.len()).toBe(count + 5);
      expect(() => installOutlaneLab(game.world, player, correct)).toThrow();
    } finally {
      game.dispose();
    }
  },
);

it("rejects a foreign world without changing either world", () => {
  const first = new GameSimulation(),
    second = new GameSimulation();
  try {
    const firstCount = first.world.colliders.len(),
      secondCount = second.world.colliders.len();
    expect(() =>
      installOutlaneLab(first.world, 1, second.sumps.slice(0, 5)),
    ).toThrow();
    expect(first.world.colliders.len()).toBe(firstCount);
    expect(second.world.colliders.len()).toBe(secondCount);
  } finally {
    first.dispose();
    second.dispose();
  }
});

it("leaves the original sump intact if candidate construction fails", () => {
  const game = new GameSimulation();
  try {
    const sump = game.sumps.slice(0, 5),
      count = game.world.colliders.len();
    const create = game.world.createCollider.bind(game.world);
    let attempts = 0;
    const failure = vi
      .spyOn(game.world, "createCollider")
      .mockImplementation((...args) => {
        if (++attempts === 2) throw new Error("simulated allocation failure");
        return create(...args);
      });
    expect(() => installOutlaneLab(game.world, 1, sump)).toThrow(
      "simulated allocation failure",
    );
    failure.mockRestore();
    expect(sump.every((collider) => collider.isValid())).toBe(true);
    expect(game.world.colliders.len()).toBe(count);
  } finally {
    game.dispose();
  }
});

it("rejects a rotated sump wall without changing the world", () => {
  const game = new GameSimulation();
  try {
    const sump = game.sumps.slice(0, 5),
      count = game.world.colliders.len();
    sump[4].setRotation({ x: 0, y: 0, z: 0, w: 1 });
    expect(() => installOutlaneLab(game.world, 1, sump)).toThrow(/rotation/);
    expect(sump.every((collider) => collider.isValid())).toBe(true);
    expect(game.world.colliders.len()).toBe(count);
  } finally {
    game.dispose();
  }
});

it.each([1, 2, 3, 4] as const)(
  "constructs the lowered outlane and shared sump at corner %s",
  (player) => {
    const game = new GameSimulation();
    try {
      const sump = game.sumps.slice((player - 1) * 5, player * 5),
        count = game.world.colliders.len();
      const result = installOutlaneLab(game.world, player, sump, {
        lowerAndClip: true,
      });
      expect(result.trough).toHaveLength(10);
      expect(result.sumpBase).toHaveLength(4);
      expect(result.sumpStrips).toHaveLength(2);
      expect(result.trough.every((collider) => collider.isValid())).toBe(true);
      expect(sump.every((collider) => !collider.isValid())).toBe(true);
      expect(game.world.colliders.len()).toBe(count + 11);
    } finally {
      game.dispose();
    }
  },
);

it("rolls back all lowered pieces if their construction fails", () => {
  const game = new GameSimulation();
  try {
    const sump = game.sumps.slice(0, 5),
      count = game.world.colliders.len();
    const create = game.world.createCollider.bind(game.world);
    let attempts = 0;
    const failure = vi
      .spyOn(game.world, "createCollider")
      .mockImplementation((...args) => {
        if (++attempts === 6) throw new Error("simulated allocation failure");
        return create(...args);
      });
    expect(() =>
      installOutlaneLab(game.world, 1, sump, { lowerAndClip: true }),
    ).toThrow("simulated allocation failure");
    failure.mockRestore();
    expect(sump.every((collider) => collider.isValid())).toBe(true);
    expect(game.world.colliders.len()).toBe(count);
  } finally {
    game.dispose();
  }
});
