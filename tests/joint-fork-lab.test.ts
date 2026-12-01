import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";
import { PlanarFrame } from "../src/physics/planar-frame";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { JointCenteringJawsLab } from "../src/physics/joint-centering-jaws-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  [-888, 0, 888].flatMap((spin) =>
    [0, Math.PI / 2, Math.PI].map((yaw) => [spin, yaw] as const),
  ),
)(
  "experiments with joint jaws at spin %s and yaw %s",
  (spin, yaw) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 960;
    try {
      const frame = new PlanarFrame({ x: 0.2, y: 0.25, z: -0.1 }, yaw);
      const fork = new ForkLab(
          world,
          Math.PI / 60,
          frame,
          COMPACT_FORK,
          false,
          true,
        ),
        controller = new ForkController(fork);
      const ball = spawnSteelBall(
        world,
        frame.toWorld({
          x: -0.065,
          y: fork.floorHeight(-0.065) + 0.0136,
          z: 0,
        }),
      );
      for (let i = 0; i < 960; i++) world.step();
      ball.body.setAngvel({ x: 0, y: spin, z: 0 }, true);
      const target = { id: "target", body: ball.body };
      controller.begin(target, 1);
      let contactImpulse = 0,
        maxPenetration = 0,
        maxSpeedWhileHeld = 0,
        maxLateralWhileHeld = 0,
        clearedAt = -1,
        firstOverlap: { step: number; jaw: number; other: number } | null =
          null;
      for (
        let step = 0;
        step < 16000 && controller.phase !== "done" && !controller.fault;
        step++
      ) {
        controller.beforeStep(world.timestep, Math.floor(step / 4), [target]);
        world.step();
        controller.afterStep([target]);
        if (step % 8 === 0 && !firstOverlap) {
          fork.jaws.colliders.forEach((jaw, index) => {
            world.forEachCollider((other) => {
              if (
                !firstOverlap &&
                other.handle !== jaw.handle &&
                other.handle !== ball.collider.handle &&
                jaw.intersectsShape(
                  other.shape,
                  other.translation(),
                  other.rotation(),
                )
              )
                firstOverlap = { step, jaw: index, other: other.handle };
              if (firstOverlap && process.env.FORK_TRACE_OVERLAP)
                process.stderr.write(
                  JSON.stringify({
                    step,
                    jaw: index,
                    jawPosition: jaw.translation(),
                    jawRotation: jaw.rotation(),
                    otherPosition: other.translation(),
                    otherShape: other.shape.type,
                    phase: controller.phase,
                    jawPhase: fork.jaws.phase,
                    striker: fork.striker.phase,
                  }) + "\n",
                );
            });
          });
        }
        if (
          controller.phase === "centering" ||
          controller.phase === "clearing"
        ) {
          const p = frame.toLocal(ball.body.translation()),
            velocity = ball.body.linvel();
          maxLateralWhileHeld = Math.max(maxLateralWhileHeld, Math.abs(p.z));
          maxSpeedWhileHeld = Math.max(
            maxSpeedWhileHeld,
            Math.hypot(velocity.x, velocity.y, velocity.z),
          );
          for (const jaw of fork.jaws.colliders) {
            const contact = jaw.contactCollider(ball.collider, 0);
            if (contact)
              maxPenetration = Math.max(maxPenetration, -contact.distance);
            world.contactPair(jaw, ball.collider, (manifold) => {
              for (let i = 0; i < manifold.numContacts(); i++)
                contactImpulse += Math.max(0, manifold.contactImpulse(i));
            });
          }
        }
        if (clearedAt < 0 && controller.phase === "orienting") clearedAt = step;
      }
      if (process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            spin,
            yaw,
            phase: controller.phase,
            fault: controller.fault,
            p: ball.body.translation(),
            v: ball.body.linvel(),
            angular: ball.body.angvel(),
            jaws: fork.jaws.phase,
            contactImpulse,
            maxPenetration,
            maxSpeedWhileHeld,
            maxLateralWhileHeld,
            clearedAt,
            searchRequested: controller.searchRequested,
            firstOverlap,
          }) + "\n",
        );
      expect(controller.fault).toBeNull();
      expect(controller.phase).toBe("done");
      expect(controller.searchRequested).toBe(false);
      expect(clearedAt).toBeGreaterThan(0);
      expect(contactImpulse).toBeGreaterThan(0);
      expect(maxPenetration).toBeLessThan(0.0025);
      expect(maxSpeedWhileHeld).toBeLessThan(0.15);
      expect(maxLateralWhileHeld).toBeLessThan(0.012);
      expect(firstOverlap).toBeNull();
    } finally {
      world.free();
    }
  },
  30000,
);

