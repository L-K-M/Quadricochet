import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ForkLab } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";

beforeAll(async () => {
  await RAPIER.init();
});
describe("physical fork controller", () => {
  it.each([-888, -75, -10, -0.38, 0.38, 10, 75, 888])(
    "routes a centered ball with vertical spin %s without timing out",
    (spin) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const lab = new ForkLab(world),
          controller = new ForkController(lab);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(-0.065, 0.0135, 0)
            .setCcdEnabled(true)
            .setCanSleep(false),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135)
            .setMass(0.08)
            .setFriction(PLAYFIELD_FRICTION)
            .setRestitution(PLAYFIELD_RESTITUTION),
          body,
        );
        for (let i = 0; i < 240; i++) world.step();
        body.setAngvel({ x: 0, y: spin, z: 0 }, true);
        const ball = { id: "target", body };
        controller.begin(ball, 1);
        for (
          let step = 0;
          step < 8000 && controller.phase !== "done" && !controller.fault;
          step++
        ) {
          controller.beforeStep(world.timestep, Math.floor(step / 2), [ball]);
          world.step();
          controller.afterStep([ball]);
        }
        if (process.env.FORK_TRACE && controller.fault)
          process.stderr.write(
            JSON.stringify({
              spin,
              fault: controller.fault,
              position: body.translation(),
              velocity: body.linvel(),
              angularVelocity: body.angvel(),
              jaws: lab.jaws.phase,
              watch: controller.watch.replayState(),
              bestSpin: controller["bestSpinSurfaceSpeed"],
            }) + "\n",
          );
        expect(controller.fault).toBeNull();
        expect(controller.phase).toBe("done");
      } finally {
        world.free();
      }
    },
    30000,
  );
  it("keeps the jaws closed while the centered ball is spinning about the vertical axis", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new ForkLab(world),
        controller = new ForkController(lab);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.065, 0.0135, 0)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      for (let i = 0; i < 240; i++) world.step();
      const ball = { id: "target", body };
      controller.begin(ball, 1);
      let step = 0;
      while (lab.jaws.phase !== "closed" && step < 1000 && !controller.fault) {
        controller.beforeStep(world.timestep, Math.floor(step / 2), [ball]);
        world.step();
        controller.afterStep([ball]);
        step++;
      }
      expect(lab.jaws.phase).toBe("closed");
      for (let i = 0; i < 40; i++, step++) {
        body.setAngvel({ x: 0, y: 10, z: 0 }, true);
        controller.beforeStep(world.timestep, Math.floor(step / 2), [ball]);
        world.step();
        controller.afterStep([ball]);
        expect(controller.phase).toBe("centering");
        expect(lab.jaws.phase).toBe("closed");
      }
      expect(controller.fault).toBeNull();
    } finally {
      world.free();
    }
  });
  it.each(
    [-0.01, -0.007, -0.004, 0, 0.004, 0.007, 0.01].flatMap((offset) =>
      ([-1, 1] as const).map((side) => [offset, side] as const),
    ),
  )(
    "physically centers an incoming ball at offset %s and routes it to side %s",
    (offset, side) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const lab = new ForkLab(world),
          controller = new ForkController(lab);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(-0.11, 0.0135, offset)
            .setLinvel(0.4, 0, 0)
            .setCcdEnabled(true)
            .setCanSleep(false),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.02),
          body,
        );
        for (let i = 0; i < 600; i++) world.step();
        expect(Math.abs(body.translation().z)).toBeLessThan(0.011);
        expect(
          Math.hypot(body.linvel().x, body.linvel().y, body.linvel().z),
        ).toBeLessThan(0.01);
        const ball = { id: "target", body };
        controller.begin(ball, side);
        let contact = false;
        let centered = false;
        let previousPhase = controller.phase;
        for (
          let i = 0;
          i < 2500 && controller.phase !== "done" && !controller.fault;
          i++
        ) {
          controller.beforeStep(world.timestep, Math.floor(i / 2), [ball]);
          world.step();
          controller.afterStep([ball]);
          if (
            process.env.FORK_TRACE &&
            offset === -0.01 &&
            side === -1 &&
            controller.phase !== previousPhase
          ) {
            console.log({
              transition: `${previousPhase} -> ${controller.phase}`,
              position: body.translation(),
              velocity: body.linvel(),
              angular: body.angvel(),
              jaws: lab.jaws.phase,
            });
            previousPhase = controller.phase;
          }
          if (controller.phase === "clearing" && lab.jaws.phase === "raised")
            centered ||= Math.abs(body.translation().z) < 0.0035;
          if (lab.striker.phase === "driving")
            world.contactPair(lab.striker.collider, collider, (manifold) => {
              if (manifold.numSolverContacts()) contact = true;
            });
          const overlaps: number[] = [];
          world.forEachCollider((other) => {
            if (
              other.handle !== collider.handle &&
              other.handle !== lab.striker.collider.handle &&
              lab.striker.collider.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              overlaps.push(other.handle);
          });
          if (overlaps.length && process.env.FORK_TRACE)
            console.log({
              offset,
              side,
              phase: controller.phase,
              striker: lab.striker.body.translation(),
              parts: overlaps.map((handle) =>
                world.getCollider(handle).translation(),
              ),
            });
          expect(overlaps).toEqual([]);
        }
        if (
          (controller.fault || controller.phase !== "done") &&
          process.env.FORK_TRACE
        )
          console.log({
            offset,
            side,
            phase: controller.phase,
            fault: controller.fault,
            position: body.translation(),
            velocity: body.linvel(),
            spin: body.angvel(),
            striker: lab.striker.phase,
            contact,
          });
        expect(controller.fault).toBeNull();
        expect(controller.phase).toBe("done");
        expect(centered).toBe(true);
        expect(contact).toBe(true);
      } finally {
        world.free();
      }
    },
    30000,
  );
  it("reports a blocked outlet after search without moving the held ball", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new ForkLab(world),
        controller = new ForkController(lab);
      const target = {
        id: "target",
        body: world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(-0.07, 0.0135, 0),
        ),
      };
      const blocker = {
        id: "blocker",
        body: world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(-0.031, 0.075, 0),
        ),
      };
      for (const ball of [target, blocker])
        world.createCollider(RAPIER.ColliderDesc.ball(0.0135), ball.body);
      const before = target.body.translation();
      controller.begin(target, 1);
      for (let step = 0; step < 9000 && !controller.fault; step++) {
        controller.beforeStep(world.timestep, Math.floor(step / 2), [
          target,
          blocker,
        ]);
        world.step();
        controller.afterStep([target, blocker]);
      }
      expect(controller.searchRequested).toBe(true);
      expect(controller.fault).toBe("Fork did not make progress");
      expect(target.body.translation()).toEqual(before);
    } finally {
      world.free();
    }
  }, 30000);
  it("refuses to start with a moving or uncontained target", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    try {
      const lab = new ForkLab(world),
        controller = new ForkController(lab);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.3, 0.0135, 0)
          .setLinvel(1, 0, 0),
      );
      expect(() => controller.begin({ id: "target", body }, 1)).toThrow(
        "not safely held",
      );
      body.setTranslation({ x: -0.132, y: 0.0135, z: 0.008 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      expect(() => controller.begin({ id: "target", body }, 1)).toThrow(
        "not safely held",
      );
      expect(controller.phase).toBe("idle");
    } finally {
      world.free();
    }
  });
  it.each([-1, 1] as const)(
    "routes a held ball into branch %s while retaining a real follower",
    (side) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const lab = new ForkLab(world),
          controller = new ForkController(lab);
        const makeBall = (id: string, x: number, velocity: number) => {
          const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(x, 0.0135, 0)
              .setLinvel(velocity, 0, 0)
              .setCcdEnabled(true)
              .setCanSleep(false),
          );
          const collider = world.createCollider(
            RAPIER.ColliderDesc.ball(0.0135)
              .setMass(0.08)
              .setFriction(0.02)
              .setRestitution(0.3),
            body,
          );
          return { id, body, collider };
        };
        const target = makeBall("target", -0.07, 0),
          follower = makeBall("follower", -0.26, 12),
          balls = [target, follower];
        controller.begin(target, side);
        let contact = false,
          maxFollower = -Infinity;
        for (
          let i = 0;
          i < 2500 && controller.phase !== "done" && !controller.fault;
          i++
        ) {
          controller.beforeStep(world.timestep, Math.floor(i / 2), balls);
          world.step();
          controller.afterStep(balls);
          if (lab.striker.phase === "driving")
            world.contactPair(
              lab.striker.collider,
              target.collider,
              (manifold) => {
                if (manifold.numSolverContacts()) contact = true;
              },
            );
          maxFollower = Math.max(maxFollower, follower.body.translation().x);
          const gate = lab.outlet.collider;
          expect(
            lab.striker.collider.intersectsShape(
              gate.shape,
              gate.translation(),
              gate.rotation(),
            ),
          ).toBe(false);
        }
        if (controller.fault && process.env.FORK_TRACE)
          console.log({
            side,
            fault: controller.fault,
            position: target.body.translation(),
            velocity: target.body.linvel(),
          });
        expect(controller.fault).toBeNull();
        expect(controller.phase).toBe("done");
        expect(contact).toBe(true);
        expect(controller.exit).not.toBeNull();
        expect(
          (controller.exit!.z - controller.exit!.dividerZ) * side,
        ).toBeGreaterThanOrEqual(0.016);
        expect(maxFollower).toBeLessThan(-0.16);
        expect(lab.upstream.openness).toBeLessThan(0.001);
        expect(lab.outlet.openness).toBeLessThan(0.001);
      } finally {
        world.free();
      }
    },
    30000,
  );
});
it("freezes routing actuators before a predicted pocket intrusion", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new ForkLab(world),
      controller = new ForkController(lab);
    const target = {
      id: "target",
      body: world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.07, 0.0135, 0),
      ),
    };
    const follower = {
      id: "follower",
      body: world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.18, 0.0135, 0)
          .setLinvel(12, 0, 0)
          .setCcdEnabled(true),
      ),
    };
    world.createCollider(RAPIER.ColliderDesc.ball(0.0135), target.body);
    world.createCollider(RAPIER.ColliderDesc.ball(0.0135), follower.body);
    controller.begin(target, 1);
    const before = lab.jaws.bodies.map((body) => body.translation());
    controller.beforeStep(world.timestep, 0, [target, follower]);
    world.step();
    controller.afterStep([target, follower]);
    expect(lab.jaws.bodies.map((body) => body.translation())).toEqual(before);
    expect(controller.phase).toBe("centering");
  } finally {
    world.free();
  }
});
it("rejects a second afterStep without a matching physics step", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new ForkLab(world),
      controller = new ForkController(lab);
    const target = {
      id: "target",
      body: world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.07, 0.0135, 0),
      ),
    };
    controller.begin(target, 1);
    controller.beforeStep(world.timestep, 0, [target]);
    world.step();
    controller.afterStep([target]);
    expect(() => controller.afterStep([target])).toThrow("without beforeStep");
    expect(controller.phase).toBe("fault");
  } finally {
    world.free();
  }
});
it("retains the reservation and faults if the routed ball returns to the pocket", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new ForkLab(world, Math.PI / 60),
      controller = new ForkController(lab);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(-0.07, lab.floorHeight(-0.07) + 0.0135, 0)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.02),
      body,
    );
    const ball = { id: "target", body };
    controller.begin(ball, 1);
    for (let i = 0; i < 3000 && !controller.exit && !controller.fault; i++) {
      controller.beforeStep(world.timestep, Math.floor(i / 2), [ball]);
      world.step();
      controller.afterStep([ball]);
    }
    expect(controller.exit).not.toBeNull();
    body.setTranslation(
      { x: -0.07, y: lab.floorHeight(-0.07) + 0.0135, z: 0 },
      true,
    );
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    controller.beforeStep(world.timestep, 2000, [ball]);
    expect(controller.fault).toBe("Unexpected ball entered fork pocket");
    expect(lab.pocketBusy).toBe(true);
  } finally {
    world.free();
  }
}, 30000);
