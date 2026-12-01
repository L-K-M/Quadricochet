import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";
import { PlanarFrame } from "../src/physics/planar-frame";
import type { PlayerId } from "../src/core/scoring";
beforeAll(async () => {
  await RAPIER.init();
});
it("routes four physical fork shots through the shared crossover in allocation order", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const crossover = new CrossoverLab(world, {
        continuousInlets: true,
      }),
      junction = new CrossoverController(crossover);
    const entries = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    const units = entries.map(([sx, sz], i) => {
      const frame = new PlanarFrame(
          { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
          sx < 0 ? 0 : Math.PI,
        ),
        fork = new ForkLab(world, Math.PI / 60, frame, COMPACT_FORK),
        controller = new ForkController(fork);
      const p = frame.toWorld({
          x: -0.11,
          y: fork.floorHeight(-0.11) + 0.01352,
          z: 0,
        }),
        v = frame.vectorToWorld({ x: 1, y: -Math.tan(fork.slope), z: 0 });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(p.x, p.y, p.z)
          .setLinvel(v.x, v.y, v.z)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.02),
        body,
      );
      return {
        sx,
        sz,
        controller,
        ball: { id: `b${i + 1}`, body },
        side: (sx === sz ? 1 : -1) as -1 | 1,
      };
    });
    const balls = units.map((unit) => unit.ball);
    for (let i = 0; i < 2400; i++) world.step();
    for (const unit of units) unit.controller.begin(unit.ball, unit.side);
    let ready = false;
    for (let step = 0; step < 6000 && !ready; step++) {
      for (const unit of units)
        if (unit.controller.phase !== "done")
          unit.controller.beforeStep(
            world.timestep,
            Math.floor(step / 2),
            balls,
          );
      world.step();
      for (const unit of units)
        if (unit.controller.phase !== "done") unit.controller.afterStep(balls);
      expect(units.map((unit) => unit.controller.fault)).toEqual([
        null,
        null,
        null,
        null,
      ]);
      ready = units.every((unit) => {
        const p = unit.ball.body.translation(),
          v = unit.ball.body.linvel();
        return (
          unit.controller.phase === "done" &&
          Math.hypot(p.x - unit.sx * 0.16845, p.z - unit.sz * 0.112) < 0.012 &&
          Math.hypot(v.x, v.y, v.z) < 0.05
        );
      });
    }
    expect(ready).toBe(true);
    if (process.env.FORK_TRACE)
      console.log(
        JSON.stringify({
          staged: balls.map((ball) => ({
            id: ball.id,
            position: ball.body.translation(),
            velocity: ball.body.linvel(),
            spin: ball.body.angvel(),
          })),
        }),
      );
    for (let i = 0; i < 4; i++)
      junction.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player: (i + 1) as PlayerId,
        ballId: balls[i].id,
      });
    const lastBallTrace: object[] = [],
      lastBallImpacts: object[] = [];
    for (
      let step = 0;
      step < 14000 &&
      (junction.exits.length < 4 || junction.phase !== "idle") &&
      !junction.fault;
      step++
    ) {
      const nearby = balls;
      junction.beforeStep(world.timestep, Math.floor(step / 2), nearby);
      world.step();
      junction.afterStep(nearby);
      if (
        process.env.FORK_TRACE &&
        junction.junction.occupant?.ballId === "b4" &&
        junction.phase === "passing"
      ) {
        const target = balls[3].body;
        if (step % 8 === 0 && lastBallTrace.length < 80)
          lastBallTrace.push({
            step,
            position: target.translation(),
            velocity: target.linvel(),
            pusher: crossover.pocketPushers[3].phase,
          });
        if (lastBallImpacts.length < 30)
          world.contactPairsWith(target.collider(0), (other) => {
            if (other.handle === crossover.deckCollider.handle) return;
            world.contactPair(target.collider(0), other, (manifold) => {
              let impulse = 0;
              for (let i = 0; i < manifold.numContacts(); i++)
                impulse += manifold.contactImpulse(i);
              if (impulse > 0.001)
                lastBallImpacts.push({
                  step,
                  impulse,
                  position: target.translation(),
                  velocity: target.linvel(),
                  other: other.translation(),
                  guide: crossover
                    .guideColliders()
                    .findIndex((part) => part.handle === other.handle),
                  inletTrack: crossover.inletTracks.findIndex((parts) =>
                    parts.some((part) => part.collider.handle === other.handle),
                  ),
                  outletTrack: crossover.outletTracks.findIndex((parts) =>
                    parts.some((part) => part.collider.handle === other.handle),
                  ),
                  pusher: crossover.pocketPushers.findIndex(
                    (part) => part.collider.handle === other.handle,
                  ),
                });
            });
          });
      }
    }
    if (process.env.FORK_TRACE && junction.fault)
      console.log(
        JSON.stringify({
          fault: junction.fault,
          exits: junction.exits,
          occupant: junction.junction.occupant,
          balls: balls.map((ball) => ({
            id: ball.id,
            position: ball.body.translation(),
          })),
          lastBallTrace,
          lastBallImpacts,
        }),
      );
    expect(junction.fault).toBeNull();
    expect(junction.exits).toEqual(["b1", "b2", "b3", "b4"]);
    expect(junction.phase).toBe("idle");
  } finally {
    world.free();
  }
}, 30000);
