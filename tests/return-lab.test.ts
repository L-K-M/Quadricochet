import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import type { PlayerId } from "../src/core/scoring";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";
import { PlanarFrame } from "../src/physics/planar-frame";
import { buildReturnLab } from "../src/physics/return-lab";

beforeAll(async () => {
  await RAPIER.init();
});
it.each(
  ([1, 2, 3, 4] as PlayerId[]).flatMap((player) =>
    [-0.01, 0, 0.01].map((offset) => [player, offset] as const),
  ),
)(
  "physically carries seat %s's alternate fork shot toward its return at offset %s",
  (player, offset) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const sx = player === 1 || player === 4 ? -1 : 1,
        sz = player <= 2 ? -1 : 1;
      const frame = new PlanarFrame(
        { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
        sx < 0 ? 0 : Math.PI,
      );
      const fork = new ForkController(
        new ForkLab(world, Math.PI / 60, frame, COMPACT_FORK),
      );
      buildReturnLab(world, player);
      const p = frame.toWorld({
        x: -0.11,
        y: fork.hardware.floorHeight(-0.11) + 0.01352,
        z: offset,
      });
      const v = frame.vectorToWorld({
        x: 1,
        y: -Math.tan(fork.hardware.slope),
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
      const ball = { id: "ball", body };
      fork.begin(ball, sx === sz ? -1 : 1);
      let previous = body.translation(),
        crossed = false;
      for (let step = 0; step < 5000 && !fork.fault; step++) {
        if (fork.phase !== "done")
          fork.beforeStep(world.timestep, Math.floor(step / 2), [ball]);
        world.step();
        if (fork.phase !== "done") fork.afterStep([ball]);
        const q = body.translation();
        if (
          previous.x * sx < 0.6 &&
          q.x * sx >= 0.6 &&
          q.z * sz > 0.5 &&
          q.z * sz < 0.63 &&
          q.y > 0.08 &&
          q.y < 0.2
        )
          crossed = true;
        previous = q;
        if (crossed && fork.phase === "done") break;
      }
      if (!crossed && process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            offset,
            p: body.translation(),
            v: body.linvel(),
            fault: fork.fault,
          }) + "\n",
        );
      expect(fork.fault).toBeNull();
      expect(fork.phase).toBe("done");
      expect(crossed).toBe(true);
    } finally {
      world.free();
    }
  },
  30000,
);
