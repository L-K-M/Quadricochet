import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ForkLab } from "../src/physics/fork-lab";

beforeAll(async () => {
  await RAPIER.init();
});

function raiseJaws(world: RAPIER.World, lab: ForkLab): void {
  lab.jaws.close();
  for (let i = 0; i < 120 && lab.jaws.phase !== "closed"; i++) {
    lab.jaws.step(world.timestep, []);
    world.step();
  }
  lab.jaws.lift();
  for (let i = 0; i < 120 && lab.jaws.phase !== "raised"; i++) {
    lab.jaws.step(world.timestep, []);
    world.step();
  }
}

describe("metered physical fork laboratory", () => {
  it.each([0, Math.PI / 60])(
    "moves the physical divider without crossing adjacent hardware at slope %s",
    (slope) => {
      const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
      world.timestep = 1 / 480;
      try {
        const lab = new ForkLab(world, slope);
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
    },
  );
  it("raises and lowers the centering rails without crossing fixed hardware or the parked striker", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new ForkLab(world);
      for (const [action, expected] of [
        ["close", "closed"],
        ["lift", "raised"],
        ["lower", "closed"],
        ["open", "open"],
      ] as const) {
        lab.jaws[action]();
        for (let step = 0; step < 120 && lab.jaws.phase !== expected; step++) {
          lab.jaws.step(world.timestep, []);
          world.step();
          for (const jaw of lab.jaws.colliders) {
            const overlaps: number[] = [];
            world.forEachCollider((other) => {
              if (
                other.handle !== jaw.handle &&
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
        expect(lab.jaws.phase).toBe(expected);
      }
    } finally {
      world.free();
    }
  });
  it("does not impart a speculative impulse to a ball just above the striker", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new ForkLab(world);
      raiseJaws(world, lab);
      lab.outlet.requestOpen(true);
      for (let i = 0; i < 60; i++) {
        lab.outlet.step(world.timestep, []);
        world.step();
      }
      lab.striker.select(1);
      for (let i = 0; i < 150 && lab.striker.phase !== "parked"; i++) {
        lab.striker.step(world.timestep, []);
        world.step();
      }
      lab.striker.stage();
      for (let i = 0; i < 150 && lab.striker.phase !== "staged"; i++) {
        lab.striker.step(world.timestep, []);
        world.step();
      }
      expect(lab.striker.phase).toBe("staged");
      const plate = lab.striker.body.translation(),
        unit = 1 / Math.hypot(1, 0.4);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(
            plate.x + unit * 0.0058,
            plate.y + 0.015 + 0.0135 + 0.000001,
            plate.z + unit * 0.4 * 0.0058,
          )
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      const from = body.translation(),
        sweep = { from, to: from, radius: 0.0135 };
      lab.striker.drive();
      expect(lab.striker.step(world.timestep, [sweep])).toBe(true);
      world.step();
      expect(
        Math.hypot(body.linvel().x, body.linvel().y, body.linvel().z),
      ).toBeLessThan(1e-6);
    } finally {
      world.free();
    }
  });
  it("changes between both physical striker alignments without crossing fixed hardware", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new ForkLab(world);
      raiseJaws(world, lab);
      lab.outlet.requestOpen(true);
      for (let i = 0; i < 60; i++) {
        lab.outlet.step(world.timestep, []);
        world.step();
      }
      for (const side of [1, -1, 1] as const) {
        lab.striker.select(side);
        let requested = false;
        for (let step = 0; step < 800; step++) {
          lab.striker.step(world.timestep, []);
          if (lab.striker.phase === "parked" && !requested) {
            lab.striker.stage();
            requested = true;
          } else if (lab.striker.phase === "staged") lab.striker.drive();
          world.step();
          const overlaps: number[] = [];
          world.forEachCollider((other) => {
            if (
              other.handle !== lab.striker.collider.handle &&
              lab.striker.collider.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              overlaps.push(other.handle);
          });
          expect(overlaps).toEqual([]);
          if (requested && lab.striker.phase === "parked") break;
        }
        expect(requested).toBe(true);
        expect(lab.striker.phase).toBe("parked");
      }
    } finally {
      world.free();
    }
  });
  it("does not rotate the striker through an occupied overhead sweep", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new ForkLab(world),
        before = lab.striker.body.translation();
      lab.striker.select(1);
      const point = { x: -0.09, y: 0.12, z: 0 },
        ball = { from: point, to: point, radius: 0.0135 };
      expect(lab.striker.step(world.timestep, [ball])).toBe(true);
      world.step();
      expect(lab.striker.body.translation()).toEqual(before);
      expect(lab.striker.phase).toBe("orienting");
    } finally {
      world.free();
    }
  });
  it.each([
    [-1, 1, 0.0135],
    [1, 1, 0.0135],
    [-1, 12, 0.0135],
    [1, 12, 0.0135],
    [-1, 12, 0.075],
    [1, 12, 0.075],
  ] as const)(
    "strikes into branch %s while a %s m/s follower at height %s meets the stop",
    (side, speed, height) => {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const lab = new ForkLab(world);
        const makeBall = (x: number, velocity: number, y = 0.0135) => {
          const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(x, y, 0)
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
          return { body, collider };
        };
        const target = makeBall(-0.07, 0),
          follower = makeBall(-0.26, speed, height),
          balls = [target, follower];
        let phase:
          | "orient"
          | "center"
          | "clear"
          | "stage"
          | "opening"
          | "drive"
          | "closing"
          | "done" = "center";
        let hit = false,
          crossed = false,
          followerMax = -Infinity,
          followerMin = Infinity;
        lab.jaws.close();
        lab.divider.requestOpen(side === -1);
        for (let step = 0; step < 2500 && phase !== "done"; step++) {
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
          for (const gate of [lab.upstream, lab.outlet, lab.divider])
            gate.step(world.timestep, sweeps);
          lab.jaws.step(world.timestep, sweeps, sweeps[0]);
          lab.striker.step(world.timestep, sweeps, sweeps[0]);
          if (phase === "center" && lab.jaws.phase === "closed") {
            lab.jaws.lift();
            phase = "clear";
          } else if (
            phase === "clear" &&
            lab.jaws.phase === "raised" &&
            (side === -1
              ? lab.divider.openness > 0.999
              : lab.divider.openness < 0.001)
          ) {
            const position = target.body.translation(),
              velocity = target.body.linvel();
            if (Math.hypot(velocity.x, velocity.y, velocity.z) <= 0.01) {
              lab.striker.select(side, { x: position.x, z: position.z });
              phase = "orient";
            }
          } else if (phase === "orient" && lab.striker.phase === "parked") {
            lab.striker.stage();
            phase = "stage";
          } else if (phase === "stage" && lab.striker.phase === "staged") {
            lab.outlet.requestOpen(true);
            phase = "opening";
          } else if (phase === "opening" && lab.outlet.openness > 0.999) {
            lab.striker.drive();
            phase = "drive";
          } else if (
            phase === "drive" &&
            crossed &&
            lab.striker.phase === "parked"
          ) {
            lab.outlet.requestOpen(false);
            phase = "closing";
          } else if (phase === "closing" && lab.outlet.openness < 0.001)
            phase = "done";
          world.step();
          if (lab.striker.phase === "driving")
            world.contactPair(lab.striker.collider, target.collider, (m) => {
              if (m.numSolverContacts()) hit = true;
            });
          const position = target.body.translation();
          if (
            position.x > 0.22 &&
            position.z * side > 0.06 &&
            position.z * side < 0.18
          )
            crossed = true;
          followerMax = Math.max(followerMax, follower.body.translation().x);
          followerMin = Math.min(followerMin, follower.body.translation().x);
          const overlaps: number[] = [];
          world.forEachCollider((other) => {
            if (
              other.handle !== lab.striker.collider.handle &&
              !balls.some((ball) => ball.collider.handle === other.handle) &&
              lab.striker.collider.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              overlaps.push(other.handle);
          });
          expect(overlaps).toEqual([]);
        }
        expect(hit).toBe(true);
        expect(crossed).toBe(true);
        expect(phase).toBe("done");
        expect(followerMax).toBeLessThan(-0.16);
        expect(followerMin).toBeGreaterThan(-0.35);
        expect(follower.body.translation().y).toBeGreaterThan(0);
      } finally {
        world.free();
      }
    },
    30000,
  );
});
