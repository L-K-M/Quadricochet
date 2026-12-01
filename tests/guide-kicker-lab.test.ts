import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { GuideKickerLab } from "../src/physics/guide-kicker-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
import { drainCrossing } from "../src/physics/drains";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  [2, 4].flatMap((microsteps) =>
    [
      [0, 0],
      [-0.01, 0.005],
      [0.01, -0.005],
    ].map(([du, ds]) => [microsteps, du, ds] as const),
  ),
)(
  "physically releases four sampled guide pockets at %s microsteps, offset %s/%s",
  (microsteps, du, ds) => {
    // The normal table now clears this pocket with its own sensed pad; disable
    // that pad so this laboratory exercises the guide actuator in isolation.
    const game = new GameSimulation(
      null,
      4,
      144,
      0,
      microsteps,
      false,
      false,
      false,
      false,
      false,
    );
    try {
      // Experimental wall end: reserve a 30 mm shorter version for this test.
      for (const player of [1, 2, 3, 4] as const) {
        const feed = game.feeds[player - 1],
          old = feed.fixed[0],
          rotation = old.rotation();
        const frame = cornerFrame(player),
          side = player === 1 || player === 3 ? 1 : -1;
        game.world.removeCollider(old, true);
        const p = cornerPoint(frame, 0.175, side * 0.3435, 0.025);
        feed.fixed[0] = game.world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.005, 0.025, 0.0515)
            .setTranslation(p.x, p.y, p.z)
            .setRotation(rotation)
            .setFriction(0.1),
        );
      }
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const guides = ([1, 2, 3, 4] as const).map(
        (player, index) =>
          new GuideKickerLab(
            game.world,
            player,
            game.barriers[[1, 2, 5, 6][index]],
            {
              impulse: Number(process.env.GUIDE_IMPULSE ?? 0.41),
              normalWeight: Number(process.env.GUIDE_NORMAL_WEIGHT ?? 0.69),
            },
          ),
      );
      const balls = ([1, 2, 3, 4] as const).map((player) => {
        const frame = cornerFrame(player),
          p = cornerPoint(
            frame,
            0.12 + du,
            game.lanes[player - 1].side * (0.32 + ds),
          );
        p.y = crownHeight(p.x, p.z) + 0.014;
        return {
          id: `fixture-${player}`,
          player,
          ...spawnSteelBall(game.world, p),
          escaped: false,
          clearSteps: 0,
          sustainedClear: false,
          drained: false,
          maxY: -Infinity,
        };
      });
      game.world.propagateModifiedBodyPositionsToColliders();
      for (const ball of balls) {
        const overlaps: number[] = [];
        game.world.forEachCollider((other) => {
          if (other.handle === ball.collider.handle) return;
          const a = other.contactCollider(ball.collider, 0),
            b = ball.collider.contactCollider(other, 0);
          if (a && b && a.distance < -0.0005 && b.distance < -0.0005)
            overlaps.push(other.handle);
        });
        expect(overlaps).toEqual([]);
      }
      const fired = new Map<string, number>();
      for (let step = 0; step < 7200 * microsteps; step++) {
        const previous = balls.map((b) => b.body.translation());
        game.world.step();
        for (const kicker of game.kickers)
          kicker.step(game.world, Math.floor(step / microsteps), balls);
        for (const guide of guides) {
          const event = guide.step(Math.floor(step / microsteps), balls);
          if (event)
            fired.set(event.ballId, (fired.get(event.ballId) ?? 0) + 1);
        }
        for (let i = 0; i < balls.length; i++) {
          const b = balls[i],
            p = b.body.translation(),
            frame = cornerFrame(b.player),
            d = {
              x: p.x - frame.origin.x,
              y: p.y - frame.origin.y,
              z: p.z - frame.origin.z,
            };
          const u =
              d.x * frame.inward.x +
              d.y * frame.inward.y +
              d.z * frame.inward.z,
            s =
              game.lanes[b.player - 1].side *
              (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z);
          // The shield ends at u=.265 and the angled guide reaches s=.501857.
          // A full sphere can exit beyond either end, with 1.5 mm margin.
          b.escaped ||= u > 0.3 || s > 0.516858;
          b.clearSteps =
            b.escaped && (u > 0.28 || s > 0.516858) ? b.clearSteps + 1 : 0;
          b.sustainedClear ||= b.clearSteps >= 240 * microsteps;
          b.drained ||= ([1, 2, 3, 4] as const).some(
            (seat) => drainCrossing(previous[i], p, seat) !== null,
          );
          b.maxY = Math.max(b.maxY, p.y);
          expect(Math.abs(p.x)).toBeLessThan(1.3);
          expect(Math.abs(p.z)).toBeLessThan(0.75);
          expect(p.y).toBeGreaterThan(-0.3);
          expect(p.y).toBeLessThan(0.45);
        }
      }
      for (const b of balls) {
        if (process.env.GUIDE_TRACE)
          process.stderr.write(
            JSON.stringify({
              microsteps,
              du,
              ds,
              player: b.player,
              escaped: b.escaped,
              sustainedClear: b.sustainedClear,
              drained: b.drained,
              pulses: fired.get(b.id) ?? 0,
              position: b.body.translation(),
            }) + "\n",
          );
        expect(fired.get(b.id)).toBeGreaterThan(0);
        expect((b.escaped && b.sustainedClear) || b.drained).toBe(true);
      }
    } finally {
      game.dispose();
    }
  },
  90000,
);

