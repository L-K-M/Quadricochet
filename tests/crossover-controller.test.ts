import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";

beforeAll(async () => {
  await RAPIER.init();
});
describe("physical crossover controller", () => {
  it.each([
    { name: "wrong pocket", x: 0.16845, z: -0.112, vx: 0 },
    { name: "moving ball", x: -0.16845, z: -0.112, vx: 0.2 },
  ])("rejects a request for a $name before moving hardware", ({ x, z, vx }) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world);
      const controller = new CrossoverController(lab);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(x, 0.235, z)
          .setLinvel(vx, 0, 0),
      );
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: 1,
        ballId: "target",
      });
      controller.beforeStep(world.timestep, 0, [{ id: "target", body }]);
      expect(controller.fault).toBe(
        "Reserved ball is not settled in its inlet pocket",
      );
      expect(lab.inlets.every((gate) => gate.openness < 1e-5)).toBe(true);
      expect(lab.outlets.every((gate) => gate.openness < 1e-5)).toBe(true);
    } finally {
      world.free();
    }
  });
  it("does not credit an outlet crossing without the reserved ball entering and crossing the deck", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world);
      const controller = new CrossoverController(lab);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.16845, 0.235, -0.112)
          .setCanSleep(false),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      const ball = { id: "target", body };
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: 1,
        ballId: ball.id,
      });
      let tick = 0;
      for (
        ;
        tick < 2000 && controller.phase !== "passing" && !controller.fault;
        tick++
      ) {
        controller.beforeStep(world.timestep, tick, [ball]);
        world.step();
        controller.afterStep([ball]);
      }
      expect(controller.phase).toBe("passing");
      // Diagnostic injection represents a stale or misidentified body at the outlet.
      body.setTranslation({ x: 0.285, y: 0.21, z: 0.33 }, true);
      body.setLinvel({ x: 4, y: 0, z: 0 }, true);
      controller.beforeStep(world.timestep, tick, [ball]);
      world.step();
      controller.afterStep([ball]);
      expect(controller.fault).toBe(
        "Crossover exit lacked ordered inlet and center crossings",
      );
      expect(controller.exits).toEqual([]);
      expect(controller.junction.occupant?.ballId).toBe(ball.id);
    } finally {
      world.free();
    }
  });
  it("does not fault on a diagonal sweep that misses the deck in time", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world),
        controller = new CrossoverController(lab);
      const target = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.168, 0.235, -0.112),
      );
      const near = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.17, 0.208, 0)
          .setLinvel(4.8, -3.84, 0),
      );
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: 1,
        ballId: "target",
      });
      controller.beforeStep(world.timestep, 0, [
        { id: "target", body: target },
        { id: "near", body: near },
      ]);
      world.step();
      controller.afterStep([
        { id: "target", body: target },
        { id: "near", body: near },
      ]);
      expect(controller.fault).toBeNull();
    } finally {
      world.free();
    }
  });
  it("checks realized intrusion before committing a simultaneous physical exit", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world),
        controller = new CrossoverController(lab);
      const start = new THREE.Vector3(-0.3, 0.25, -0.26),
        end = new THREE.Vector3(-0.15, 0.22, -0.11);
      const direction = end.clone().sub(start).normalize(),
        normal = new THREE.Vector3(0, 1, 0)
          .addScaledVector(direction, -direction.y)
          .normalize();
      const p = start
        .addScaledVector(direction, 0.045)
        .addScaledVector(normal, 0.014);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
        body,
      );
      for (let i = 0; i < 480; i++) world.step();
      const target = { id: "target", body };
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: 1,
        ballId: target.id,
      });
      let injected = false;
      for (let step = 0; step < 5000 && !controller.fault; step++) {
        const position = body.translation(),
          velocity = body.linvel();
        const crosses =
          controller.phase === "passing" &&
          position.x < 0.29 &&
          position.x + velocity.x * world.timestep >= 0.29;
        const balls = [target];
        if (crosses) {
          const intruder = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0.42851, 0),
          );
          world.createCollider(
            RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
            intruder,
          );
          balls.push({ id: "intruder", body: intruder });
          injected = true;
        }
        controller.beforeStep(world.timestep, Math.floor(step / 2), balls);
        world.step();
        controller.afterStep(balls);
        if (injected) {
          expect(body.translation().x).toBeGreaterThanOrEqual(0.29);
          break;
        }
      }
      expect(injected).toBe(true);
      expect(controller.fault).toBe(
        "Unexpected ball entered crossover envelope",
      );
      expect(controller.exits).toEqual([]);
      expect(controller.junction.occupant?.ballId).toBe("target");
    } finally {
      world.free();
    }
  }, 30000);
  it("counts a newly unblocked moving gate as progress before the reservation deadline", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world),
        controller = new CrossoverController(lab);
      const targetBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.16845, 0.235, -0.112),
      );
      const blockerBody = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(0.166, 0.297, 0.19),
      );
      world.createCollider(RAPIER.ColliderDesc.ball(0.0135), targetBody);
      world.createCollider(RAPIER.ColliderDesc.ball(0.0135), blockerBody);
      const target = { id: "target", body: targetBody },
        blocker = { id: "blocker", body: blockerBody };
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: 1,
        ballId: target.id,
      });
      for (let step = 0; step < 1050; step++) {
        if (step === 950) world.removeRigidBody(blockerBody);
        const balls = step < 950 ? [target, blocker] : [target];
        controller.beforeStep(world.timestep, Math.floor(step / 2), balls);
        world.step();
        controller.afterStep(balls);
      }
      expect(controller.fault).toBeNull();
      expect(controller.aborted).toEqual([]);
      expect(lab.outlets[2].openness).toBeGreaterThan(0.99);
    } finally {
      world.free();
    }
  });
  it("stops immediately when another ball enters the protected deck envelope", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world),
        controller = new CrossoverController(lab);
      const target = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(-0.168, 0.235, -0.112),
      );
      const intruder = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(0, 0.234, 0),
      );
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: 1,
        ballId: "target",
      });
      controller.beforeStep(world.timestep, 0, [
        { id: "target", body: target },
        { id: "intruder", body: intruder },
      ]);
      expect(controller.fault).toBe(
        "Unexpected ball entered crossover envelope",
      );
      expect(controller.exits).toEqual([]);
    } finally {
      world.free();
    }
  });
  it("freezes queued hardware if a reserved ball is missing", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world),
        controller = new CrossoverController(lab);
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: 1,
        ballId: "missing",
      });
      const guides = lab.guidePositions(),
        gate = lab.outlets[2].body.translation();
      controller.beforeStep(world.timestep, 0, []);
      expect(controller.fault).toBe("Reserved ball is missing");
      world.step();
      expect(lab.guidePositions()).toEqual(guides);
      expect(lab.outlets[2].body.translation()).toEqual(gate);
    } finally {
      world.free();
    }
  });
  it("aborts a blocked pre-commit reservation without moving either ball", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world),
        controller = new CrossoverController(lab);
      const pusher = lab.pocketPushers[0].body.translation();
      const makeBall = (id: string, x: number, y: number, z: number) => {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z),
        );
        world.createCollider(RAPIER.ColliderDesc.ball(0.0135), body);
        return { id, body };
      };
      const balls = [
        makeBall("target", -0.16845, 0.235, -0.112),
        makeBall("blocker", pusher.x, 0.3, pusher.z),
      ];
      const initial = balls.map((ball) => ball.body.translation());
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: 1,
        ballId: "target",
      });
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: 2,
        ballId: "next",
      });
      let stoppedAt = -1;
      for (
        let step = 0;
        step < 8000 && !controller.fault && controller.aborted.length === 0;
        step++
      ) {
        controller.beforeStep(world.timestep, Math.floor(step / 2), balls);
        world.step();
        controller.afterStep(balls);
        if (controller.aborted.length) stoppedAt = Math.floor(step / 2);
      }
      expect(controller.fault).toBeNull();
      expect(controller.aborted).toEqual(["target"]);
      expect(stoppedAt).toBeGreaterThanOrEqual(480);
      expect(stoppedAt).toBeLessThan(800);
      expect(controller.exits).toEqual([]);
      expect(balls.map((ball) => ball.body.translation())).toEqual(initial);
      expect(controller.junction.occupant).toBeNull();
      expect(controller.junction.allocate()?.ballId).toBe("next");
    } finally {
      world.free();
    }
  }, 30000);
  it("serializes four tied requests until each ball physically crosses its outlet", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world),
        controller = new CrossoverController(lab);
      const balls = lab.entrances.map((entry, index) => {
        const sx = index === 0 || index === 3 ? -1 : 1,
          sz = index < 2 ? -1 : 1;
        const mouth = new THREE.Vector3(sx * 0.15, 0.22, sz * 0.11);
        const start = new THREE.Vector3(entry.x, entry.y, entry.z),
          direction = mouth.clone().sub(start).normalize();
        const normal = new THREE.Vector3(0, 1, 0)
          .addScaledVector(direction, -direction.y)
          .normalize();
        const position = start
          .addScaledVector(direction, 0.045)
          .addScaledVector(normal, 0.014);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(position.x, position.y, position.z)
            .setCcdEnabled(true)
            .setCanSleep(false),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
          body,
        );
        return { id: `b${index + 1}`, body, collider };
      });
      for (let i = 0; i < 480; i++) world.step();
      for (const player of [1, 2, 3, 4] as const)
        controller.request({
          tick: 0,
          microstep: 0,
          hitFraction: 0,
          player,
          ballId: balls[player - 1].id,
        });
      const contacts = new Set<string>();
      for (
        let step = 0;
        step < 12000 &&
        (controller.exits.length < 4 || controller.phase !== "idle") &&
        !controller.fault;
        step++
      ) {
        const nearby = balls.filter(
          (ball) => !controller.exits.includes(ball.id),
        );
        controller.beforeStep(world.timestep, Math.floor(step / 2), nearby);
        world.step();
        controller.afterStep(nearby);
        for (let i = 0; i < 4; i++) {
          const pusher = lab.pocketPushers[i].collider,
            gate = lab.inlets[i].collider;
          expect(
            pusher.intersectsShape(
              gate.shape,
              gate.translation(),
              gate.rotation(),
            ),
          ).toBe(false);
        }
        balls.forEach((ball, i) => {
          if (lab.pocketPushers[i].phase === "driving")
            world.contactPair(
              lab.pocketPushers[i].collider,
              ball.collider,
              (m) => {
                if (m.numSolverContacts()) contacts.add(ball.id);
              },
            );
        });
        const occupants = balls.filter(({ body }) => {
          const p = body.translation();
          return (
            Math.abs(p.x) < 0.1635 &&
            Math.abs(p.z) < 0.2335 &&
            p.y > 0.2065 &&
            p.y < 0.2835
          );
        });
        expect(occupants.length).toBeLessThanOrEqual(1);
      }
      expect(controller.fault).toBeNull();
      expect(controller.exits).toEqual(["b1", "b2", "b3", "b4"]);
      expect(controller.allocations.map((entry) => entry.tiePriority)).toEqual([
        1, 2, 3, 4,
      ]);
      expect(controller.phase).toBe("idle");
      expect(controller.junction.occupant).toBeNull();
      expect(
        lab.pocketPushers.every((pusher) => pusher.phase === "parked"),
      ).toBe(true);
      expect([...contacts].sort()).toEqual(["b1", "b2", "b3", "b4"]);
    } finally {
      world.free();
    }
  }, 30000);
});
