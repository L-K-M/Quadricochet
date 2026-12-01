import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
import { drainCrossing } from "../src/physics/drains";

beforeAll(async () => {
  await RAPIER.init();
});

it("seals each extreme corner with the same visible and colliding filler", () => {
  const game = new GameSimulation();
  try {
    for (const player of [1, 2, 3, 4] as const) {
      const sx = player === 1 || player === 4 ? -1 : 1;
      const sz = player <= 2 ? -1 : 1;
      const filler = game.cornerFillers[player - 1];
      const contact = filler.collider.contactShape(
        new RAPIER.Ball(0.0135),
        { x: sx * 1.17, y: 0.04, z: sz * 0.645 },
        { x: 0, y: 0, z: 0, w: 1 },
        0,
      );
      expect(contact?.distance).toBeLessThan(0);
      expect(filler.vertices.length).toBeGreaterThanOrEqual(18);
      expect(filler.indices.length).toBeGreaterThanOrEqual(24);
      for (const lane of game.lanes)
        for (const collider of lane.colliders) {
          const hit = filler.collider.contactCollider(collider, 0);
          expect(hit === null || hit.distance >= -0.0001).toBe(true);
        }
      for (const flipper of game.flippers)
        for (const collider of flipper.physics.colliders) {
          const hit = filler.collider.contactCollider(collider, 0);
          expect(hit === null || hit.distance >= -0.0001).toBe(true);
        }
    }
  } finally {
    game.dispose();
  }
});

it.each(
  [0.014, 0.08, 0.25, 0.4].flatMap((height) =>
    [1, 12].map((speed) => [height, speed]),
  ),
)(
  "contains a %s m high, %s m/s approach without blocking normal drains",
  (height, speed) => {
    const game = new GameSimulation();
    try {
      const balls = ([1, 2, 3, 4] as const).map((player) => {
        const frame = cornerFrame(player),
          length = Math.hypot(frame.inward.x, frame.inward.z);
        const nx = frame.inward.x / length,
          nz = frame.inward.z / length;
        const body = spawnSteelBall(
          game.world,
          cornerPoint(frame, 0.14, 0, height),
        ).body;
        body.setLinvel({ x: -nx * speed, y: 0, z: -nz * speed }, true);
        return {
          player,
          frame,
          nx,
          nz,
          body,
          crossed: false,
          minimum: Infinity,
        };
      });
      for (let i = 0; i < 4800; i++) {
        const previous = balls.map(({ body }) => body.translation());
        game.world.step();
        for (let j = 0; j < balls.length; j++) {
          const ball = balls[j],
            p = ball.body.translation();
          ball.crossed ||= drainCrossing(previous[j], p, ball.player) !== null;
          if (p.y > 0)
            ball.minimum = Math.min(
              ball.minimum,
              (p.x - ball.frame.origin.x) * ball.nx +
                (p.z - ball.frame.origin.z) * ball.nz,
            );
        }
      }
      for (const ball of balls) {
        expect(ball.minimum).toBeGreaterThan(-0.058);
        if (speed === 1) {
          expect(ball.crossed).toBe(true);
          expect(ball.body.translation().y).toBeLessThan(-0.04);
          expect(ball.body.translation().y).toBeGreaterThan(-0.2);
          expect(Math.hypot(...Object.values(ball.body.linvel()))).toBeLessThan(
            0.05,
          );
        }
      }
    } finally {
      game.dispose();
    }
  },
);

it.each([-0.2, 0.2])(
  "drains accessible ground releases near the sealed rail joint at offset %s",
  (side) => {
    const game = new GameSimulation();
    try {
      const balls = ([1, 2, 3, 4] as const).map((player) => {
        const frame = cornerFrame(player),
          start = cornerPoint(frame, 0.06, side);
        start.y = crownHeight(start.x, start.z) + 0.014;
        return { player, ...spawnSteelBall(game.world, start), crossed: false };
      });
      for (let i = 0; i < 9600; i++) {
        const previous = balls.map(({ body }) => body.translation());
        game.world.step();
        for (let j = 0; j < balls.length; j++)
          balls[j].crossed ||=
            drainCrossing(
              previous[j],
              balls[j].body.translation(),
              balls[j].player,
            ) !== null;
      }
      for (const ball of balls) {
        expect(ball.crossed).toBe(true);
        expect(ball.body.translation().y).toBeLessThan(-0.04);
        expect(ball.body.translation().y).toBeGreaterThan(-0.2);
      }
    } finally {
      game.dispose();
    }
  },
);

it.each([
  [0.2, 6, -20],
  [0.2, 6, 20],
  [0.38, 2, -40],
  [0.38, 2, 40],
])(
  "keeps oblique airborne approaches out of sealed corners (height %s, speed %s, angle %s)",
  (height, speed, angle) => {
    const game = new GameSimulation();
    try {
      const balls = ([1, 2, 3, 4] as const).map((player) => {
        const frame = cornerFrame(player),
          p = cornerPoint(frame, 0.25, 0, height),
          radians = (angle * Math.PI) / 180;
        const body = spawnSteelBall(game.world, p).body;
        body.setLinvel(
          {
            x:
              speed *
              (-frame.inward.x * Math.cos(radians) +
                frame.right.x * Math.sin(radians)),
            y:
              speed *
              (-frame.inward.y * Math.cos(radians) +
                frame.right.y * Math.sin(radians)),
            z:
              speed *
              (-frame.inward.z * Math.cos(radians) +
                frame.right.z * Math.sin(radians)),
          },
          true,
        );
        return { frame, body };
      });
      for (let i = 0; i < 4800; i++) game.world.step();
      for (const { frame, body } of balls) {
        const p = body.translation(),
          v = body.linvel(),
          dx = p.x - frame.origin.x,
          dz = p.z - frame.origin.z;
        const det =
          frame.inward.x * frame.right.z - frame.inward.z * frame.right.x;
        const u = (dx * frame.right.z - dz * frame.right.x) / det,
          s = (frame.inward.x * dz - frame.inward.z * dx) / det;
        const trapped =
          p.y > -0.04 &&
          u < -0.065 + 0.4 * Math.abs(s) - 0.012 &&
          Math.hypot(v.x, v.y, v.z) < 0.05;
        expect(trapped).toBe(false);
      }
    } finally {
      game.dispose();
    }
  },
);

it("keeps the raised guides clear of sampled plunger, flap and flipper strokes", () => {
  const game = new GameSimulation();
  try {
    for (const flipper of game.flippers) flipper.physics.setPressed(true);
    for (const lane of game.lanes) lane.flap.requestOpen(true);
    for (let i = 0; i < 240; i++) {
      if (i < 100) for (const lane of game.lanes) lane.plunger.charge(i / 99);
      if (i === 100) for (const lane of game.lanes) lane.plunger.release();
      for (const flipper of game.flippers) flipper.physics.advance();
      for (const lane of game.lanes) {
        lane.plunger.step();
        lane.flap.step(game.world.timestep, []);
      }
      game.world.step();
      for (const guide of game.barriers) {
        const moving = [
          ...game.lanes.flatMap((lane) => [
            lane.plunger.body.collider(0),
            lane.flap.collider,
          ]),
          ...game.flippers.flatMap((f) => f.physics.colliders),
        ];
        for (const collider of moving) {
          const contact = guide.contactCollider(collider, 0);
          expect(contact === null || contact.distance >= -0.0001).toBe(true);
        }
      }
    }
  } finally {
    game.dispose();
  }
});
