import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { Slingshot } from "../src/physics/slingshot";
import { cornerFrame, cornerPoint } from "../src/table/corners";
beforeAll(async () => {
  await RAPIER.init();
});
describe("physical slingshot", () => {
  it("fires once from actual rubber contact", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const f = cornerFrame(1),
        sling = new Slingshot(world, "sling", 1, 1),
        p = cornerPoint(f, 0.21, 0.205, 0.02);
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setLinvel(-f.right.x, -f.right.y, -f.right.z)
          .setCcdEnabled(true),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      let fired = 0;
      for (let i = 0; i < 80; i++) {
        world.step();
        for (const contact of sling.contacts(world, [
          { id: "b", body: ball, collider },
        ]))
          if (sling.fire(i, contact)) fired++;
      }
      expect(fired).toBe(1);
    } finally {
      world.free();
    }
  });
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    ([-1, 1] as const).map((side) => [player, side] as const),
  ),
)(
  "rejects separated speculative contacts and keeps the real hit at player %s side %s",
  (player, side) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 960;
    try {
      const sling = new Slingshot(world, "sling", player, side);
      const vertex = (i: number) => ({
        x: sling.vertices[3 * i],
        y: sling.vertices[3 * i + 1],
        z: sling.vertices[3 * i + 2],
      });
      const points = [0, 2, 3, 5].map(vertex);
      const center = points.reduce(
        (sum, p) => ({
          x: sum.x + p.x / 4,
          y: sum.y + p.y / 4,
          z: sum.z + p.z / 4,
        }),
        { x: 0, y: 0, z: 0 },
      );
      const tip = vertex(1);
      const dx = center.x - tip.x,
        dz = center.z - tip.z,
        length = Math.hypot(dx, dz);
      const nx = dx / length,
        nz = dz / length;
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(
            center.x + 0.045 * nx,
            center.y,
            center.z + 0.045 * nz,
          )
          .setLinvel(-3 * nx, 0, -3 * nz)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      let speculative = false,
        hit = false;
      for (let step = 0; step < 30; step++) {
        world.step();
        let impulse = 0,
          solver = false;
        world.contactPair(sling.collider, collider, (manifold) => {
          solver ||= manifold.numSolverContacts() > 0;
          for (let i = 0; i < manifold.numContacts(); i++)
            impulse += Math.max(0, manifold.contactImpulse(i));
        });
        const distance = sling.collider.contactCollider(
          collider,
          0.05,
        )?.distance;
        const contacts = sling.contacts(world, [
          { id: "ball", body, collider },
        ]);
        if (
          solver &&
          impulse === 0 &&
          distance !== undefined &&
          distance > 0.001
        ) {
          speculative = true;
          expect(contacts).toEqual([]);
        }
        for (const contact of contacts)
          if (sling.fire(step, contact)) hit = true;
      }
      expect(speculative).toBe(true);
      expect(hit).toBe(true);
    } finally {
      world.free();
    }
  },
);

it("searches outward at a shallow real contact and rejects deep embedding", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const frame = cornerFrame(1),
      sling = new Slingshot(world, "sling", 1, 1);
    const vertex = (i: number) => ({
      x: sling.vertices[3 * i],
      y: sling.vertices[3 * i + 1],
      z: sling.vertices[3 * i + 2],
    });
    const points = [0, 2, 3, 5].map(vertex);
    const center = points.reduce(
      (sum, p) => ({
        x: sum.x + p.x / 4,
        y: sum.y + p.y / 4,
        z: sum.z + p.z / 4,
      }),
      { x: 0, y: 0, z: 0 },
    );
    const tip = vertex(1),
      length = Math.hypot(center.x - tip.x, center.z - tip.z);
    const nx = (center.x - tip.x) / length,
      nz = (center.z - tip.z) / length;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(
        center.x + 0.0134 * nx,
        center.y,
        center.z + 0.0134 * nz,
      ),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    const ball = { id: "ball", body, collider };
    world.propagateModifiedBodyPositionsToColliders();
    const search = sling.searchContact(world, ball);
    expect(search).not.toBeNull();
    expect(search!.direction.x * nx + search!.direction.z * nz).toBeGreaterThan(
      0.9,
    );
    body.setTranslation(cornerPoint(frame, 0.192, 0.15, 0.01), true);
    world.propagateModifiedBodyPositionsToColliders();
    expect(sling.collider.contactCollider(collider, 0)!.distance).toBeLessThan(
      -0.001,
    );
    expect(sling.searchContact(world, ball)).toBeNull();
  } finally {
    world.free();
  }
});
