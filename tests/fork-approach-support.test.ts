import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  ([-1, 1] as const).flatMap((sx) =>
    ([-1, 1] as const).flatMap((sz) =>
      [2, 12].flatMap((speed) =>
        [480, 960].flatMap((hz) =>
          [-0.009, 0.009].map((offset) => [sx, sz, speed, hz, offset] as const),
        ),
      ),
    ),
  ),
)(
  "supports and stops an incoming rear shot at %s,%s, %s m/s, %s Hz, offset %s",
  (sx, sz, speed, hz, offset) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / hz;
    try {
      const frame = new PlanarFrame(
        { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
        sx < 0 ? 0 : Math.PI,
      );
      const fork = new ForkLab(world, Math.PI / 60, frame, COMPACT_FORK);
      const position = frame.toWorld({
        x: -0.425,
        y: fork.floorHeight(-0.425) + 0.01352,
        z: offset,
      });
      const velocity = frame.vectorToWorld({
        x: speed,
        y: -Math.tan(fork.slope) * speed,
        z: 0,
      });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(position.x, position.y, position.z)
          .setLinvel(velocity.x, velocity.y, velocity.z)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135)
          .setMass(0.08)
          .setFriction(0.15)
          .setRestitution(0.2),
        body,
      );
      let floorContact = false,
        rearContact = false;
      for (let step = 0; step < 240 && !rearContact; step++) {
        world.step();
        world.contactPair(fork.floor, collider, (m) => {
          for (let i = 0; i < m.numContacts(); i++)
            if (m.contactImpulse(i) > 0) floorContact = true;
        });
        world.contactPair(fork.rear.collider, collider, (m) => {
          for (let i = 0; i < m.numContacts(); i++)
            if (m.contactImpulse(i) > 0) rearContact = true;
        });
        const p = frame.toLocal(body.translation());
        expect(p.x).toBeLessThan(-0.35);
        expect(p.y).toBeGreaterThan(fork.floorHeight(p.x) + 0.01);
      }
      expect(floorContact).toBe(true);
      expect(rearContact).toBe(true);
    } finally {
      world.free();
    }
  },
  30000,
);
