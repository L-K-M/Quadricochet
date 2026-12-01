import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { CrossoverController } from "../src/physics/crossover-controller";
import { CrossoverForkRouter } from "../src/physics/crossover-fork-router";
import { ForkLab, COMPACT_FORK } from "../src/physics/fork-lab";
import { ForkController } from "../src/physics/fork-controller";
import { PlanarFrame } from "../src/physics/planar-frame";
import { buildReturnLab } from "../src/physics/return-lab";
import type { PlayerId } from "../src/core/scoring";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";

beforeAll(async () => {
  await RAPIER.init();
});
it("keeps the inlet reserved and permits a settled same-ball retry after an aborted passage", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    const controller = new CrossoverController(lab),
      router = new CrossoverForkRouter(controller);
    const target = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(-0.16845, 0.235, -0.112),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(0.0135), target);
    const at = lab.pocketPushers[0].body.translation();
    const blocker = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(at.x, 0.3, at.z),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(0.0135), blocker);
    // Stub only the preceding fork; the abort and retry use real physical stops.
    const fork = { begin: () => {} } as unknown as ForkController;
    const ball = { id: "lead", body: target },
      obstructing = { id: "blocker", body: blocker };
    router.begin(
      fork,
      ball,
      { tick: 0, microstep: 0, hitFraction: 0, player: 1, ballId: ball.id },
      "crossfire",
    );
    expect(router.submitSettled(1)).toBe(true);
    for (
      let step = 0;
      step < 8000 && !controller.fault && !controller.aborted.length;
      step++
    ) {
      controller.beforeStep(world.timestep, Math.floor(step / 2), [
        ball,
        obstructing,
      ]);
      world.step();
      controller.afterStep([ball, obstructing]);
    }
    expect(controller.fault).toBeNull();
    expect(controller.aborted).toEqual([ball.id]);
    expect(router.reservedBy(1)).toBe(ball.id);
    world.removeRigidBody(blocker);
    expect(router.submitSettled(1)).toBe(true);
    expect(router.submitSettled(1)).toBe(false);
  } finally {
    world.free();
  }
}, 30000);

it.each([1, 2, 3, 4] as PlayerId[])(
  "routes a follower through the other physical fork branch while seat %s's inlet is reserved",
  (player) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const sx = player === 1 || player === 4 ? -1 : 1;
      const sz = player <= 2 ? -1 : 1;
      const frame = new PlanarFrame(
        { x: sx * 0.7, y: 0.26, z: sz * 0.35 },
        sx < 0 ? 0 : Math.PI,
      );
      const fork = new ForkController(
        new ForkLab(world, Math.PI / 60, frame, COMPACT_FORK),
      );
      const crossover = new CrossoverController(
        new CrossoverLab(world, { continuousInlets: true }),
      );
      buildReturnLab(world, player);
      const router = new CrossoverForkRouter(crossover);
      const spawn = (id: string) => {
        const p = frame.toWorld({
          x: -0.11,
          y: fork.hardware.floorHeight(-0.11) + 0.01352,
          z: 0,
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
        return { id, body };
      };
      const lead = spawn("lead");
      for (let i = 0; i < 2400; i++) world.step();
      const request = {
        tick: 0,
        microstep: 0,
        hitFraction: 0,
        player,
        ballId: lead.id,
      };
      expect(router.begin(fork, lead, request, "crossfire")).toBe("crossfire");
      for (let i = 0; i < 4000 && fork.phase !== "done" && !fork.fault; i++) {
        fork.beforeStep(world.timestep, Math.floor(i / 2), [lead]);
        world.step();
        fork.afterStep([lead]);
      }
      expect(fork.fault).toBeNull();
      expect(fork.phase).toBe("done");
      for (let i = 0; i < 2400; i++) world.step();
      expect(router.reservedBy(player)).toBe(lead.id);
      const follower = spawn("follower");
      for (let i = 0; i < 2400; i++) world.step();
      expect(
        router.begin(
          fork,
          follower,
          { ...request, tick: 1, ballId: follower.id },
          "crossfire",
        ),
      ).toBe("return");
      let previous = follower.body.translation();
      let returned = false;
      const observeReturn = () => {
        const p = follower.body.translation();
        returned ||=
          previous.x * sx < 0.6 &&
          p.x * sx >= 0.6 &&
          p.z * sz > 0.5 &&
          p.z * sz < 0.63 &&
          p.y > 0.08 &&
          p.y < 0.2;
        previous = p;
      };
      for (let i = 0; i < 4000 && fork.phase !== "done" && !fork.fault; i++) {
        fork.beforeStep(world.timestep, Math.floor(i / 2), [lead, follower]);
        world.step();
        fork.afterStep([lead, follower]);
        observeReturn();
      }
      expect(fork.fault).toBeNull();
      expect(fork.phase).toBe("done");
      expect(fork.exit!.z * (sx === sz ? 1 : -1)).toBeLessThan(0);
      for (let i = 0; i < 4000 && !returned; i++) {
        world.step();
        observeReturn();
      }
      expect(returned).toBe(true);
      if (process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            before: lead.body.translation(),
            velocity: lead.body.linvel(),
            spin: lead.body.angvel(),
          }) + "\n",
        );
      expect(router.submitSettled(player)).toBe(true);
      for (
        let i = 0;
        i < 6000 && !crossover.fault && !crossover.exits.length;
        i++
      ) {
        crossover.beforeStep(world.timestep, Math.floor(i / 2), [
          lead,
          follower,
        ]);
        world.step();
        crossover.afterStep([lead, follower]);
      }
      if (process.env.FORK_TRACE && crossover.exits.length === 0)
        process.stderr.write(
          JSON.stringify({
            player,
            phase: crossover.phase,
            fault: crossover.fault,
            aborted: crossover.aborted,
            lead: lead.body.translation(),
            follower: follower.body.translation(),
            pusher: crossover.hardware.pocketPushers[player - 1].phase,
          }) + "\n",
        );
      expect(crossover.fault).toBeNull();
      expect(crossover.exits).toEqual([lead.id]);
      expect(router.reservedBy(player)).toBeNull();
    } finally {
      world.free();
    }
  },
  30000,
);
