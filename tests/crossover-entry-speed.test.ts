import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";

beforeAll(async () => {
  await RAPIER.init();
});

// This is the velocity at the inlet itself, not the earlier velocity at the
// fork's staging pocket. The starting section is inside the covered trough.
it.each(
  [0.4, 2, 6, 12].flatMap((speed) =>
    [-0.01, 0, 0.01].flatMap((offset) =>
      ([-1, 1] as const).flatMap((sx) =>
        ([-1, 1] as const).map((sz) => [speed, offset, sx, sz] as const),
      ),
    ),
  ),
)(
  "meters %s m/s at offset %s into reflected inlet %s,%s",
  (speed, offset, sx, sz) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      new CrossoverLab(world, { continuousInlets: true });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(
            sx * (0.38 + 0.332 * offset),
            0.243842 + 0.0135,
            sz * (0.317028 - 0.943 * offset),
          )
          .setLinvel(
            -sx * 0.94295 * speed,
            -0.02811 * speed,
            -sz * 0.33174 * speed,
          )
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
        body,
      );
      let settled = false;
      let contained = true;
      let stableSteps = 0;
      for (let i = 0; i < 4800; i++) {
        world.step();
        const p = body.translation(),
          v = body.linvel();
        contained &&=
          p.x * sx > 0.14 &&
          p.x * sx < 0.46 &&
          p.z * sz > 0.07 &&
          p.z * sz < 0.39 &&
          p.y > 0.21 &&
          p.y < 0.35;
        if (
          Math.hypot(p.x - sx * 0.16845, p.z - sz * 0.112) < 0.012 &&
          p.y > 0.22 &&
          p.y < 0.26 &&
          Math.hypot(v.x, v.y, v.z) < 0.05
        ) {
          if (++stableSteps >= 120) {
            settled = true;
            break;
          }
        } else stableSteps = 0;
      }
      if (!settled && process.env.FORK_TRACE)
        console.error(
          JSON.stringify({
            speed,
            offset,
            sx,
            sz,
            p: body.translation(),
            v: body.linvel(),
          }),
        );
      expect(settled).toBe(true);
      expect(contained).toBe(true);
    } finally {
      world.free();
    }
  },
  30000,
);
