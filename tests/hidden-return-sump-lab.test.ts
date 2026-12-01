import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  createCrownWorld,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { buildHiddenReturnSump } from "../src/physics/hidden-return-sump";
import { drainCrossing } from "../src/physics/drains";
import { GameSimulation } from "../src/simulation/game";
import { hiddenBelowPlayfield } from "../src/physics/return-visibility";

beforeAll(async () => {
  await RAPIER.init();
});

it("distinguishes a shared mesh edge from an open drain or an off-table ball", () => {
  const fixture = createCrownWorld(true),
    world = fixture.world;
  try {
    const ball = spawnSteelBall(world, {
      x: 1.1623733,
      y: -0.1120635,
      z: -0.40675,
    });
    expect(hiddenBelowPlayfield(ball.body)).toBe(true);
    ball.body.setTranslation({ x: -1.0692934, y: -0.08, z: -0.5659735 }, true);
    // The review's ray miss lies exactly on a welded mesh row. The boundary
    // calculation treats that shared interior edge as covered.
    expect(hiddenBelowPlayfield(ball.body)).toBe(true);
    ball.body.setTranslation(
      cornerPoint(cornerFrame(2), -0.0175, 0, -0.1),
      true,
    );
    expect(hiddenBelowPlayfield(ball.body)).toBe(false);
    ball.body.setTranslation(
      cornerPoint(cornerFrame(2), -0.0175, 0.04, -0.1),
      true,
    );
    expect(hiddenBelowPlayfield(ball.body)).toBe(false);
    ball.body.setTranslation({ x: 1.3, y: -0.1, z: 0 }, true);
    expect(hiddenBelowPlayfield(ball.body)).toBe(false);
  } finally {
    fixture.dispose();
  }
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [-0.035, -0.0175, 0].flatMap((u) =>
      [-0.015, 0, 0.015].flatMap((offset) =>
        [-1, 0, 1].flatMap((speed) =>
          [2, 6, 12].map((down) => [player, u, offset, speed, down] as const),
        ),
      ),
    ),
  ),
)(
  "rolls a drained ball under opaque playfield at corner %s u %s offset %s lateral %s downward %s",
  (player, u, offset, speed, down) => {
    const fixture = createCrownWorld(true),
      world = fixture.world;
    world.timestep = 1 / 960;
    try {
      let crown: RAPIER.Collider | undefined;
      world.forEachCollider((collider) => {
        crown ??= collider;
      });
      buildHiddenReturnSump(world, player);
      const frame = cornerFrame(player),
        ball = spawnSteelBall(world, cornerPoint(frame, u, offset, 0.002));
      ball.body.setLinvel(
        {
          x: speed * frame.right.x - down * frame.normal.x,
          y: speed * frame.right.y - down * frame.normal.y,
          z: speed * frame.right.z - down * frame.normal.z,
        },
        true,
      );
      let crossed = false,
        hidden = false,
        hiddenAtTwo = false;
      for (let i = 0; i < 960 * 3; i++) {
        const previous = ball.body.translation();
        world.step();
        const p = ball.body.translation();
        if (process.env.SUMP_TRACE_STEPS && i < 160 && i % 8 === 0) {
          const d = {
            x: p.x - frame.origin.x,
            y: p.y - frame.origin.y,
            z: p.z - frame.origin.z,
          };
          process.stderr.write(
            JSON.stringify({
              i,
              u:
                d.x * frame.inward.x +
                d.y * frame.inward.y +
                d.z * frame.inward.z,
              s:
                d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z,
              h:
                d.x * frame.normal.x +
                d.y * frame.normal.y +
                d.z * frame.normal.z,
              v: ball.body.linvel(),
            }) + "\n",
          );
        }
        crossed ||= drainCrossing(previous, p, player) !== null;
        if (
          (i === 960 * 2 - 1 || i === 960 * 3 - 1) &&
          crossed &&
          p.y < -0.02
        ) {
          hidden = true;
          for (let ring = 0; ring <= 4; ring++)
            for (let sample = 0; sample < 16; sample++) {
              const a = ((sample + 0.123) * Math.PI) / 8,
                r = (0.0135 * ring) / 4;
              const ray = new RAPIER.Ray(
                { x: p.x + Math.cos(a) * r, y: 1, z: p.z + Math.sin(a) * r },
                { x: 0, y: -1, z: 0 },
              );
              const hit = crown!.castRay(ray, 2, true);
              if (hit < 0 || hit >= 1 - p.y - 0.0135) {
                hidden = false;
                if (process.env.SUMP_TRACE_STEPS)
                  process.stderr.write(
                    JSON.stringify({ missAt: i, ring, sample, hit, p }) + "\n",
                  );
              }
            }
          if (i === 960 * 2 - 1) hiddenAtTwo = hidden;
          expect(hiddenBelowPlayfield(ball.body)).toBe(true);
        }
      }
      if (process.env.SUMP_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            offset,
            speed,
            down,
            crossed,
            hidden,
            position: ball.body.translation(),
            velocity: ball.body.linvel(),
          }) + "\n",
        );
      expect(crossed).toBe(true);
      expect(hiddenAtTwo).toBe(true);
      expect(hidden).toBe(true);
      expect(ball.body.translation().y).toBeGreaterThan(-0.25);
      const v = ball.body.linvel();
      expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(0.01);
    } finally {
      fixture.dispose();
    }
  },
  30000,
);