it("samples joint-jaw strokes against the empty fork hardware", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 960;
  try {
    const fork = new ForkLab(
      world,
      Math.PI / 60,
      new PlanarFrame(),
      COMPACT_FORK,
      false,
      true,
    );
    for (let i = 0; i < 120; i++) world.step();
    fork.jaws.close();
    let stage = 0;
    for (let step = 0; step < 4000; step++) {
      if (stage === 0 && fork.jaws.phase === "closed") {
        fork.jaws.lift();
        stage = 1;
      } else if (stage === 1 && fork.jaws.phase === "raised") {
        fork.jaws.lower();
        stage = 2;
      } else if (stage === 2 && fork.jaws.phase === "closed") {
        fork.jaws.open();
        stage = 3;
      } else if (stage === 3 && fork.jaws.phase === "open") break;
      fork.jaws.step(world.timestep, []);
      world.step();
      if (step % 4 === 0) {
        const overlaps: { jaw: number; other: number }[] = [];
        fork.jaws.colliders.forEach((jaw, index) => {
          world.forEachCollider((other) => {
            if (
              other.handle !== jaw.handle &&
              jaw.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              overlaps.push({ jaw: index, other: other.handle });
          });
        });
        if (process.env.FORK_TRACE && overlaps.length)
          process.stderr.write(
            JSON.stringify({
              step,
              stage,
              overlaps: overlaps.map((item) => {
                const other = world.getCollider(item.other);
                return {
                  ...item,
                  jawPosition: fork.jaws.colliders[item.jaw].translation(),
                  jawRotation: fork.jaws.colliders[item.jaw].rotation(),
                  position: other.translation(),
                  shape: other.shape.type,
                };
              }),
            }) + "\n",
          );
        expect(overlaps).toEqual([]);
      }
    }
    expect(stage).toBe(3);
    expect(fork.jaws.phase).toBe("open");
  } finally {
    world.free();
  }
}, 30000);

it("holds anchors and pad motors for an unrelated swept ball", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 960;
  try {
    const fork = new ForkLab(
      world,
      Math.PI / 60,
      new PlanarFrame(),
      COMPACT_FORK,
      false,
      true,
    );
    for (let i = 0; i < 240; i++) world.step();
    const swept = [
      {
        from: { x: -0.065, y: 0.02, z: 0.08 },
        to: { x: -0.065, y: 0.02, z: 0.025 },
        radius: 0.0135,
      },
    ];
    const initial = fork.jaws.colliders.map((jaw) => jaw.translation());
    fork.jaws.close();
    for (let i = 0; i < 60; i++) {
      expect(fork.jaws.step(world.timestep, swept)).toBe(true);
      world.step();
    }
    expect(fork.jaws.phase).toBe("closing");
    fork.jaws.colliders.forEach((jaw, index) => {
      const p = jaw.translation(),
        before = initial[index];
      expect(
        Math.hypot(p.x - before.x, p.y - before.y, p.z - before.z),
      ).toBeLessThan(0.0002);
    });
    for (let i = 0; i < 20; i++) {
      fork.jaws.step(world.timestep, []);
      world.step();
    }
    const moving = fork.jaws.colliders.map((jaw) => jaw.translation());
    for (let i = 0; i < 60; i++) {
      expect(fork.jaws.step(world.timestep, swept)).toBe(true);
      world.step();
    }
    fork.jaws.colliders.forEach((jaw, index) => {
      const p = jaw.translation(),
        before = moving[index];
      expect(
        Math.hypot(p.x - before.x, p.y - before.y, p.z - before.z),
      ).toBeLessThan(0.0002);
    });
    for (let i = 0; i < 400 && fork.jaws.phase !== "closed"; i++) {
      fork.jaws.step(world.timestep, []);
      world.step();
    }
    expect(fork.jaws.phase).toBe("closed");
  } finally {
    world.free();
  }
});

it("holds pad motors when the designated ball is moving too fast", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 960;
  try {
    const fork = new ForkLab(
      world,
      Math.PI / 60,
      new PlanarFrame(),
      COMPACT_FORK,
      false,
      true,
    );
    for (let i = 0; i < 240; i++) world.step();
    const before = fork.jaws.colliders.map((jaw) => jaw.translation());
    const fast = {
      from: { x: -0.065, y: 0.02, z: 0 },
      to: { x: -0.065, y: 0.02, z: 0.01 },
      radius: 0.0135,
    };
    fork.jaws.close();
    for (let i = 0; i < 60; i++) {
      expect(fork.jaws.step(world.timestep, [fast], fast)).toBe(true);
      world.step();
    }
    fork.jaws.colliders.forEach((jaw, index) => {
      const p = jaw.translation(),
        q = before[index];
      expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeLessThan(0.0002);
    });
  } finally {
    world.free();
  }
});

