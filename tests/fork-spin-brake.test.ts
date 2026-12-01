import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ForkLab } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";
import { PlanarFrame } from "../src/physics/planar-frame";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import { CenteringJaws } from "../src/physics/centering-jaws";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  [480, 960].flatMap((hz) =>
    [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2].flatMap((yaw) =>
      ([-1, 1] as const).flatMap((side) =>
        [-888, 0, 888].map((spin) => [hz, yaw, side, spin] as const),
      ),
    ),
  ),
)(
  "physically brakes spin and routes at %s Hz, yaw %s, side %s, spin %s",
  (hz, yaw, side, spin) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / hz;
    try {
      const frame = new PlanarFrame({ x: 0.2, y: 0.25, z: -0.1 }, yaw),
        lab = new ForkLab(world, 0, frame),
        controller = new ForkController(lab);
      const p = frame.toWorld({ x: -0.065, y: 0.0135, z: 0 });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135)
          .setMass(0.08)
          .setFriction(PLAYFIELD_FRICTION)
          .setRestitution(PLAYFIELD_RESTITUTION),
        body,
      );
      for (let i = 0; i < hz / 2; i++) world.step();
      body.setAngvel({ x: 0, y: spin, z: 0 }, true);
      const ball = { id: "target", body };
      controller.begin(ball, side);
      let maxBrakeLateralSpeed = 0;
      let maxHeldSpeed = 0;
      let maxHeldHeight = 0;
      let maxHeldOffset = 0;
      let maxPadPenetration = 0;
      for (
        let i = 0;
        i < 16 * hz && controller.phase !== "done" && !controller.fault;
        i++
      ) {
        const wasClosed =
          (lab.jaws.phase === "closed" && controller.phase === "centering") ||
          (lab.jaws.phase === "lifting" && controller.phase === "clearing");
        const before = lab.jaws.bodies.map((jaw) =>
          frame.toLocal(jaw.translation()),
        );
        controller.beforeStep(world.timestep, Math.floor(i / (hz / 240)), [
          ball,
        ]);
        world.step();
        if (controller.phase === "centering") {
          const velocity = body.linvel(),
            position = frame.toLocal(body.translation());
          maxHeldSpeed = Math.max(
            maxHeldSpeed,
            Math.hypot(velocity.x, velocity.y, velocity.z),
          );
          maxHeldHeight = Math.max(maxHeldHeight, position.y);
          maxHeldOffset = Math.max(maxHeldOffset, Math.abs(position.z));
        }
        if (wasClosed)
          lab.jaws.bodies.forEach((jaw, j) => {
            const after = frame.toLocal(jaw.translation());
            maxBrakeLateralSpeed = Math.max(
              maxBrakeLateralSpeed,
              Math.abs(after.z - before[j].z) / world.timestep,
            );
            const contact = lab.jaws.colliders[j].contactCollider(collider, 0);
            if (contact)
              maxPadPenetration = Math.max(
                maxPadPenetration,
                -contact.distance,
              );
          });
        controller.afterStep([ball]);
      }
      expect(controller.fault).toBeNull();
      expect(controller.phase).toBe("done");
      expect(maxBrakeLateralSpeed).toBeLessThan(0.018);
      expect(maxHeldSpeed).toBeLessThan(0.1);
      expect(maxHeldHeight).toBeLessThan(0.0145);
      // Keep the center displacement and solver penetration bounded while
      // the rigid pads brake a high-spin ball.
      expect(maxHeldOffset).toBeLessThan(0.0002);
      expect(maxPadPenetration).toBeLessThan(0.0004);
    } finally {
      world.free();
    }
  },
  30000,
);

