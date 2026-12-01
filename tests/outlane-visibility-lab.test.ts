import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { bakeDrainMesh } from "../src/table/drain-mesh";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
import { installOutlaneLab } from "../src/physics/outlane-lab";
import {
  createReturnVisibility,
  hiddenBelowPlayfield,
} from "../src/physics/return-visibility";
import { outlaneWitness } from "./helpers/outlane-witness-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it("rejects malformed visibility geometry before classifying a ball", () => {
  expect(() =>
    createReturnVisibility({
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]),
      indices: new Uint32Array([0, 1, 9]),
    }),
  ).toThrow();
});

it("uses the actual outlane opening instead of the frozen solid surface for visibility", () => {
  const hidden = createReturnVisibility(
    bakeDrainMesh({ experimentalOutlane: true }),
  );
  for (const player of [1, 2, 3, 4] as const) {
    const side = player === 1 || player === 3 ? 1 : -1;
    const point = cornerPoint(cornerFrame(player), 0.12, side * 0.32);
    point.y = -0.15;
    const ball = { translation: () => point };
    expect(hiddenBelowPlayfield(ball)).toBe(true);
    expect(hidden(ball)).toBe(false);
  }
});

it.each([2, 4])(
  "paired outlane balls reach opaque cover after one witness at %s microsteps",
  (microsteps) => {
    const game = new GameSimulation(null, 4, 144, 0, microsteps);
    try {
      const mesh = bakeDrainMesh({ experimentalOutlane: true });
      const hidden = createReturnVisibility(mesh);
      game.world.removeCollider(game.crownCollider, true);
      game.world.createCollider(
        RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices)
          .setFriction(PLAYFIELD_FRICTION)
          .setRestitution(PLAYFIELD_RESTITUTION)
          .setCollisionGroups(0x00040001),
      );
      const players = [1, 2, 3, 4] as const;
      for (const player of players)
        installOutlaneLab(
          game.world,
          player,
          game.sumps.slice((player - 1) * 5, player * 5),
        );
      const balls = players.flatMap((player) =>
        [0.08, 0.15].map((u) => {
          const side = player === 1 || player === 3 ? 1 : -1;
          const point = cornerPoint(cornerFrame(player), u, side * 0.325);
          point.y = crownHeight(point.x, point.z) + 0.014;
          return {
            player,
            crossings: 0,
            hiddenAfterCrossing: false,
            ...spawnSteelBall(game.world, point),
          };
        }),
      );
      for (let step = 0; step < 240 * microsteps * 12; step++) {
        const previous = balls.map((ball) => ball.body.translation());
        game.world.step();
        for (const [i, ball] of balls.entries()) {
          if (
            outlaneWitness(
              previous[i],
              ball.body.translation(),
              ball.player,
            ) !== null
          )
            ball.crossings++;
          if (ball.crossings === 1 && hidden(ball.body))
            ball.hiddenAfterCrossing = true;
        }
      }
      for (const ball of balls) {
        expect(ball.crossings).toBe(1);
        expect(ball.hiddenAfterCrossing).toBe(true);
        expect(hidden(ball.body)).toBe(true);
      }
    } finally {
      game.dispose();
    }
  },
  60000,
);