it("holds the pads as a fast physical designated ball approaches", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new JointCenteringJawsLab(world);
    const ball = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(-0.065, 0.045, 0.0085)
        .setLinvel(0.2, 0, 0)
        .setCanSleep(false),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(0.0135).setMass(0.08), ball);
    const before = jaws.colliders.map((jaw) => jaw.translation());
    jaws.close();
    for (let i = 0; i < 60; i++) {
      const p = ball.translation(),
        v = ball.linvel();
      const sweep = {
        from: p,
        to: {
          x: p.x + v.x * world.timestep,
          y: p.y + v.y * world.timestep,
          z: p.z + v.z * world.timestep,
        },
        radius: 0.0135,
      };
      expect(jaws.step(world.timestep, [sweep], sweep)).toBe(true);
      world.step();
    }
    jaws.colliders.forEach((jaw, index) => {
      const p = jaw.translation(),
        q = before[index];
      expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeLessThan(0.0002);
    });
  } finally {
    world.free();
  }
});

it("holds its target while an approaching physical ball contacts the pad", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new JointCenteringJawsLab(world);
    const ball = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(-0.085, 0.05, 0.0406)
        .setLinvel(0, 0, -0.2)
        .setCanSleep(false),
    );
    const sphere = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      ball,
    );
    jaws.close();
    const before = jaws.pads[1].translation().z;
    let contacted = false;
    for (let i = 0; i < 30; i++) {
      const p = ball.translation(),
        v = ball.linvel();
      const sweep = {
        from: p,
        to: {
          x: p.x + v.x * world.timestep,
          y: p.y + v.y * world.timestep,
          z: p.z + v.z * world.timestep,
        },
        radius: 0.0135,
      };
      expect(jaws.step(world.timestep, [sweep], sweep)).toBe(true);
      world.step();
      if (jaws.colliders[1].contactCollider(sphere, 0.0002)) contacted = true;
    }
    expect(contacted).toBe(true);
    expect(Math.abs(jaws.pads[1].translation().z - before)).toBeLessThan(0.003);
  } finally {
    world.free();
  }
});

it("holds the independent pad motors after the controller faults", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const fork = new ForkLab(
      world,
      0,
      new PlanarFrame(),
      COMPACT_FORK,
      false,
      true,
    );
    const controller = new ForkController(fork);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(-0.065, 0.02, 0),
    );
    const ball = { id: "target", body };
    controller.begin(ball, 1);
    controller.beforeStep(world.timestep, 0, [ball]);
    world.step();
    controller.afterStep([ball]);
    controller.beforeStep(world.timestep, 0, []);
    expect(controller.phase).toBe("fault");
    const before = fork.jaws.colliders.map((jaw) => jaw.translation());
    for (let i = 0; i < 60; i++) world.step();
    fork.jaws.colliders.forEach((jaw, index) => {
      const p = jaw.translation(),
        q = before[index];
      expect(Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z)).toBeLessThan(0.0002);
    });
  } finally {
    world.free();
  }
});

it("rejects repeated simulation time within the same tick", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const fork = new ForkLab(world),
      controller = new ForkController(fork);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(-0.065, 0.02, 0),
    );
    const ball = { id: "target", body };
    controller.begin(ball, 1);
    for (let i = 0; i < 2; i++) {
      controller.beforeStep(world.timestep, 0, [ball]);
      world.step();
      controller.afterStep([ball]);
    }
    expect(() => controller.beforeStep(world.timestep, 0, [ball])).toThrow(
      RangeError,
    );
    expect(controller.phase).toBe("fault");
  } finally {
    world.free();
  }
});

it("rejects a declared step that differs from Rapier's timestep", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 240;
  try {
    const fork = new ForkLab(world),
      controller = new ForkController(fork);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(-0.065, 0.02, 0),
    );
    const ball = { id: "target", body };
    controller.begin(ball, 1);
    expect(() => controller.beforeStep(1 / 960, 0, [ball])).toThrow(RangeError);
    expect(controller.phase).toBe("fault");
  } finally {
    world.free();
  }
});

