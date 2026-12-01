import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";
import { PlanarFrame } from "../src/physics/planar-frame";
beforeAll(async () => {
  await RAPIER.init();
});
it.each(
  [0.4, 1, 2, 4, 8, 12].flatMap((speed) =>
    [-0.01, 0, 0.01].flatMap((offset) =>
      ([-1, 1] as const).flatMap((sx) =>
        ([-1, 1] as const).map((sz) => [speed, offset, sx, sz] as const),
      ),
    ),
  ),
)(
  "joint jaws carry %s m/s at offset %s from reflected corner %s,%s into the crossover",
  (speed, offset, sx, sz) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const cross = new CrossoverLab(world, { continuousInlets: true }),
        frame = new PlanarFrame(
          { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
          sx < 0 ? 0 : Math.PI,
        ),
        fork = new ForkLab(
          world,
          Math.PI / 60,
          frame,
          COMPACT_FORK,
          false,
          true,
        );
      const side = sx === sz ? 1 : -1;
      const player = sx < 0 ? (sz < 0 ? 0 : 3) : sz < 0 ? 1 : 2;
      const p = frame.toWorld({
        x: -0.11,
        y: fork.floorHeight(-0.11) + 0.01352,
        z: offset,
      });
      const v = frame.vectorToWorld({
        x: speed,
        y: -Math.tan(fork.slope) * speed,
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
          .setFriction(PLAYFIELD_FRICTION)
          .setRestitution(PLAYFIELD_RESTITUTION),
        body,
      );
      for (let i = 0; i < 2400; i++) world.step();
      const ball = { id: "target", body },
        controller = new ForkController(fork);
      controller.begin(ball, side);
      let nearest = Infinity;
      let reachedPocket = false;
      let settledSteps = 0,
        maxSettledSteps = 0;
      let crossing: { y: number; z: number } | null = null;
      let lastPhase = "";
      let strikerOverlap: number | null = null;
      for (let i = 0; i < 8000 && !controller.fault; i++) {
        if (controller.phase !== "done")
          controller.beforeStep(world.timestep, Math.floor(i / 2), [ball]);
        const previous = body.translation();
        world.step();
        if (controller.phase !== "done") controller.afterStep([ball]);
        if (
          speed === 12 &&
          offset === -0.01 &&
          i % 2 === 0 &&
          strikerOverlap === null
        ) {
          const striker = fork.striker.collider;
          world.forEachCollider((other) => {
            if (
              other.handle !== striker.handle &&
              other.handle !== body.collider(0).handle &&
              striker.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              strikerOverlap = other.handle;
          });
        }
        if (process.env.FORK_TRACE && controller.phase !== lastPhase) {
          process.stderr.write(
            JSON.stringify({
              step: i,
              phase: controller.phase,
              local: frame.toLocal(body.translation()),
              velocity: body.linvel(),
              spin: body.angvel(),
            }) + "\n",
          );
          lastPhase = controller.phase;
        }
        const q = body.translation();
        reachedPocket ||=
          Math.hypot(q.x - sx * 0.16845, q.z - sz * 0.112) < 0.012 &&
          Math.abs(q.y - 0.2335) < 0.01;
        const velocity = body.linvel();
        if (
          Math.hypot(q.x - sx * 0.16845, q.z - sz * 0.112) < 0.012 &&
          q.y > 0.22 &&
          q.y < 0.26 &&
          Math.hypot(velocity.x, velocity.y, velocity.z) < 0.05
        ) {
          settledSteps++;
          maxSettledSteps = Math.max(maxSettledSteps, settledSteps);
        } else settledSteps = 0;
        if (!crossing && -sx * previous.x < -0.3 && -sx * q.x >= -0.3) {
          const fraction =
            (-0.3 + sx * previous.x) / (-sx * q.x + sx * previous.x);
          crossing = {
            y: previous.y + (q.y - previous.y) * fraction,
            z: previous.z + (q.z - previous.z) * fraction,
          };
        }
        nearest = Math.min(
          nearest,
          Math.hypot(
            q.x - cross.entrances[player].x,
            q.z - cross.entrances[player].z,
          ),
        );
      }
      if (process.env.FORK_TRACE) {
        const contacts: unknown[] = [];
        const ballCollider = body.collider(0);
        world.forEachCollider((other) => {
          if (other.handle !== ballCollider.handle)
            world.contactPair(ballCollider, other, (manifold) => {
              if (manifold.numSolverContacts())
                contacts.push({
                  handle: other.handle,
                  shape: other.shape.type,
                  center: other.translation(),
                  normal: manifold.normal(),
                  contacts: manifold.numSolverContacts(),
                });
            });
        });
        console.log(
          JSON.stringify({
            fault: controller.fault,
            phase: controller.phase,
            position: body.translation(),
            velocity: body.linvel(),
            nearest,
            crossing,
            speed,
            offset,
            contacts,
          }),
        );
      }
      expect(controller.fault).toBeNull();
      expect(strikerOverlap).toBeNull();
      expect(controller.phase).toBe("done");
      expect(crossing).not.toBeNull();
      // At |x| = 0.3 m this curved throat's centre is at |z| = 0.254728 m,
      // and the tangent's horizontal x component is 0.738. Permit at most
      // 1 mm of solver penetration into the 50 mm side-rail span.
      expect(Math.abs(crossing!.z - sz * 0.254728) * 0.738).toBeLessThan(
        0.0125,
      );
      expect(crossing!.y).toBeGreaterThan(0.24 + 0.0135 - 0.002);
      expect(crossing!.y).toBeLessThan(0.24 + 0.065 - 0.0135 + 0.002);
      expect(reachedPocket).toBe(true);
      expect(maxSettledSteps).toBeGreaterThanOrEqual(120);
    } finally {
      world.free();
    }
  },
  30000,
);