it("contains four fast drain crossings beside the current machine hardware", () => {
  const game = new GameSimulation(null, 4, 144),
    world = game.world;
  try {
    let crown: RAPIER.Collider | undefined;
    world.forEachCollider((collider) => {
      crown ??= collider;
    });
    for (const sump of game.sumps) world.removeCollider(sump, true);
    const balls = ([1, 2, 3, 4] as const).map((player) => {
      buildHiddenReturnSump(world, player);
      const f = cornerFrame(player),
        side = player === 1 || player === 3 ? 1 : -1;
      const ball = spawnSteelBall(
        world,
        cornerPoint(f, -0.0175, side * 0.015, 0.002),
      );
      ball.body.setLinvel(
        { x: -12 * f.normal.x, y: -12 * f.normal.y, z: -12 * f.normal.z },
        true,
      );
      return { player, ...ball, crossed: false };
    });
    for (let i = 0; i < 960 * 2; i++) {
      const previous = balls.map((ball) => ball.body.translation());
      world.step();
      balls.forEach((ball, index) => {
        ball.crossed ||=
          drainCrossing(
            previous[index],
            ball.body.translation(),
            ball.player,
          ) !== null;
      });
    }
    for (const ball of balls) {
      expect(ball.crossed).toBe(true);
      const p = ball.body.translation();
      for (let ring = 0; ring <= 4; ring++)
        for (let i = 0; i < 16; i++) {
          const angle = ((i + 0.123) * Math.PI) / 8;
          const radius = (0.0135 * ring) / 4;
          const ray = new RAPIER.Ray(
            {
              x: p.x + radius * Math.cos(angle),
              y: 1,
              z: p.z + radius * Math.sin(angle),
            },
            { x: 0, y: -1, z: 0 },
          );
          const hit = crown!.castRay(ray, 2, true);
          expect(hit).toBeGreaterThanOrEqual(0);
          expect(hit).toBeLessThan(1 - p.y - 0.0135);
        }
      expect(p.y).toBeGreaterThan(-0.25);
    }
  } finally {
    game.dispose();
  }
}, 30000);

it("keeps sump walls below the observed undrained shooter-side resting positions", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const sphere = new RAPIER.Ball(0.0135),
      rotation = { x: 0, y: 0, z: 0, w: 1 };
    for (const player of [1, 2, 3, 4] as const) {
      const side = player === 1 || player === 3 ? 1 : -1;
      const position = cornerPoint(
        cornerFrame(player),
        0.0365,
        side * 0.2041,
        0.01,
      );
      for (const collider of game.sumps) {
        const contact = collider.contactShape(sphere, position, rotation, 0);
        expect(contact === null || contact.distance >= 0).toBe(true);
      }
    }
  } finally {
    game.dispose();
  }
});

it("keeps the integrated sumps clear of the cabinet and corner fillers", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const cabinet: RAPIER.Collider[] = [];
    game.world.forEachCollider((collider) => {
      const p = collider.translation();
      if (
        Math.abs(Math.abs(p.x) - 1.21) < 0.001 ||
        Math.abs(Math.abs(p.z) - 0.685) < 0.001
      )
        cabinet.push(collider);
    });
    expect(cabinet).toHaveLength(4);
    for (const sump of game.sumps)
      for (const other of [
        ...cabinet,
        ...game.cornerFillers.map((filler) => filler.collider),
      ]) {
        const contact = sump.contactCollider(other, 0);
        expect(contact === null || contact.distance >= -0.0001).toBe(true);
      }
  } finally {
    game.dispose();
  }
});