it("retains its hold target under a sustained pad load", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new JointCenteringJawsLab(world);
    jaws.close();
    const sweep = {
      from: { x: -0.09, y: 0.05, z: 0.03 },
      to: { x: -0.09, y: 0.05, z: 0.03 },
      radius: 0.0135,
    };
    expect(jaws.step(world.timestep, [sweep])).toBe(true);
    const pad = jaws.pads[1];
    const before = pad.translation().z;
    pad.addForce({ x: 0, y: 0, z: -0.3 }, true);
    for (let i = 0; i < 480; i++) {
      expect(jaws.step(world.timestep, [sweep])).toBe(true);
      world.step();
    }
    expect(Math.abs(pad.translation().z - before)).toBeLessThan(0.0002);
  } finally {
    world.free();
  }
});

it("retains the hold target when a slow designated ball blocks closure", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new JointCenteringJawsLab(world);
    jaws.close();
    const sweep = {
      from: { x: -0.09, y: 0.05, z: 0 },
      to: { x: -0.09, y: 0.05, z: 0 },
      radius: 0.0135,
    };
    expect(jaws.step(world.timestep, [sweep], sweep)).toBe(true);
    const pad = jaws.pads[1];
    const before = pad.translation().z;
    pad.addForce({ x: 0, y: 0, z: -0.3 }, true);
    for (let i = 0; i < 480; i++) {
      expect(jaws.step(world.timestep, [sweep], sweep)).toBe(true);
      world.step();
    }
    expect(Math.abs(pad.translation().z - before)).toBeLessThan(0.0002);
  } finally {
    world.free();
  }
});

it("stops lifting before a fixed obstruction intersects the pad", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new JointCenteringJawsLab(world);
    const obstacle = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.05, 0.005, 0.006).setTranslation(
        -0.085,
        0.115,
        0.017,
      ),
    );
    jaws.close();
    for (let i = 0; i < 500 && jaws.phase !== "closed"; i++) {
      jaws.step(world.timestep, []);
      world.step();
    }
    expect(jaws.phase).toBe("closed");
    jaws.lift();
    let blocked = false;
    let blockedSteps = 0;
    let worstPenetration = 0;
    for (let i = 0; i < 1000; i++) {
      const stopped = jaws.step(world.timestep, []);
      blocked ||= stopped;
      if (blocked) {
        expect(stopped).toBe(true);
        blockedSteps++;
      }
      world.step();
      for (const pad of jaws.colliders) {
        const contact = pad.contactCollider(obstacle, 0);
        if (contact)
          worstPenetration = Math.max(worstPenetration, -contact.distance);
      }
      if (blockedSteps === 60) break;
    }
    expect(blocked).toBe(true);
    expect(blockedSteps).toBe(60);
    expect(jaws.phase).toBe("lifting");
    expect(worstPenetration).toBeLessThan(0.0001);
  } finally {
    world.free();
  }
});

it("holds the motor before unloading into a fixed obstruction", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new JointCenteringJawsLab(world);
    jaws.close();
    for (let i = 0; i < 500 && jaws.phase !== "closed"; i++) {
      jaws.step(world.timestep, []);
      world.step();
    }
    expect(jaws.phase).toBe("closed");
    const obstacle = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.02, 0.02, 0.00025).setTranslation(
        -0.086,
        0.05,
        0.0185,
      ),
    );
    jaws.lift();
    let maxPenetration = 0;
    for (let i = 0; i < 60; i++) {
      expect(jaws.step(world.timestep, [])).toBe(true);
      world.step();
      for (const pad of jaws.colliders) {
        const contact = pad.contactCollider(obstacle, 0);
        if (contact)
          maxPenetration = Math.max(maxPenetration, -contact.distance);
      }
    }
    expect(jaws.phase).toBe("unloading");
    expect(maxPenetration).toBeLessThan(0.0001);
  } finally {
    world.free();
  }
});

it("detects a fixed obstacle in the pad's existing motion", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const jaws = new JointCenteringJawsLab(world);
    const obstacle = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.035, 0.04, 0.0002).setTranslation(
        -0.086,
        0.05,
        0.0225,
      ),
    );
    jaws.pads[1].setLinvel({ x: 0, y: 0, z: -0.5 }, true);
    expect(jaws.step(world.timestep, [])).toBe(true);
    world.step();
    const contact = jaws.colliders[1].contactCollider(obstacle, 0.001);
    expect(contact).not.toBeNull();
    // The force-limited pad can coast after detection; this does not prove the
    // 0.1 mm cast margin or safe stopping at arbitrary approach speeds.
    expect(contact!.distance).toBeGreaterThan(-0.0001);
  } finally {
    world.free();
  }
});
