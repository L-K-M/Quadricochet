import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  buildForkBrakeLab,
  buildJointBrakeLab,
} from "../src/physics/fork-brake-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([-888, 888])(
  "uses physical pad contact to slow a flat-fixture ball with spin %s",
  (spin) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 960;
    try {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.1, 0.005, 0.1)
          .setTranslation(0, -0.005, 0)
          .setFriction(0.15),
      );
      const ball = spawnSteelBall(world, { x: 0, y: 0.0135, z: 0 });
      for (let i = 0; i < 400; i++) world.step();
      ball.body.setAngvel({ x: 0, y: spin, z: 0 }, true);
      const pads = buildForkBrakeLab(world);
      let impulse = 0,
        maxPenetration = 0,
        maxSpeed = 0,
        stoppedAt = -1;
      for (let step = 0; step < 1920; step++) {
        world.step();
        for (const pad of pads) {
          const contact = pad.collider.contactCollider(ball.collider, 0);
          if (contact)
            maxPenetration = Math.max(maxPenetration, -contact.distance);
          world.contactPair(pad.collider, ball.collider, (manifold) => {
            for (let i = 0; i < manifold.numContacts(); i++)
              impulse += Math.max(0, manifold.contactImpulse(i));
          });
        }
        const v = ball.body.linvel();
        maxSpeed = Math.max(maxSpeed, Math.hypot(v.x, v.y, v.z));
        if (stoppedAt < 0 && Math.abs(ball.body.angvel().y) * 0.0135 < 0.005)
          stoppedAt = step;
      }
      expect(stoppedAt).toBeGreaterThan(0);
      expect(stoppedAt).toBeLessThan(1920);
      expect(impulse).toBeGreaterThan(0.1);
      expect(maxPenetration).toBeLessThan(0.0025);
      expect(maxSpeed).toBeLessThan(0.15);
      expect(Math.abs(ball.body.translation().x)).toBeLessThan(0.004);
      expect(ball.body.userForce()).toEqual({ x: 0, y: 0, z: 0 });
    } finally {
      world.free();
    }
  },
  30000,
);

it.each(
  [-888, 888].flatMap((spin) =>
    [0, Math.PI / 2, Math.PI].map((yaw) => [spin, yaw] as const),
  ),
)(
  "uses joint motors to brake spin %s in a flat rotated frame %s",
  (spin, yaw) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 960;
    try {
      const frame = new PlanarFrame({ x: 0.2, y: 0, z: -0.1 }, yaw);
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.1, 0.005, 0.1)
          .setTranslation(0.2, -0.005, -0.1)
          .setFriction(0.15),
      );
      const ball = spawnSteelBall(
        world,
        frame.toWorld({ x: 0, y: 0.0135, z: 0 }),
      );
      for (let i = 0; i < 400; i++) world.step();
      ball.body.setAngvel({ x: 0, y: spin, z: 0 }, true);
      const pads = buildJointBrakeLab(world, frame);
      let impulse = 0,
        maxPenetration = 0,
        stoppedAt = -1;
      for (let step = 0; step < 1920; step++) {
        world.step();
        for (const pad of pads) {
          const contact = pad.collider.contactCollider(ball.collider, 0);
          if (contact)
            maxPenetration = Math.max(maxPenetration, -contact.distance);
          world.contactPair(pad.collider, ball.collider, (manifold) => {
            for (let i = 0; i < manifold.numContacts(); i++)
              impulse += Math.max(0, manifold.contactImpulse(i));
          });
        }
        if (stoppedAt < 0 && Math.abs(ball.body.angvel().y) * 0.0135 < 0.005)
          stoppedAt = step;
      }
      expect(stoppedAt).toBeGreaterThan(0);
      expect(stoppedAt).toBeLessThan(1920);
      expect(impulse).toBeGreaterThan(0.1);
      expect(maxPenetration).toBeLessThan(0.0025);
      const p = frame.toLocal(ball.body.translation());
      expect(Math.abs(p.x)).toBeLessThan(0.004);
      expect(ball.body.userForce()).toEqual({ x: 0, y: 0, z: 0 });
    } finally {
      world.free();
    }
  },
  30000,
);

it("keeps unloaded motorized pads within their joint limits", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const pads = buildJointBrakeLab(world);
    for (let i = 0; i < 1920; i++) world.step();
    for (const [index, pad] of pads.entries()) {
      const side = index === 0 ? -1 : 1;
      const distance = Math.abs(pad.body.translation().z - side * 0.0156);
      expect(distance).toBeLessThanOrEqual(0.0031);
    }
    expect(
      pads[0].collider.intersectsShape(
        pads[1].collider.shape,
        pads[1].collider.translation(),
        pads[1].collider.rotation(),
      ),
    ).toBe(false);
  } finally {
    world.free();
  }
});
