import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { Junction } from "../src/mechanisms/junction";

beforeAll(async () => {
  await RAPIER.init();
});

describe("shared crossover experiment", () => {
  it.each([1, 2, 3, 4] as const)(
    "contains 12 m/s side impacts at seat %s's former pusher slot",
    (player) => {
      for (const [side, height] of [-1, 1].flatMap((side) =>
        [0, 0.02, 0.04, 0.06].map((height) => [side, height]),
      )) {
        const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
        world.timestep = 1 / 480;
        try {
          const crossover = new CrossoverLab(world);
          const sx = player === 1 || player === 4 ? -1 : 1,
            sz = player <= 2 ? -1 : 1;
          const start = new THREE.Vector3(sx * 0.3, 0.25, sz * 0.26);
          const end = new THREE.Vector3(sx * 0.15, 0.22, sz * 0.11);
          const direction = end.clone().sub(start).normalize();
          const normal = new THREE.Vector3(0, 1, 0)
            .addScaledVector(direction, -direction.y)
            .normalize();
          const lateral = new THREE.Vector3()
            .crossVectors(direction, normal)
            .normalize();
          const center = end
            .clone()
            .addScaledVector(direction, -0.05)
            .addScaledVector(normal, 0.0136);
          center.y += height;
          const velocity = lateral.clone().multiplyScalar(12 * side);
          const ball = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(center.x, center.y, center.z)
              .setLinvel(velocity.x, velocity.y, velocity.z)
              .setCcdEnabled(true),
          );
          world.createCollider(
            RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.2),
            ball,
          );
          let maxOffset = 0;
          for (let i = 0; i < 30; i++) {
            world.step();
            const q = ball.translation();
            maxOffset = Math.max(
              maxOffset,
              Math.abs(
                new THREE.Vector3(q.x, q.y, q.z).sub(center).dot(lateral),
              ),
            );
          }
          const p = ball.translation();
          const offset = new THREE.Vector3(p.x, p.y, p.z)
            .sub(center)
            .dot(lateral);
          expect(Math.abs(offset)).toBeLessThan(0.04);
          expect(maxOffset).toBeLessThan(0.04);
          expect(p.y).toBeGreaterThan(0.2);
          expect(crossover.pocketPushers).toHaveLength(4);
        } finally {
          world.free();
        }
      }
    },
  );
  it("keeps each raised pusher clear of hardware throughout its stroke", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const crossover = new CrossoverLab(world);
      for (const gate of [...crossover.inlets, ...crossover.outlets])
        gate.requestOpen(true);
      for (let i = 0; i < 60; i++) {
        for (const gate of [...crossover.inlets, ...crossover.outlets])
          gate.step(world.timestep, []);
        world.step();
      }
      for (let route = 0; route < 4; route++) {
        crossover.selectGuide(route);
        for (let i = 0; i < 160; i++) {
          crossover.stepGuide(world.timestep, []);
          world.step();
        }
        const pusher = crossover.pocketPushers[route];
        pusher.stage();
        for (let i = 0; i < 500; i++) {
          if (pusher.phase === "staged") pusher.drive();
          pusher.step(world.timestep, []);
          world.step();
          const overlaps: number[] = [];
          world.forEachCollider((other) => {
            if (
              other.handle !== pusher.collider.handle &&
              pusher.collider.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              overlaps.push(other.handle);
          });
          if (overlaps.length && process.env.CROSSOVER_TRACE)
            console.log({
              route,
              phase: pusher.phase,
              plate: pusher.collider.translation(),
              overlaps: overlaps.map((handle) =>
                world.getCollider(handle).translation(),
              ),
            });
          expect(overlaps).toEqual([]);
          if (pusher.phase === "parked") break;
        }
        expect(pusher.phase).toBe("parked");
      }
    } finally {
      world.free();
    }
  });
  it("keeps moving stop gates clear of fixed and neighboring hardware", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const crossover = new CrossoverLab(world);
      const gates = [...crossover.inlets, ...crossover.outlets];
      for (const open of [true, false]) {
        for (const gate of gates) gate.requestOpen(open);
        for (let step = 0; step < 60; step++) {
          for (const gate of gates) gate.step(world.timestep, []);
          world.step();
          for (const gate of gates) {
            const overlaps: number[] = [];
            world.forEachCollider((other) => {
              if (
                other.handle !== gate.collider.handle &&
                gate.collider.intersectsShape(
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
      }
    } finally {
      world.free();
    }
  });
  it.each([-0.19, -0.11, 0.11, 0.19])(
    "keeps the ground underpass clear at z=%s while every gate moves",
    (z) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const crossover = new CrossoverLab(world);
        const gates = [...crossover.inlets, ...crossover.outlets];
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(1, 0.005, 1)
            .setTranslation(0, 0.112, 0)
            .setFriction(0),
        );
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(-0.19, 0.1305, z)
            .setLinvel(0.5, 0, 0)
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0),
          ball,
        );
        const sampled: number[] = [];
        let previousX = ball.translation().x;
        for (let i = 0; i < 600; i++) {
          if (i === 0 || i === 288)
            for (const gate of gates) gate.requestOpen(i === 0);
          for (const gate of gates) gate.step(world.timestep, []);
          world.step();
          const x = ball.translation().x;
          for (const boundary of [-0.15, 0.15]) {
            if (previousX < boundary && x >= boundary) {
              const player = boundary < 0 ? (z < 0 ? 1 : 4) : z < 0 ? 2 : 3;
              const gate = gates[player - 1 + (Math.abs(z) > 0.15 ? 4 : 0)];
              sampled.push(gate.openness);
            }
          }
          previousX = x;
        }
        expect(ball.translation().x).toBeGreaterThan(0.31);
        expect(ball.linvel().x).toBeCloseTo(0.5, 4);
        expect(sampled).toHaveLength(2);
        for (const openness of sampled) {
          expect(openness).toBeGreaterThan(0.05);
          expect(openness).toBeLessThan(0.95);
        }
      } finally {
        world.free();
      }
    },
  );
  it("keeps the lifting guides clear of every other collider throughout route changes", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const crossover = new CrossoverLab(world);
      for (const gate of [...crossover.inlets, ...crossover.outlets])
        gate.requestOpen(true);
      for (let i = 0; i < 60; i++) {
        for (const gate of [...crossover.inlets, ...crossover.outlets])
          gate.step(world.timestep, []);
        world.step();
      }
      // Include every ordered pair, not just adjacent routes.
      for (const route of Array.from({ length: 16 }, (_, i) => [
        Math.floor(i / 4),
        i % 4,
      ]).flat()) {
        crossover.selectGuide(route);
        for (let step = 0; step < 160; step++) {
          crossover.stepGuide(world.timestep, []);
          world.step();
          for (const guide of crossover.guideColliders()) {
            const position = guide.translation(),
              rotation = guide.rotation();
            const q = new THREE.Quaternion(
              rotation.x,
              rotation.y,
              rotation.z,
              rotation.w,
            );
            for (const x of [-0.14, 0.14])
              for (const z of [-0.003, 0.003]) {
                const corner = new THREE.Vector3(x, 0, z)
                  .applyQuaternion(q)
                  .add(new THREE.Vector3(position.x, position.y, position.z));
                expect(Math.abs(corner.x)).toBeLessThan(0.15);
                expect(Math.abs(corner.z)).toBeLessThan(0.22);
              }
            expect(position.y - 0.025).toBeGreaterThanOrEqual(0.22049);
            const overlaps: number[] = [];
            world.forEachCollider((other) => {
              if (
                other.handle !== guide.handle &&
                guide.intersectsShape(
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
        expect(crossover.guideReady).toBe(true);
      }
    } finally {
      world.free();
    }
  });
  it("freezes an already moving guide on ball entry and rejects a skipped waypoint", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const crossover = new CrossoverLab(world);
      const sweep = [
        {
          from: { x: -0.2, y: 0.234, z: 0 },
          to: { x: 0.2, y: 0.234, z: 0 },
          radius: 0.0135,
        },
      ];
      const poses = () =>
        crossover
          .guideColliders()
          .map((c) => ({ p: c.translation(), q: c.rotation() }));
      const expectPoseClose = (before: ReturnType<typeof poses>) => {
        poses().forEach((pose, index) => {
          for (const axis of ["x", "y", "z"] as const)
            expect(pose.p[axis]).toBeCloseTo(before[index].p[axis], 6);
          for (const axis of ["x", "y", "z", "w"] as const)
            expect(pose.q[axis]).toBeCloseTo(before[index].q[axis], 6);
        });
      };
      crossover.selectGuide(1);
      for (const count of [20, 40]) {
        for (let i = 0; i < count; i++) {
          crossover.stepGuide(world.timestep, []);
          world.step();
        }
        const before = poses();
        crossover.stepGuide(world.timestep, []);
        expect(() => crossover.stepGuide(0.2, [])).toThrow("Invalid timestep");
        world.step();
        expectPoseClose(before);
        for (let i = 0; i < 5; i++) {
          expect(crossover.stepGuide(world.timestep, sweep)).toBe(true);
          world.step();
        }
        expectPoseClose(before);
      }
      for (let i = 0; i < 160; i++) {
        crossover.stepGuide(world.timestep, []);
        world.step();
      }
      expect(crossover.guideReady).toBe(true);
    } finally {
      world.free();
    }
  });
  it.each([
    [{ x: 0.16349, y: 0.234, z: 0 }, true],
    [{ x: 0.16351, y: 0.234, z: 0 }, false],
    [{ x: 0, y: 0.20651, z: 0 }, true],
    [{ x: 0, y: 0.20649, z: 0 }, false],
    [{ x: 0, y: 0.234, z: 0.23349 }, true],
    [{ x: 0, y: 0.234, z: 0.23351 }, false],
  ] as const)("checks the guide envelope boundary at %o", (point, blocked) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const crossover = new CrossoverLab(world);
      crossover.selectGuide(1);
      expect(
        crossover.stepGuide(world.timestep, [
          { from: point, to: point, radius: 0.0135 },
        ]),
      ).toBe(blocked);
    } finally {
      world.free();
    }
  });
  it("does not move guides while a ball sweeps through the deck", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const crossover = new CrossoverLab(world);
      crossover.selectGuide(1);
      const sweep = [
        {
          from: { x: -0.2, y: 0.234, z: 0 },
          to: { x: 0.2, y: 0.234, z: 0 },
          radius: 0.0135,
        },
      ];
      const initial = crossover.guidePositions();
      expect(crossover.stepGuide(world.timestep, [])).toBe(false);
      expect(crossover.stepGuide(world.timestep, sweep)).toBe(true);
      world.step();
      expect(crossover.guidePositions()).toEqual(initial);
      for (let i = 0; i < 120; i++) {
        expect(crossover.stepGuide(world.timestep, sweep)).toBe(true);
        world.step();
      }
      expect(crossover.guideReady).toBe(false);
      for (let i = 0; i < 160; i++) {
        crossover.stepGuide(world.timestep, []);
        world.step();
      }
      expect(crossover.guideReady).toBe(true);
    } finally {
      world.free();
    }
  });
  it("moves its above-deck guides while a physical ground ball passes underneath", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const crossover = new CrossoverLab(world);
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-0.2, 0.1305, 0)
          .setLinvel(0.5, 0, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      crossover.selectGuide(1);
      for (let i = 0; i < 200; i++) {
        const from = ball.translation(),
          v = ball.linvel();
        expect(
          crossover.stepGuide(world.timestep, [
            {
              from,
              to: { x: from.x + v.x * world.timestep, y: from.y, z: from.z },
              radius: 0.0135,
            },
          ]),
        ).toBe(false);
        world.step();
      }
      expect(crossover.guideReady).toBe(true);
      expect(ball.translation().x).toBeGreaterThan(0);
      expect(ball.linvel().x).toBeCloseTo(0.5);
    } finally {
      world.free();
    }
  });
  it("meters four balls through a single equal-height deck with physical pushers", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const crossover = new CrossoverLab(world);
      const balls = crossover.entrances.map((entry, index) => {
        const sx = index === 0 || index === 3 ? -1 : 1,
          sz = index < 2 ? -1 : 1;
        const mouth = new THREE.Vector3(sx * 0.15, 0.22, sz * 0.11);
        const from = new THREE.Vector3(entry.x, entry.y, entry.z),
          direction = mouth.clone().sub(from).normalize();
        const normal = new THREE.Vector3(0, 1, 0)
          .addScaledVector(direction, -direction.y)
          .normalize();
        const p = from
          .addScaledVector(direction, 0.045)
          .addScaledVector(normal, 0.014);
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(p.x, p.y, p.z)
            .setCcdEnabled(true)
            .setCanSleep(false),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
          body,
        );
        return { id: `b${index + 1}`, body, collider };
      });
      const junction = new Junction();
      for (const player of [1, 2, 3, 4] as const)
        junction.request({
          tick: 0,
          microstep: 0,
          hitFraction: 0,
          player,
          ballId: balls[player - 1].id,
        });
      const first = junction.allocate();
      expect(first).not.toBeNull();
      let current = first!.player - 1,
        completed = 0,
        phase: "prepare" | "stage" | "passing" | "close" = "prepare";
      let assisted = false;
      let pusherContact = false;
      const exited: number[] = [];
      const exitSpeeds: number[] = [];
      const clearedOutlet = [false, false, false, false];
      const outletSpeeds = [0, 0, 0, 0];
      let previous = balls.map(({ body }) => body.translation());
      const sampleOutlets = () => {
        balls.forEach(({ body }, index) => {
          const p = body.translation(),
            outputIndex = (index + 2) % 4;
          const xSide = outputIndex === 0 || outputIndex === 3 ? -1 : 1,
            zSide = outputIndex < 2 ? -1 : 1;
          const before = previous[index],
            from = before.x * xSide,
            to = p.x * xSide;
          if (!clearedOutlet[index] && from < 0.29 && to >= 0.29) {
            const fraction = (0.29 - from) / (to - from);
            const z = (before.z + (p.z - before.z) * fraction) * zSide;
            const y = before.y + (p.y - before.y) * fraction;
            // The ball's center must cross within the physical trough at its elevation.
            expect(Math.abs(z - 0.33)).toBeLessThan(0.017);
            expect(y).toBeGreaterThan(0.19);
            expect(y).toBeLessThan(0.23);
            const v = body.linvel();
            expect(v.x * xSide).toBeGreaterThan(0);
            clearedOutlet[index] = true;
            outletSpeeds[index] = Math.hypot(v.x, v.y, v.z);
          }
          previous[index] = p;
        });
      };
      // Let all four balls settle against closed stops before allocating.
      for (let i = 0; i < 480; i++) world.step();
      previous = balls.map(({ body }) => body.translation());
      crossover.selectGuide(current);
      crossover.outlets[2].requestOpen(true);
      for (let step = 0; step < 12000 && completed < 4; step++) {
        const output = (current + 2) % 4;
        const sweeps = balls.map(({ body }) => {
          const from = body.translation(),
            v = body.linvel(),
            dt = world.timestep;
          return {
            from,
            to: {
              x: from.x + v.x * dt,
              y: from.y + v.y * dt,
              z: from.z + v.z * dt,
            },
            radius: 0.0135,
          };
        });
        for (const gate of [...crossover.inlets, ...crossover.outlets])
          gate.step(world.timestep, sweeps);
        crossover.stepGuide(world.timestep, sweeps);
        {
          const pusher = crossover.pocketPushers[current];
          pusher.step(world.timestep, sweeps, sweeps[current]);
          if (phase === "stage" && pusher.phase === "staged") {
            crossover.inlets[current].requestOpen(true);
            phase = "passing";
          }
          if (
            phase === "passing" &&
            !assisted &&
            pusher.phase === "staged" &&
            crossover.inlets[current].openness > 0.999
          ) {
            pusher.drive();
            assisted = true;
          }
        }
        world.step();
        sampleOutlets();
        if (
          phase === "passing" &&
          crossover.pocketPushers[current].phase === "driving"
        )
          world.contactPair(
            crossover.pocketPushers[current].collider,
            balls[current].collider,
            (manifold) => {
              const point = manifold.solverContactPoint(0),
                center = balls[current].body.translation();
              if (point && point.y > center.y - 0.01) pusherContact = true;
            },
          );
        const deckOccupants = balls.filter(({ body }) => {
          const position = body.translation();
          return (
            Math.abs(position.x) < 0.15 + 0.0135 &&
            Math.abs(position.z) < 0.22 + 0.0135 &&
            position.y > 0.22 - 0.0135 &&
            position.y < 0.27 + 0.0135
          );
        });
        expect(deckOccupants.length).toBeLessThanOrEqual(1);
        for (let waiting = current + 1; waiting < balls.length; waiting++) {
          const position = balls[waiting].body.translation();
          const side = waiting === 0 || waiting === 3 ? -1 : 1;
          expect(position.x * side).toBeGreaterThan(0.15);
          expect(position.y).toBeGreaterThan(0.21);
        }
        if (
          phase === "prepare" &&
          crossover.guideReady &&
          crossover.outlets[output].openness > 0.999
        ) {
          crossover.pocketPushers[current].stage();
          phase = "stage";
        }
        if (phase === "passing" && clearedOutlet[current]) {
          expect(assisted).toBe(true);
          expect(pusherContact).toBe(true);
          expect(junction.exit(balls[current].id)).toBe(true);
          exited.push(current);
          const velocity = balls[current].body.linvel();
          exitSpeeds.push(Math.hypot(velocity.x, velocity.y, velocity.z));
          crossover.outlets[output].requestOpen(false);
          phase = "close";
        }
        if (
          phase === "close" &&
          crossover.pocketPushers[current].phase === "parked"
        )
          crossover.inlets[current].requestOpen(false);
        if (
          phase === "close" &&
          crossover.inlets[current].openness < 0.001 &&
          crossover.outlets[output].openness < 0.001 &&
          crossover.pocketPushers[current].phase === "parked"
        ) {
          completed++;
          assisted = false;
          pusherContact = false;
          const next = junction.allocate();
          if (completed < 4) {
            expect(next).not.toBeNull();
            current = next!.player - 1;
            crossover.selectGuide(current);
            crossover.outlets[(current + 2) % 4].requestOpen(true);
          }
          phase = "prepare";
        }
      }
      for (let i = 0; i < 600; i++) {
        world.step();
        sampleOutlets();
      }
      if (exited.length !== 4 && process.env.CROSSOVER_TRACE)
        console.log({
          current,
          phase,
          exited,
          balls: balls.map((b) => b.body.translation()),
          inlets: crossover.inlets.map((g) => g.openness),
          outlets: crossover.outlets.map((g) => g.openness),
        });
      expect(exited).toEqual([0, 1, 2, 3]);
      expect(clearedOutlet).toEqual([true, true, true, true]);
      if (process.env.CROSSOVER_TRACE)
        console.log({ exitSpeeds, outletSpeeds });
    } finally {
      world.free();
    }
  }, 30000);
});
