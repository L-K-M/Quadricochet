import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ForkLab } from "../src/physics/fork-lab";
import { ForkFeeder } from "../src/physics/fork-feeder";
import { ForkController } from "../src/physics/fork-controller";
import { PlanarFrame } from "../src/physics/planar-frame";
beforeAll(async () => {
  await RAPIER.init();
});
it.each([-1, 1] as const)(
  "feeds a real ball from staging and routes it to branch %s while holding a fast follower",
  (side) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const frame = new PlanarFrame({ x: 0.32, y: 0.2, z: -0.15 }, 0.8),
        lab = new ForkLab(world, Math.PI / 60, frame);
      const make = (id: string, x: number, speed: number) => {
        const p = frame.toWorld({ x, y: lab.floorHeight(x) + 0.01352, z: 0 }),
          v = frame.vectorToWorld({
            x: speed,
            y: -Math.tan(lab.slope) * speed,
            z: 0,
          });
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(p.x, p.y, p.z)
            .setLinvel(v.x, v.y, v.z)
            .setCcdEnabled(true)
            .setCanSleep(false),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135)
            .setMass(0.08)
            .setFriction(0.02)
            .setRestitution(0.3),
          body,
        );
        return { id, body };
      };
      const target = make("target", -0.25, 0);
      for (let i = 0; i < 1200; i++) world.step();
      expect(frame.toLocal(target.body.translation()).x).toBeLessThan(-0.225);
      const follower = make("follower", -0.55, 12),
        balls = [target, follower];
      const feeder = new ForkFeeder(lab);
      feeder.begin(target, 0);
      let furthest = -Infinity;
      for (
        let i = 0;
        i < 7000 && feeder.phase !== "ready" && !feeder.fault;
        i++
      ) {
        feeder.step(world.timestep, Math.floor(i / 2), balls);
        world.step();
        furthest = Math.max(
          furthest,
          frame.toLocal(follower.body.translation()).x,
        );
      }
      expect(feeder.fault).toBeNull();
      expect(feeder.phase).toBe("ready");
      expect(furthest).toBeLessThan(-0.36);
      const controller = new ForkController(lab);
      controller.begin(target, side);
      for (
        let i = 0;
        i < 3000 && controller.phase !== "done" && !controller.fault;
        i++
      ) {
        controller.beforeStep(world.timestep, Math.floor(i / 2), balls);
        world.step();
        controller.afterStep(balls);
        furthest = Math.max(
          furthest,
          frame.toLocal(follower.body.translation()).x,
        );
      }
      expect(controller.fault).toBeNull();
      expect(controller.phase).toBe("done");
      expect(controller.exit!.z * side).toBeGreaterThan(0.016);
      expect(furthest).toBeLessThan(-0.36);
      const next = make("next", -0.25, 0);
      expect(() => feeder.begin(next, 2000)).not.toThrow();
      expect(feeder.phase).toBe("opening");
    } finally {
      world.free();
    }
  },
  30000,
);
it("requests search and faults after a staged ball makes no progress", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new ForkLab(world),
      feeder = new ForkFeeder(lab);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(-0.25, 0.0135, 0),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(0.0135), body);
    const ball = { id: "fixed", body };
    feeder.begin(ball, 0);
    for (let i = 0; i < 8000 && !feeder.fault; i++) {
      feeder.step(world.timestep, Math.floor(i / 2), [ball]);
      world.step();
    }
    expect(feeder.searchRequested).toBe(true);
    expect(feeder.fault).toBe("Fork feed did not make progress");
    expect(body.translation().x).toBeCloseTo(-0.25);
  } finally {
    world.free();
  }
}, 30000);
it("does not move the gate when another ball already occupies staging", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new ForkLab(world),
      feeder = new ForkFeeder(lab);
    const target = {
      id: "target",
      body: world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.25, 0.0135, 0),
      ),
    };
    const intruder = {
      id: "intruder",
      body: world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.1, 0.0135, 0),
      ),
    };
    feeder.begin(target, 0);
    feeder.step(world.timestep, 0, [target, intruder]);
    world.step();
    expect(feeder.fault).toBe("Unexpected ball entered feeder staging");
    expect(lab.upstream.openness).toBe(0);
  } finally {
    world.free();
  }
});
it("rejects an occupant at the front of the held-ball region", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new ForkLab(world),
      feeder = new ForkFeeder(lab);
    const target = {
      id: "target",
      body: world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.25, 0.0135, 0),
      ),
    };
    const intruder = {
      id: "intruder",
      body: world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.059, 0.0135, 0),
      ),
    };
    feeder.begin(target, 0);
    feeder.step(world.timestep, 0, [target, intruder]);
    world.step();
    expect(feeder.fault).toBe("Unexpected ball entered feeder staging");
    expect(lab.upstream.openness).toBe(0);
  } finally {
    world.free();
  }
});
it("does not mark a ball above the pocket as ready", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new ForkLab(world),
      feeder = new ForkFeeder(lab);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(-0.25, 0.0135, 0),
    );
    const target = { id: "target", body };
    feeder.begin(target, 0);
    feeder.phase = "settling";
    body.setTranslation({ x: -0.07, y: 0.2, z: 0 }, true);
    feeder.step(world.timestep, 0, [target]);
    expect(feeder.phase).toBe("settling");
  } finally {
    world.free();
  }
});
it("excludes the routing controller until the selected feed is ready", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const lab = new ForkLab(world),
      feeder = new ForkFeeder(lab),
      controller = new ForkController(lab);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(-0.25, 0.0135, 0),
    );
    const ball = { id: "target", body };
    feeder.begin(ball, 0);
    body.setTranslation({ x: -0.07, y: 0.0135, z: 0 }, true);
    expect(() => controller.begin(ball, 1)).toThrow("already reserved");
    expect(controller.phase).toBe("idle");
    expect(lab.jaws.phase).toBe("open");
  } finally {
    world.free();
  }
});
it("excludes a second feeder while routing owns the pocket", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const lab = new ForkLab(world),
      feeder = new ForkFeeder(lab),
      controller = new ForkController(lab);
    const selected = {
      id: "selected",
      body: world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.07, 0.0135, 0),
      ),
    };
    const waiting = {
      id: "waiting",
      body: world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.25, 0.0135, 0),
      ),
    };
    controller.begin(selected, 1);
    expect(() => feeder.begin(waiting, 0)).toThrow("already reserved");
    expect(lab.upstream.openness).toBe(0);
  } finally {
    world.free();
  }
});
it.each(
  [0.4, 1, 4, 12].flatMap((speed) =>
    [-0.01, 0, 0.01].map((offset) => [speed, offset] as const),
  ),
)(
  "contains a %s m/s staged arrival at offset %s before feeding",
  (speed, offset) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new ForkLab(world, Math.PI / 60),
        feeder = new ForkFeeder(lab);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.3, lab.floorHeight(-0.3) + 0.01352, offset)
          .setLinvel(speed, -Math.tan(lab.slope) * speed, 0)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135)
          .setMass(0.08)
          .setFriction(0.02)
          .setRestitution(0.3),
        body,
      );
      for (let i = 0; i < 2400; i++) world.step();
      const position = body.translation();
      expect(position.x).toBeGreaterThan(-0.332);
      expect(position.x).toBeLessThan(-0.225);
      expect(Math.abs(position.z)).toBeLessThan(0.011);
      const ball = { id: "target", body };
      feeder.begin(ball, 0);
      for (
        let i = 0;
        i < 7000 && feeder.phase !== "ready" && !feeder.fault;
        i++
      ) {
        feeder.step(world.timestep, Math.floor(i / 2), [ball]);
        world.step();
      }
      expect(feeder.fault).toBeNull();
      expect(feeder.phase).toBe("ready");
    } finally {
      world.free();
    }
  },
  30000,
);
