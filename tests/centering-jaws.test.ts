import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ForkLab } from "../src/physics/fork-lab";

beforeAll(async () => {
  await RAPIER.init();
});
describe("physical centering jaws", () => {
  it("does not close through a fast or unrelated ball", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new ForkLab(world),
        jaws = lab.jaws;
      jaws.close();
      const before = jaws.bodies.map((body) => body.translation());
      const from = { x: -0.0625, y: 0.0135, z: 0 };
      const fast = { from, to: { ...from, z: 0.01 }, radius: 0.0135 };
      expect(jaws.step(world.timestep, [fast], fast)).toBe(true);
      world.step();
      expect(jaws.bodies.map((body) => body.translation())).toEqual(before);
      const stationary = { from, to: from, radius: 0.0135 };
      expect(jaws.step(world.timestep, [stationary])).toBe(true);
      world.step();
      expect(jaws.bodies.map((body) => body.translation())).toEqual(before);
    } finally {
      world.free();
    }
  });
  it.each([-0.01, -0.005, 0, 0.005, 0.01])(
    "gently centers a held ball at offset %s and clears the striker",
    (offset) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const lab = new ForkLab(world);
        const jaws = lab.jaws;
        const opening =
          Math.abs(
            jaws.colliders[1].translation().z -
              jaws.colliders[0].translation().z,
          ) - 0.004;
        expect(opening).toBeGreaterThanOrEqual(1.5 * 0.027);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(-0.0625, 0.0135, offset)
            .setCcdEnabled(true)
            .setCanSleep(false),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.02),
          body,
        );
        jaws.close();
        let contact = false;
        let maxSpeed = 0,
          maxPenetration = 0;
        for (let step = 0; step < 140 && jaws.phase !== "closed"; step++) {
          const from = body.translation(),
            v = body.linvel(),
            dt = world.timestep;
          const target = {
            from,
            to: {
              x: from.x + v.x * dt,
              y: from.y + v.y * dt,
              z: from.z + v.z * dt,
            },
            radius: 0.0135,
          };
          jaws.step(dt, [target], target);
          world.step();
          const velocity = body.linvel();
          maxSpeed = Math.max(
            maxSpeed,
            Math.hypot(velocity.x, velocity.y, velocity.z),
          );
          for (const jaw of jaws.colliders) {
            const shapeContact = jaw.contactCollider(collider, 0);
            if (shapeContact)
              maxPenetration = Math.max(maxPenetration, -shapeContact.distance);
            world.contactPair(jaw, collider, (m) => {
              if (m.numSolverContacts()) contact = true;
            });
            const overlaps: number[] = [];
            world.forEachCollider((other) => {
              if (
                other.handle !== jaw.handle &&
                other.handle !== collider.handle &&
                jaw.intersectsShape(
                  other.shape,
                  other.translation(),
                  other.rotation(),
                )
              )
                overlaps.push(other.handle);
            });
            expect(overlaps).toEqual([]);
          }
        }
        expect(jaws.phase).toBe("closed");
        const closedWidth =
          Math.abs(
            jaws.colliders[1].translation().z -
              jaws.colliders[0].translation().z,
          ) - 0.004;
        // The opposed soft pads compress by a modeled 0.2 mm at full closure.
        expect(closedWidth).toBeGreaterThanOrEqual(0.0267);
        expect(closedWidth).toBeLessThanOrEqual(0.027);
        expect(maxPenetration).toBeLessThan(0.001);
        expect(maxSpeed).toBeLessThan(0.15);
        if (offset !== 0) expect(contact).toBe(true);
        expect(Math.abs(body.translation().z)).toBeLessThan(0.004);
        jaws.lift();
        for (let step = 0; step < 140 && jaws.phase !== "raised"; step++) {
          const from = body.translation(),
            v = body.linvel(),
            dt = world.timestep;
          const target = {
            from,
            to: {
              x: from.x + v.x * dt,
              y: from.y + v.y * dt,
              z: from.z + v.z * dt,
            },
            radius: 0.0135,
          };
          jaws.step(dt, [target], target);
          world.step();
        }
        expect(jaws.phase).toBe("raised");
        expect(body.translation().y).toBeLessThan(0.04);
      } finally {
        world.free();
      }
    },
    30000,
  );
});
