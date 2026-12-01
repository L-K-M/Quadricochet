import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";
import { buildCrossfireExitLab } from "../src/physics/crossfire-exit-lab";
import { CrossfireMouthWitness } from "./crossfire-mouth";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([1, 2, 3, 4] as const)(
  "accepts a real ball clearing above the outlet rails at corner %s",
  (receiver) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 960;
    try {
      buildCrossfireExitLab(world, receiver);
      new CrossfireBoosterLab(world, receiver);
      const rx = receiver === 1 || receiver === 4 ? -1 : 1,
        rz = receiver <= 2 ? -1 : 1,
        length = Math.hypot(0.094, 0.068),
        fx = 0.094 / length,
        fz = 0.068 / length,
        along = -0.005,
        lateral = 0.0125;
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(
            rx * (0.524 + along * fx - lateral * fz),
            0.182,
            rz * (0.178 + along * fz + lateral * fx),
          )
          .setLinvel(rx * 2 * fx, -0.03, rz * 2 * fz)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      const witness = new CrossfireMouthWitness(rx, rz);
      let previous = body.translation(),
        crossed = false,
        impulse = 0;
      for (let step = 0; step < 20; step++) {
        world.step();
        const current = body.translation();
        crossed ||= witness.observe(previous, current, true);
        world.contactPairsWith(collider, (other) =>
          world.contactPair(collider, other, (manifold) => {
            for (let i = 0; i < manifold.numContacts(); i++)
              impulse += Math.max(0, manifold.contactImpulse(i));
          }),
        );
        previous = current;
      }
      expect(crossed).toBe(true);
      expect(impulse).toBeLessThan(1e-5);
    } finally {
      world.free();
    }
  },
);
