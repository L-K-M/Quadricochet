import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import {
  buildCrossoverUpstreamGuard,
  crossoverGuardFrame,
} from "../src/physics/crossover-upstream-guard";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  ([1, 2, 3, 4] as const).flatMap(
    (player) =>
      [
        [player, "game material", PLAYFIELD_FRICTION, PLAYFIELD_RESTITUTION],
        [player, "original follower material", 0.1, 0],
      ] as const,
  ),
)(
  "experiments with a physical upstream stop for corner %s using %s",
  (player, _material, friction, restitution) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const lab = new CrossoverLab(world, {
        continuousInlets: true,
        inletCoverFraction: 0.95,
      });
      const controller = new CrossoverController(lab);
      const sx = player === 1 || player === 4 ? -1 : 1;
      const sz = player <= 2 ? -1 : 1;
      const frame = crossoverGuardFrame(player);
      const guard = buildCrossoverUpstreamGuard(world, player);
      const makeBall = (
        x: number,
        y: number,
        z: number,
        vx = 0,
        vy = 0,
        vz = 0,
      ) => {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(sx * x, y, sz * z)
            .setLinvel(sx * vx, vy, sz * vz)
            .setCcdEnabled(true)
            .setCanSleep(false),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135)
            .setMass(0.08)
            .setFriction(friction)
            .setRestitution(restitution),
          body,
        );
        return { body, collider };
      };
      const held = makeBall(0.16845, 0.235, 0.112);
      for (let i = 0; i < 480; i++) world.step();
      const incoming = makeBall(
        0.38,
        0.257342,
        0.317028,
        -11.3154,
        -0.33732,
        -3.98088,
      );
      let contact = false,
        furthest = -Infinity,
        lowest = Infinity,
        highest = -Infinity;
      for (let i = 0; i < 2400; i++) {
        world.step();
        world.contactPair(guard.collider, incoming.collider, (manifold) => {
          for (let j = 0; j < manifold.numContacts(); j++)
            if (manifold.contactImpulse(j) > 0) contact = true;
        });
        const q = frame.toLocal(incoming.body.translation());
        furthest = Math.max(furthest, q.x);
        lowest = Math.min(lowest, q.y);
        highest = Math.max(highest, q.y);
      }
      if (process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            incoming: incoming.body.translation(),
            local: frame.toLocal(incoming.body.translation()),
            held: held.body.translation(),
            contact,
            furthest,
            lowest,
            highest,
          }) + "\n",
        );
      expect(contact).toBe(true);
      expect(furthest).toBeLessThan(-0.015);
      expect(lowest).toBeGreaterThan(0.22);
      expect(highest).toBeLessThan(0.34);
      expect(frame.toLocal(incoming.body.translation()).x).toBeLessThan(-0.015);
      const balls = [
        { id: "held", body: held.body },
        { id: "incoming", body: incoming.body },
      ];
      controller.request({
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player,
        ballId: "held",
      });
      for (
        let i = 0;
        i < 10000 && !controller.fault && !controller.exits.length;
        i++
      ) {
        controller.beforeStep(world.timestep, Math.floor(i / 2), balls);
        const sweeps = balls.map(({ body }) => {
          const p = body.translation(),
            v = body.linvel();
          return {
            from: p,
            to: {
              x: p.x + v.x * world.timestep,
              y: p.y + v.y * world.timestep,
              z: p.z + v.z * world.timestep,
            },
            radius: 0.0135,
          };
        });
        guard.step(world.timestep, sweeps);
        world.step();
        controller.afterStep(balls);
        expect(frame.toLocal(incoming.body.translation()).x).toBeLessThan(
          -0.015,
        );
      }
      expect(controller.fault).toBeNull();
      expect(controller.exits).toEqual(["held"]);
      expect(frame.toLocal(incoming.body.translation()).x).toBeLessThan(-0.015);
    } finally {
      world.free();
    }
  },
  30000,
);