it("holds for an unrelated ball and releases a target escaping between the pads", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new CenteringJaws(world);
    jaws.close();
    for (let i = 0; i < 300 && jaws.phase !== "closed"; i++) {
      jaws.step(world.timestep, []);
      world.step();
    }
    expect(jaws.phase).toBe("closed");
    jaws.setSpinBrake(true);
    const target = {
      from: { x: -0.065, y: 0.0135, z: 0 },
      to: { x: -0.065, y: 0.0135, z: 0 },
      radius: 0.0135,
    };
    const intruder = {
      from: { x: -0.18, y: 0.0135, z: 0 },
      to: { x: -0.07, y: 0.0135, z: 0 },
      radius: 0.0135,
    };
    const before = jaws.bodies.map((b) => b.translation());
    jaws.step(world.timestep, [target, intruder], target);
    world.step();
    expect(jaws.bodies.map((b) => b.translation())).toEqual(before);
    for (let i = 0; i < 36; i++) {
      jaws.step(world.timestep, [target], target);
      world.step();
    }
    const compressedGap = Math.abs(
      jaws.bodies[1].translation().z - jaws.bodies[0].translation().z,
    );
    expect(jaws.brakeSettled).toBe(false);
    expect(() => jaws.lift()).toThrow("Spin brake must return to neutral");
    const escaping = {
      from: { x: -0.065, y: 0.0135, z: 0 },
      to: { x: -0.04, y: 0.0135, z: 0 },
      radius: 0.0135,
    };
    for (let i = 0; i < 36; i++) {
      expect(jaws.step(world.timestep, [escaping], escaping)).toBe(false);
      world.step();
    }
    const releasedGap = Math.abs(
      jaws.bodies[1].translation().z - jaws.bodies[0].translation().z,
    );
    expect(releasedGap).toBeGreaterThan(compressedGap);
    expect(jaws.brakeSettled).toBe(true);
  } finally {
    world.free();
  }
});

it.each([480, 960])(
  "reuses the spin brake over repeated physical fork transactions at %s Hz",
  (hz) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / hz;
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
      const ball = { id: "target", body };
      for (let cycle = 0; cycle < 8; cycle++) {
        body.setTranslation({ x: -0.065, y: 0.0135, z: 0 }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: cycle % 2 ? 888 : -888, z: 0 }, true);
        controller.begin(ball, cycle % 2 ? 1 : -1);
        for (
          let i = 0;
          i < 16 * hz && controller.phase !== "done" && !controller.fault;
          i++
        ) {
          controller.beforeStep(world.timestep, Math.floor(i / (hz / 240)), [
            ball,
          ]);
          world.step();
          controller.afterStep([ball]);
        }
        expect(controller.fault).toBeNull();
        expect(controller.phase).toBe("done");
      }
    } finally {
      world.free();
    }
  },
  30000,
);

it.each(
  [480, 960].flatMap((hz) =>
    [Math.PI / 60].flatMap((slope) =>
      [0, Math.PI].flatMap((yaw) =>
        ([-1, 1] as const).map((side) => [hz, slope, yaw, side] as const),
      ),
    ),
  ),
)(
  "brakes a floor-normal spin on a sloped fork at %s Hz slope %s yaw %s side %s",
  (hz, slope, yaw, side) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / hz;
    try {
      const frame = new PlanarFrame({ x: 0.2, y: 0.25, z: -0.1 }, yaw),
        lab = new ForkLab(world, slope, frame),
        controller = new ForkController(lab);
      const start = frame.toWorld({
        x: -0.065,
        y: lab.floorHeight(-0.065) + 0.0135,
        z: 0,
      });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(start.x, start.y, start.z)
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
      for (let i = 0; i < hz / 2; i++) world.step();
      // Stage the target at the held-pocket sensor after settling the empty
      // hardware; the negatively sloped fixture otherwise rolls it away.
      body.setTranslation(start, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      const axis = frame.vectorToWorld({
        x: Math.sin(slope),
        y: Math.cos(slope),
        z: 0,
      });
      body.setAngvel(
        { x: axis.x * 888, y: axis.y * 888, z: axis.z * 888 },
        true,
      );
      const ball = { id: "target", body };
      controller.begin(ball, side);
      for (
        let i = 0;
        i < 16 * hz && controller.phase !== "done" && !controller.fault;
        i++
      ) {
        controller.beforeStep(world.timestep, Math.floor(i / (hz / 240)), [
          ball,
        ]);
        world.step();
        controller.afterStep([ball]);
      }
      expect(controller.fault).toBeNull();
      expect(controller.phase).toBe("done");
    } finally {
      world.free();
    }
  },
  30000,
);

it("rejects a fork slope that rolls a held ball out of its pocket", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  try {
    expect(() => new ForkLab(world, -Math.PI / 60)).toThrow(
      "Invalid fork slope",
    );
  } finally {
    world.free();
  }
});

it("captures detached brake phase and motor timing for deterministic state", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new CenteringJaws(world);
    jaws.close();
    for (let i = 0; i < 300 && jaws.phase !== "closed"; i++) {
      jaws.step(world.timestep, []);
      world.step();
    }
    const target = {
      from: { x: -0.065, y: 0.0135, z: 0 },
      to: { x: -0.065, y: 0.0135, z: 0 },
      radius: 0.0135,
    };
    jaws.setSpinBrake(true);
    for (let i = 0; i < 12; i++) {
      jaws.step(world.timestep, [target], target);
      world.step();
    }
    const state = jaws.replayState();
    expect(state.pressureEnabled).toBe(true);
    expect(state.pressureTime).toBeGreaterThan(0);
    expect(jaws.replayState()).toEqual(state);
    state.bodies[0].position.x += 1;
    expect(jaws.replayState().bodies[0].position.x).not.toBe(
      state.bodies[0].position.x,
    );
  } finally {
    world.free();
  }
});

