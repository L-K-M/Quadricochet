import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  [
    { u: 0.24, s: 0.43, h: 0.0735 },
    { u: 0.23, s: 0.42, h: 0.2235 },
  ].flatMap((layout) =>
    ([1, 2, 3, 4] as const).flatMap((seat) =>
      [2, 4].flatMap((microsteps) =>
        [-0.005, 0, 0.005].map(
          (offset) => [layout, seat, microsteps, offset] as const,
        ),
      ),
    ),
  ),
)(
  "pushes a real held ball in %j through gate %s at %s microsteps with %s m offset",
  (layout, seat, microsteps, offset) => {
    const game = new GameSimulation(null, 4, 144, 0, microsteps, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const existing: RAPIER.Collider[] = [];
      game.world.forEachCollider((collider) => existing.push(collider));
      const pocket = new ServiceOverflowLab(
        game.serviceTrays[seat - 1],
        layout,
      );
      const frame = cornerFrame(seat),
        side = seat === 1 || seat === 3 ? 1 : -1;
      const ball = {
        id: "target",
        ...spawnSteelBall(
          game.world,
          cornerPoint(frame, layout.u, side * (layout.s + offset), layout.h),
        ),
      };
      const sweep = () => {
        const from = ball.body.translation(),
          v = ball.body.linvel(),
          dt = game.world.timestep;
        return {
          from,
          to: {
            x: from.x + v.x * dt,
            y: from.y + v.y * dt,
            z: from.z + v.z * dt,
          },
          radius: 0.0135,
        };
      };
      for (let step = 0; step < 200; step++) game.world.step();
      expect(() => pocket.pusher.begin(ball)).toThrow("gate must be open");
      pocket.gate.requestOpen(true);
      for (let step = 0; step < 30 * microsteps; step++) {
        pocket.gate.step(game.world.timestep, [sweep()]);
        game.world.step();
      }
      expect(pocket.gate.openness).toBeGreaterThan(0.999);
      pocket.pusher.begin(ball);
      let crossed = false,
        contact = false;
      for (
        let step = 0;
        step < 360 * microsteps && pocket.pusher.position < 0.0549;
        step++
      ) {
        pocket.pusher.step(game.world.timestep, [ball]);
        game.world.step();
        game.world.contactPair(
          pocket.pusher.collider,
          ball.collider,
          (manifold) => {
            for (let i = 0; i < manifold.numContacts(); i++)
              if (manifold.contactImpulse(i) > 0) contact = true;
          },
        );
        const p = ball.body.translation();
        const u =
          (p.x - frame.origin.x) * frame.inward.x +
          (p.y - frame.origin.y) * frame.inward.y +
          (p.z - frame.origin.z) * frame.inward.z;
        const h =
          (p.x - frame.origin.x) * frame.normal.x +
          (p.y - frame.origin.y) * frame.normal.y +
          (p.z - frame.origin.z) * frame.normal.z;
        const s =
          side *
          ((p.x - frame.origin.x) * frame.right.x +
            (p.y - frame.origin.y) * frame.right.y +
            (p.z - frame.origin.z) * frame.right.z);
        const v = ball.body.linvel();
        if (process.env.OVERFLOW_TRACE && u > layout.u + 0.0415 && !crossed)
          process.stderr.write(
            JSON.stringify({ seat, microsteps, step, u, s, h, v }) + "\n",
          );
        crossed ||=
          u > layout.u + 0.0415 &&
          Math.abs(s - layout.s) < 0.012 &&
          h > layout.h - 0.0135 &&
          h < layout.h + 0.0365 &&
          v.x * frame.inward.x + v.y * frame.inward.y + v.z * frame.inward.z >
            0;
        if (step % 4 === 0)
          for (const other of [
            ...existing,
            ...pocket.fixed,
            pocket.gate.collider,
          ]) {
            if (
              other.isSensor() ||
              !pocket.pusher.collider.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              continue;
            expect(
              pocket.pusher.collider.contactCollider(other, 0.001)?.distance ??
                -Infinity,
            ).toBeGreaterThanOrEqual(-0.00001);
          }
      }
      expect(contact).toBe(true);
      expect(crossed).toBe(true);
      expect(pocket.pusher.position).toBeGreaterThan(0.0549);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("holds the full striker stroke for an unrelated ball and resumes when it clears", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const pocket = new ServiceOverflowLab(game.serviceTrays[0]);
    const targetBall = {
      id: "target",
      ...spawnSteelBall(game.world, pocket.ballStart),
    };
    const frame = cornerFrame(1);
    const sweep = (body: RAPIER.RigidBody) => {
      const from = body.translation(),
        v = body.linvel(),
        dt = game.world.timestep;
      return {
        from,
        to: {
          x: from.x + v.x * dt,
          y: from.y + v.y * dt,
          z: from.z + v.z * dt,
        },
        radius: 0.0135,
      };
    };
    for (let step = 0; step < 200; step++) game.world.step();
    pocket.gate.requestOpen(true);
    for (let step = 0; step < 30 * game.microsteps; step++) {
      pocket.gate.step(game.world.timestep, [sweep(targetBall.body)]);
      game.world.step();
    }
    expect(pocket.gate.openness).toBeGreaterThan(0.999);
    const blocker = {
      id: "blocker",
      ...spawnSteelBall(game.world, cornerPoint(frame, 0.3, 0.43, 0.0735)),
    };
    blocker.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    pocket.pusher.begin(targetBall);
    for (let step = 0; step < 30; step++) {
      expect(
        pocket.pusher.step(game.world.timestep, [targetBall, blocker]),
      ).toBe(true);
      game.world.step();
    }
    expect(Math.abs(pocket.pusher.position)).toBeLessThan(0.00001);
    game.world.removeRigidBody(blocker.body);
    for (let step = 0; step < 120; step++) {
      pocket.pusher.step(game.world.timestep, [targetBall]);
      game.world.step();
    }
    expect(pocket.pusher.position).toBeGreaterThan(0.01);
  } finally {
    game.dispose();
  }
}, 30000);

it("binds a staged ball and keeps the gate open until the striker retracts", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const pocket = new ServiceOverflowLab(game.serviceTrays[0]);
    const frame = cornerFrame(1);
    const target = {
      id: "target",
      ...spawnSteelBall(game.world, pocket.ballStart),
    };
    for (let step = 0; step < 200; step++) game.world.step();
    pocket.gate.requestOpen(true);
    for (let step = 0; step < 30 * game.microsteps; step++) {
      const p = target.body.translation();
      pocket.gate.step(game.world.timestep, [
        { from: p, to: p, radius: 0.0135 },
      ]);
      game.world.step();
    }
    const outsider = {
      id: "outsider",
      ...spawnSteelBall(game.world, cornerPoint(frame, 0.285, 0.43, 0.0735)),
    };
    expect(() => pocket.pusher.begin(outsider)).toThrow("not safely staged");
    game.world.removeRigidBody(outsider.body);
    pocket.pusher.begin(target);
    const before = pocket.pusher.body.translation();
    pocket.pusher.step(game.world.timestep, [target]);
    expect(() => pocket.pusher.step(game.world.timestep, [])).toThrow(
      "target changed or disappeared",
    );
    game.world.step();
    expect(pocket.pusher.body.translation()).toEqual(before);
    for (let step = 0; step < 400 && pocket.pusher.position < 0.0549; step++) {
      pocket.pusher.step(game.world.timestep, [target]);
      game.world.step();
    }
    expect(pocket.pusher.position).toBeGreaterThan(0.0549);
    pocket.gate.requestOpen(false);
    for (let step = 0; step < 120; step++) {
      expect(pocket.gate.step(game.world.timestep, [])).toBe(true);
      game.world.step();
    }
    expect(pocket.gate.openness).toBeGreaterThan(0.999);
    target.body.setTranslation(cornerPoint(frame, 0.5, 0.2, 0.2), true);
    target.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    pocket.pusher.requestRetraction();
    for (
      let step = 0;
      step < 400 && !pocket.pusher.safeForGateClosure;
      step++
    ) {
      pocket.pusher.step(game.world.timestep, [target]);
      expect(pocket.gate.step(game.world.timestep, [])).toBe(true);
      game.world.step();
    }
    expect(pocket.pusher.safeForGateClosure).toBe(true);
    pocket.pusher.finish();
    for (let step = 0; step < 120; step++) {
      pocket.gate.step(game.world.timestep, []);
      game.world.step();
    }
    expect(pocket.gate.openness).toBeLessThan(0.001);
  } finally {
    game.dispose();
  }
}, 30000);
