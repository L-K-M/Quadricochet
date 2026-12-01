import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";
import { PlanarFrame } from "../src/physics/planar-frame";

beforeAll(async () => {
  await RAPIER.init();
});
describe("placed fork", () => {
  it("reflects the divider's initial physical pose across both table axes", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    try {
      const yaw = (5 * Math.PI) / 6;
      const cases = [
        { x: -0.7, z: -0.4, yaw, reflected: false, sx: 1, sz: 1 },
        { x: 0.7, z: -0.4, yaw: Math.PI - yaw, reflected: true, sx: -1, sz: 1 },
        {
          x: 0.7,
          z: 0.4,
          yaw: yaw - Math.PI,
          reflected: false,
          sx: -1,
          sz: -1,
        },
        { x: -0.7, z: 0.4, yaw: -yaw, reflected: true, sx: 1, sz: -1 },
      ];
      const poses = cases.map((item) => {
        const fork = new ForkLab(
          world,
          Math.PI / 60,
          new PlanarFrame({ x: item.x, y: 0.25, z: item.z }, item.yaw),
          undefined,
          item.reflected,
        );
        const position = fork.divider.body.translation();
        const q = fork.divider.body.rotation();
        const axis = new THREE.Vector3(1, 0, 0).applyQuaternion(
          new THREE.Quaternion(q.x, q.y, q.z, q.w),
        );
        return { position, axis };
      });
      for (let index = 1; index < poses.length; index++) {
        expect(poses[index].position.x).toBeCloseTo(
          poses[0].position.x * cases[index].sx,
          6,
        );
        expect(poses[index].position.y).toBeCloseTo(poses[0].position.y, 6);
        expect(poses[index].position.z).toBeCloseTo(
          poses[0].position.z * cases[index].sz,
          6,
        );
        expect(poses[index].axis.x).toBeCloseTo(
          poses[0].axis.x * cases[index].sx,
          6,
        );
        expect(poses[index].axis.y).toBeCloseTo(poses[0].axis.y, 6);
        expect(poses[index].axis.z).toBeCloseTo(
          poses[0].axis.z * cases[index].sz,
          6,
        );
      }
    } finally {
      world.free();
    }
  });
  it.each([
    [-1, -1, 0],
    [1, -1, Math.PI],
    [1, 1, Math.PI],
    [-1, 1, 0],
  ] as const)(
    "places the inlet outward and the fork exits inward for signs %s,%s",
    (sx, sz, yaw) => {
      const frame = new PlanarFrame(
        { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
        yaw,
      );
      const inlet = frame.toWorld({
        x: -0.45,
        y: Math.tan(Math.PI / 60) * 0.45,
        z: 0,
      });
      const outlet = frame.toWorld({
        x: 0.25,
        y: -Math.tan(Math.PI / 60) * 0.25,
        z: 0,
      });
      expect(inlet.x).toBeCloseTo(sx * 1.15, 6);
      expect(inlet.y).toBeCloseTo(0.28358, 4);
      expect(outlet.x).toBeCloseTo(sx * 0.45, 6);
      expect(outlet.y).toBeCloseTo(0.2469, 4);
    },
  );
  it.each([
    [0.7, -1, false, false],
    [-1.3, 1, false, false],
    [Math.PI, -1, false, false],
    [0.7, -1, true, false],
    [0.7, 1, true, false],
    [0.7, -1, true, true],
    [0.7, 1, true, true],
  ] as const)(
    "routes in frame %s to branch %s with reflected divider %s, compact %s",
    (yaw, side, reflected, compact) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const frame = new PlanarFrame({ x: 0.37, y: 0.12, z: -0.29 }, yaw);
        const lab = new ForkLab(
          world,
          Math.PI / 60,
          frame,
          compact ? COMPACT_FORK : undefined,
          reflected,
        );
        const position = frame.toWorld({
          x: -0.11,
          y: lab.floorHeight(-0.11) + 0.01352,
          z: 0.01,
        });
        const velocity = frame.vectorToWorld({
          x: 4,
          y: -Math.tan(lab.slope) * 4,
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
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.02),
          body,
        );
        for (let i = 0; i < 2400; i++) world.step();
        const controller = new ForkController(lab),
          ball = { id: "target", body };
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
        }
        expect(controller.fault).toBeNull();
        expect(controller.phase).toBe("done");
        expect(contact).toBe(true);
        expect(controller.exit!.z * side).toBeGreaterThan(0.016);
      } finally {
        world.free();
      }
    },
    30000,
  );
  it("retains a fast following ball behind the rotated physical stop", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const frame = new PlanarFrame({ x: -0.3, y: 0.15, z: 0.22 }, 1.1);
      const lab = new ForkLab(world, Math.PI / 60, frame);
      const makeBall = (id: string, x: number, speed: number) => {
        const p = frame.toWorld({ x, y: lab.floorHeight(x) + 0.01352, z: 0 });
        const v = frame.vectorToWorld({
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
      const target = makeBall("target", -0.07, 0),
        follower = makeBall("follower", -0.26, 12);
      const controller = new ForkController(lab),
        balls = [target, follower];
      controller.begin(target, 1);
      let furthest = -Infinity;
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
      expect(furthest).toBeLessThan(-0.16);
    } finally {
      world.free();
    }
  }, 30000);
});