it("credits gradual spin reduction across the watchdog interval", () => {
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
    const ball = { id: "target", body };
    body.setAngvel({ x: 0, y: 0.014 / 0.0135, z: 0 }, true);
    controller.begin(ball, 1);
    for (let i = 0; i < 20 * 480 && !controller.fault; i++) {
      const surfaceSpeed = 0.014 - (0.008 * i) / (20 * 480);
      body.setAngvel({ x: 0, y: surfaceSpeed / 0.0135, z: 0 }, true);
      controller.beforeStep(world.timestep, Math.floor(i / 2), [ball]);
      world.step();
      controller.afterStep([ball]);
    }
    expect(controller.fault).toBeNull();
    expect(controller.phase).toBe("centering");
    expect(controller.watch.replayState().progressTick).toBeGreaterThan(2400);
  } finally {
    world.free();
  }
}, 30000);

it.each([480, 960])(
  "lets a real ball escape while the spin brake returns at %s Hz",
  (hz) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / hz;
    try {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.3, 0.005, 0.1).setTranslation(
          0,
          -0.005,
          0,
        ),
      );
      const jaws = new CenteringJaws(world);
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
          .setRestitution(0),
        body,
      );
      const sweep = () => {
        const p = body.translation(),
          v = body.linvel(),
          dt = world.timestep;
        return {
          from: p,
          to: { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt },
          radius: 0.0135,
        };
      };
      jaws.close();
      for (let i = 0; i < hz && jaws.phase !== "closed"; i++) {
        const target = sweep();
        jaws.step(world.timestep, [target], target);
        world.step();
      }
      expect(jaws.phase).toBe("closed");
      jaws.setSpinBrake(true);
      body.setAngvel({ x: 0, y: 100, z: 0 }, true);
      for (let i = 0; i < Math.round(hz * 0.035); i++) {
        const target = sweep();
        jaws.step(world.timestep, [target], target);
        world.step();
      }
      expect(jaws.brakeSettled).toBe(false);
      body.setLinvel({ x: 0.5, y: 0, z: 0 }, true);
      for (let i = 0; i < hz && body.translation().x < -0.03; i++) {
        const target = sweep();
        jaws.step(world.timestep, [target], target);
        world.step();
      }
      expect(body.translation().x).toBeGreaterThan(-0.03);
      expect(jaws.brakeSettled).toBe(true);
    } finally {
      world.free();
    }
  },
  30000,
);

it("defers outward pad motion when a real unrelated ball occupies its leading face", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new CenteringJaws(world);
    jaws.close();
    for (let i = 0; i < 300 && jaws.phase !== "closed"; i++) {
      jaws.step(world.timestep, []);
      world.step();
    }
    const target = {
      from: { x: -0.065, y: 0.0135, z: 0 },
      to: { x: -0.065, y: 0.0135, z: 0 },
      radius: 0.0135,
    };
    jaws.setSpinBrake(true);
    for (let i = 0; i < 70; i++) {
      jaws.step(world.timestep, [target], target);
      world.step();
    }
    expect(jaws.brakeSettled).toBe(false);
    const pad = jaws.bodies[1].translation();
    const other = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(-0.065, 0.05, pad.z + 0.002 + 0.0136)
        .setGravityScale(0)
        .setCanSleep(false),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(0.0135).setMass(0.08), other);
    const otherSweep = () => {
      const p = other.translation();
      return { from: p, to: p, radius: 0.0135 };
    };
    jaws.setSpinBrake(false);
    let blocked = false;
    for (let i = 0; i < 80; i++) {
      const intruder = otherSweep();
      const guarded = jaws.step(world.timestep, [target, intruder], target);
      blocked ||= guarded;
      world.step();
    }
    expect(blocked).toBe(true);
    expect(jaws.brakeSettled).toBe(false);
    const v = other.linvel();
    expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(0.001);
    world.removeRigidBody(other);
    for (let i = 0; i < 100 && !jaws.brakeSettled; i++) {
      jaws.step(world.timestep, [target], target);
      world.step();
    }
    expect(jaws.brakeSettled).toBe(true);
  } finally {
    world.free();
  }
});