it("rejects an unrelated guide mount and duplicate physical ball identities", () => {
  const game = new GameSimulation();
  try {
    expect(() => new GuideKickerLab(game.world, 1, game.barriers[0])).toThrow(
      /mounting/,
    );
    for (const normalWeight of [0, 1, Number.NaN])
      expect(
        () =>
          new GuideKickerLab(game.world, 1, game.barriers[1], { normalWeight }),
      ).toThrow(/direction/);
    const guide = new GuideKickerLab(game.world, 1, game.barriers[1]);
    const ball = {
      id: "a",
      ...spawnSteelBall(game.world, { x: -1.1676, y: 0.054815, z: -0.2262 }),
    };
    const before = guide.replayState();
    expect(() => guide.step(0, [ball, { ...ball, id: "b" }])).toThrow(
      /ball set/,
    );
    expect(guide.replayState()).toEqual(before);
  } finally {
    game.dispose();
  }
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [
      [0.35, 0.6],
      [0.4, 0.7],
    ].map(
      ([impulse, normalWeight]) => [player, impulse, normalWeight] as const,
    ),
  ),
)(
  "applies the reported outward impulse at a real guide contact for player %s, impulse %s, normal weight %s",
  (player, impulse, normalWeight) => {
    const game = new GameSimulation();
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1;
      const ball = {
        id: "ball",
        ...spawnSteelBall(game.world, {
          x: sx * 1.1676,
          y: 0.054815,
          z: sz * 0.2262,
        }),
      };
      const guide = new GuideKickerLab(
        game.world,
        player,
        game.barriers[[1, 2, 5, 6][player - 1]],
        { impulse, normalWeight },
      );
      let fired = false;
      for (let step = 0; step < 240 && !fired; step++) {
        game.world.step();
        const witness = guide.collider.contactCollider(ball.collider, 0);
        const before = ball.body.linvel();
        const event = guide.step(Math.floor(step / game.microsteps), [ball]);
        if (!event) continue;
        expect(event.impulse).toBe(impulse);
        expect(witness).not.toBeNull();
        expect(witness!.distance).toBeLessThanOrEqual(0);
        const after = ball.body.linvel();
        expect(
          Math.hypot(event.direction.x, event.direction.y, event.direction.z),
        ).toBeCloseTo(1, 6);
        expect(
          event.direction.x * witness!.normal1.x +
            event.direction.y * witness!.normal1.y +
            event.direction.z * witness!.normal1.z,
        ).toBeGreaterThan(0.5);
        expect(event.direction.z * -sz).toBeGreaterThan(0);
        expect((after.x - before.x) * 0.08).toBeCloseTo(
          event.impulse * event.direction.x,
          5,
        );
        expect((after.z - before.z) * 0.08).toBeCloseTo(
          event.impulse * event.direction.z,
          5,
        );
        fired = true;
      }
      expect(fired).toBe(true);
    } finally {
      game.dispose();
    }
  },
);

it("rejects mount pose or shape changes before processing any ball", () => {
  const game = new GameSimulation();
  try {
    const collider = game.barriers[1],
      guide = new GuideKickerLab(game.world, 1, collider),
      position = collider.translation(),
      rotation = collider.rotation(),
      half = collider.halfExtents()!;
    const before = guide.replayState();
    collider.setTranslation({
      x: position.x + 0.1,
      y: position.y,
      z: position.z,
    });
    expect(() => guide.step(0, [])).toThrow(/mounting/);
    collider.setTranslation(position);
    collider.setRotation({ x: 0, y: 0, z: 0, w: 1 });
    expect(() => guide.step(0, [])).toThrow(/mounting/);
    collider.setRotation(rotation);
    collider.setHalfExtents({ x: half.x, y: half.y, z: half.z + 0.01 });
    expect(() => guide.step(0, [])).toThrow(/mounting/);
    expect(guide.replayState()).toEqual(before);
  } finally {
    game.dispose();
  }
});
