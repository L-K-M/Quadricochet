import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { KinematicFlipper } from "../src/physics/kinematic-flipper";
import { ShooterLane } from "../src/physics/shooter-lane";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { bakeDrainMesh } from "../src/table/drain-mesh";
import { installCornerBarriers } from "../src/physics/corner-barriers";
beforeAll(async () => {
  await RAPIER.init();
});
function stepFlap(
  world: RAPIER.World,
  lane: ShooterLane,
  ball: RAPIER.RigidBody,
): void {
  const p = ball.translation(),
    v = ball.linvel(),
    dt = world.timestep;
  lane.flap.step(dt, [
    {
      from: p,
      to: { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt },
      radius: 0.0135,
    },
  ]);
}
describe("mirrored experimental shooter lanes", () => {
  it("physically retracts while charging and launches after release", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lane = new ShooterLane(world, 1),
        frame = cornerFrame(1);
      lane.plunger.charge(0.65);
      lane.plunger.step();
      world.step();
      const p = lane.ballPosition();
      const ball = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        ball,
      );
      const start = lane.plunger.body.translation();
      for (let i = 0; i < 240; i++) {
        lane.plunger.charge(0.65 + (0.35 * i) / 239);
        for (let micro = 0; micro < 2; micro++) {
          lane.plunger.step();
          world.step();
        }
      }
      const end = lane.plunger.body.translation();
      const movement =
        (end.x - start.x) * frame.inward.x +
        (end.y - start.y) * frame.inward.y +
        (end.z - start.z) * frame.inward.z;
      expect(movement).toBeCloseTo(-0.014, 3);
      const before = ball.translation();
      const beforeU =
        (before.x - frame.origin.x) * frame.inward.x +
        (before.y - frame.origin.y) * frame.inward.y +
        (before.z - frame.origin.z) * frame.inward.z;
      expect(beforeU).toBeLessThan(0.2);
      lane.plunger.release();
      lane.flap.requestOpen(true);
      let max = beforeU;
      for (let i = 0; i < 720; i++) {
        lane.plunger.step();
        stepFlap(world, lane, ball);
        world.step();
        const p = ball.translation();
        max = Math.max(
          max,
          (p.x - frame.origin.x) * frame.inward.x +
            (p.y - frame.origin.y) * frame.inward.y +
            (p.z - frame.origin.z) * frame.inward.z,
        );
      }
      expect(max).toBeGreaterThan(0.4);
    } finally {
      world.free();
    }
  });
  it("prevents a returned ball entering each mirrored shooter lane", () => {
    for (const speed of [0.3, 1, 3, 6, 12])
      for (const player of [1, 2, 3, 4] as const) {
        const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
        world.timestep = 1 / 480;
        try {
          const mesh = bakeDrainMesh();
          world.createCollider(
            RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
          );
          const lane = new ShooterLane(world, player),
            frame = cornerFrame(player);
          for (let i = 0; i < 120; i++) world.step();
          const p = cornerPoint(frame, 0.46, lane.side * 0.26, 0.0235);
          const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(p.x, p.y, p.z)
              .setLinvel(
                -frame.inward.x * speed,
                -frame.inward.y * speed,
                -frame.inward.z * speed,
              )
              .setCcdEnabled(true),
          );
          const collider = world.createCollider(
            RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
            body,
          );
          let min = Infinity;
          let flapContact = false;
          for (let i = 0; i < 480; i++) {
            world.step();
            world.contactPair(lane.flap.collider, collider, (manifold) => {
              if (manifold.numSolverContacts()) flapContact = true;
            });
            const q = body.translation();
            const s =
              (q.x - frame.origin.x) * frame.right.x +
              (q.y - frame.origin.y) * frame.right.y +
              (q.z - frame.origin.z) * frame.right.z;
            if (Math.abs(s - lane.side * 0.26) < 0.035)
              min = Math.min(
                min,
                (q.x - frame.origin.x) * frame.inward.x +
                  (q.y - frame.origin.y) * frame.inward.y +
                  (q.z - frame.origin.z) * frame.inward.z,
              );
          }
          expect(
            min,
            `seat ${player}, speed ${speed}, minimum u ${min}`,
          ).toBeGreaterThan(0.37);
          expect(
            flapContact,
            `seat ${player}, speed ${speed}, physical flap contact`,
          ).toBe(true);
        } finally {
          world.free();
        }
      }
  });
  it("blocks a 12 m/s return without entering the lane", () => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const mesh = bakeDrainMesh();
      world.createCollider(
        RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
      );
      const lane = new ShooterLane(world, 1),
        frame = cornerFrame(1);
      for (let i = 0; i < 120; i++) world.step();
      const p = cornerPoint(frame, 0.46, lane.side * 0.26, 0.0235);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setLinvel(
            -frame.inward.x * 12,
            -frame.inward.y * 12,
            -frame.inward.z * 12,
          )
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      let min = Infinity;
      for (let i = 0; i < 480; i++) {
        world.step();
        const q = body.translation();
        const s =
          (q.x - frame.origin.x) * frame.right.x +
          (q.y - frame.origin.y) * frame.right.y +
          (q.z - frame.origin.z) * frame.right.z;
        if (Math.abs(s - lane.side * 0.26) < 0.035)
          min = Math.min(
            min,
            (q.x - frame.origin.x) * frame.inward.x +
              (q.y - frame.origin.y) * frame.inward.y +
              (q.z - frame.origin.z) * frame.inward.z,
          );
      }
      expect(min).toBeGreaterThan(0.37);
    } finally {
      world.free();
    }
  });
  it("keeps each one-way flap clear of the floor and lane hardware through its swing", () => {
    for (const player of [1, 2, 3, 4] as const) {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const mesh = bakeDrainMesh(),
          ground = world.createCollider(
            RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
          );
        const lane = new ShooterLane(world, player);
        lane.flap.requestOpen(true);
        for (let i = 0; i < 240; i++) {
          if (i === 120) lane.flap.requestOpen(false);
          lane.flap.step(world.timestep, []);
          world.step();
          for (const [surfaceIndex, surface] of [
            ground,
            ...lane.colliders,
          ].entries()) {
            const contact = lane.flap.collider.contactCollider(surface, 0);
            expect(
              contact === null || contact.distance >= -0.0005,
              `seat ${player}, step ${i}, surface ${surfaceIndex}, depth ${contact?.distance}`,
            ).toBe(true);
          }
        }
      } finally {
        world.free();
      }
    }
  });
  it("launches balls physically along all four lanes", () => {
    for (const player of [1, 2, 3, 4] as const) {
      const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 480;
      try {
        const mesh = bakeDrainMesh();
        world.createCollider(
          RAPIER.ColliderDesc.trimesh(mesh.positions, mesh.indices),
        );
        installCornerBarriers(world);
        for (const seat of [1, 2, 3, 4] as const)
          for (const side of ["left", "right"] as const)
            for (const upper of [false, true])
              new KinematicFlipper(world, cornerFrame(seat), side, upper);
        const lane = new ShooterLane(world, player);
        lane.plunger.charge(0.65);
        world.step();
        const p = lane.ballPosition();
        const ball = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(p.x, p.y, p.z)
            .setCcdEnabled(true),
        );
        world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          ball,
        );
        lane.plunger.release();
        lane.flap.requestOpen(true);
        let max = 0;
        let exited = false;
        const f = cornerFrame(player);
        for (let i = 0; i < 720; i++) {
          lane.plunger.step();
          stepFlap(world, lane, ball);
          world.step();
          const q = ball.translation();
          const u =
            (q.x - f.origin.x) * f.inward.x +
            (q.y - f.origin.y) * f.inward.y +
            (q.z - f.origin.z) * f.inward.z;
          const s =
            (q.x - f.origin.x) * f.right.x +
            (q.y - f.origin.y) * f.right.y +
            (q.z - f.origin.z) * f.right.z;
          const h =
            (q.x - f.origin.x) * f.normal.x +
            (q.y - f.origin.y) * f.normal.y +
            (q.z - f.origin.z) * f.normal.z;
          if (!exited && u < 0.4) {
            expect(Math.abs(s - lane.side * 0.26)).toBeLessThan(0.04);
            expect(h).toBeGreaterThan(0);
            expect(h).toBeLessThan(0.08);
          }
          if (u >= 0.4) exited = true;
          max = Math.max(max, u);
        }
        expect(exited, `seat ${player}, max u ${max}`).toBe(true);
        expect(max).toBeGreaterThan(0.4);
      } finally {
        world.free();
      }
    }
  });
});
it("keeps distinct lane hardware clear of other lanes", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  try {
    const lanes = ([1, 2, 3, 4] as const).map(
      (player) => new ShooterLane(world, player),
    );
    for (let i = 0; i < lanes.length; i++)
      for (let j = i + 1; j < lanes.length; j++)
        for (const a of lanes[i].colliders)
          for (const b of lanes[j].colliders) {
            const contact = a.contactCollider(b, 0);
            expect(contact === null || contact.distance >= -0.0001).toBe(true);
          }
  } finally {
    world.free();
  }
});
it("keeps shooter hardware clear of every flipper sweep", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lanes = ([1, 2, 3, 4] as const).map(
      (player) => new ShooterLane(world, player),
    );
    const flippers = ([1, 2, 3, 4] as const).flatMap((player) =>
      (["left", "right"] as const).flatMap((side) =>
        [false, true].map(
          (upper) =>
            new KinematicFlipper(world, cornerFrame(player), side, upper),
        ),
      ),
    );
    for (const f of flippers) f.setPressed(true);
    for (let step = 0; step < 34; step++) {
      for (const f of flippers) f.advance();
      world.step();
      for (const lane of lanes)
        for (const rail of [...lane.colliders, lane.flap.collider])
          for (const f of flippers)
            for (const collider of f.colliders) {
              const contact = rail.contactCollider(collider, 0);
              expect(contact === null || contact.distance >= -0.0001).toBe(
                true,
              );
            }
    }
  } finally {
    world.free();
  }
});
