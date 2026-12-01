import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";

beforeAll(async () => {
  await RAPIER.init();
});
describe("compact sloped fork approach", () => {
  const cases = [0.4, 1, 2, 4, 8, 12].flatMap((speed) =>
    [-0.01, 0, 0.01].flatMap((offset) =>
      ([-1, 1] as const).map((side) => [speed, offset, side] as const),
    ),
  );
  it.each(cases)(
    "contains a %s m/s arrival at offset %s and routes to %s",
    (speed, offset, side) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const lab = new ForkLab(world, Math.PI / 60, undefined, COMPACT_FORK),
          controller = new ForkController(lab);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(-0.11, lab.floorHeight(-0.11) + 0.01352, offset)
            .setLinvel(speed, -Math.tan(lab.slope) * speed, 0)
            .setCcdEnabled(true)
            .setCanSleep(false),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.02),
          body,
        );
        let min = Infinity,
          max = -Infinity;
        for (let i = 0; i < 2400; i++) {
          world.step();
          const p = body.translation();
          min = Math.min(min, p.x);
          max = Math.max(max, p.x);
        }
        expect(min).toBeGreaterThan(-0.15);
        expect(max).toBeLessThan(-0.052);
        const p = body.translation(),
          v = body.linvel();
        expect(p.x).toBeGreaterThan(-0.075);
        expect(p.x).toBeLessThan(-0.058);
        expect(Math.abs(p.z)).toBeLessThan(0.011);
        expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(0.01);
        const ball = { id: "target", body };
        controller.begin(ball, side);
        let contact = false;
        for (
          let i = 0;
          i < 3000 && controller.phase !== "done" && !controller.fault;
          i++
        ) {
          controller.beforeStep(world.timestep, Math.floor(i / 2), [ball]);
          world.step();
          controller.afterStep([ball]);
          if (lab.striker.phase === "driving")
            world.contactPair(lab.striker.collider, collider, (manifold) => {
              if (manifold.numSolverContacts()) contact = true;
            });
          const moving = [lab.striker.collider, ...lab.jaws.colliders];
          for (const actuator of moving) {
            const overlaps: number[] = [];
            world.forEachCollider((other) => {
              if (
                other.handle !== actuator.handle &&
                other.handle !== collider.handle &&
                actuator.intersectsShape(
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
        if (
          (controller.fault || controller.phase !== "done") &&
          process.env.FORK_TRACE
        )
          console.log({
            speed,
            offset,
            side,
            fault: controller.fault,
            position: body.translation(),
            velocity: body.linvel(),
          });
        expect(controller.fault).toBeNull();
        expect(controller.phase).toBe("done");
        expect(contact).toBe(true);
      } finally {
        world.free();
      }
    },
    30000,
  );
});

it.each(
  [-0.075, -0.058].flatMap((x) =>
    [-0.004, 0.004].flatMap((z) =>
      ([-1, 1] as const).map((side) => [x, z, side] as const),
    ),
  ),
)(
  "keeps the striker clear at the accepted aim boundary %s, %s, side %s",
  (x, z, side) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const fork = new ForkLab(world, Math.PI / 60, undefined, COMPACT_FORK);
      fork.jaws.close();
      fork.outlet.requestOpen(true);
      for (
        let step = 0;
        step < 300 &&
        (fork.jaws.phase !== "closed" || fork.outlet.openness < 0.999);
        step++
      ) {
        fork.jaws.step(world.timestep, []);
        fork.outlet.step(world.timestep, []);
        world.step();
      }
      expect(fork.jaws.phase).toBe("closed");
      expect(fork.outlet.openness).toBeGreaterThan(0.999);
      fork.jaws.lift();
      for (let step = 0; step < 300 && fork.jaws.phase !== "raised"; step++) {
        fork.jaws.step(world.timestep, []);
        world.step();
      }
      expect(fork.jaws.phase).toBe("raised");
      fork.striker.select(side, { x, z });
      let stage = 0;
      for (let step = 0; step < 1200; step++) {
        if (stage === 0 && fork.striker.phase === "parked") {
          fork.striker.stage();
          stage = 1;
        } else if (stage === 1 && fork.striker.phase === "staged") {
          fork.striker.drive();
          stage = 2;
        } else if (stage === 2 && fork.striker.phase === "parked") break;
        fork.striker.step(world.timestep, []);
        world.step();
        const overlaps: number[] = [];
        world.forEachCollider((other) => {
          if (
            other.handle !== fork.striker.collider.handle &&
            fork.striker.collider.intersectsShape(
              other.shape,
              other.translation(),
              other.rotation(),
            )
          )
            overlaps.push(other.handle);
        });
        expect(overlaps).toEqual([]);
      }
      expect(stage).toBe(2);
      expect(fork.striker.phase).toBe("parked");
    } finally {
      world.free();
    }
  },
);
it("keeps the compact divider clear of every fixed collider during both transitions", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new ForkLab(world, Math.PI / 60, undefined, COMPACT_FORK);
    for (const open of [true, false]) {
      lab.divider.requestOpen(open);
      for (let i = 0; i < 60; i++) {
        lab.divider.step(world.timestep, []);
        world.step();
        const overlaps: number[] = [];
        world.forEachCollider((other) => {
          if (
            other.handle !== lab.divider.collider.handle &&
            lab.divider.collider.intersectsShape(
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
  } finally {
    world.free();
  }
});
