import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { ForkController } from "../src/physics/fork-controller";
import { ForkLab, STANDARD_FORK } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";

beforeAll(async () => {
  await RAPIER.init();
});
it.each(
  [480, 960].flatMap((rate) =>
    [-888, 0, 888].flatMap((spin) =>
      ([-1, 1] as const).map((side) => [rate, spin, side] as const),
    ),
  ),
)(
  "experimentally routes a standard-fork ball at %s Hz with spin %s to branch %s",
  (rate, spin, side) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / rate;
    try {
      const fork = new ForkLab(
        world,
        0,
        new PlanarFrame(),
        STANDARD_FORK,
        false,
        true,
      );
      const ball = spawnSteelBall(world, { x: -0.065, y: 0.0136, z: 0 });
      for (let i = 0; i < rate; i++) world.step();
      ball.body.setAngvel({ x: 0, y: spin, z: 0 }, true);
      const target = { id: "target", body: ball.body },
        controller = new ForkController(fork);
      controller.begin(target, side);
      const substeps = rate / 240;
      let wakeCount = 0;
      for (
        let i = 0;
        i < rate * 16 && controller.phase !== "done" && !controller.fault;
        i++
      ) {
        const wasSleeping = ball.body.isSleeping();
        controller.beforeStep(world.timestep, Math.floor(i / substeps), [
          target,
        ]);
        if (wasSleeping && !ball.body.isSleeping()) wakeCount++;
        world.step();
        controller.afterStep([target]);
      }
      if (controller.phase !== "done" && process.env.FORK_TRACE)
        process.stderr.write(
          JSON.stringify({
            rate,
            spin,
            side,
            phase: controller.phase,
            fault: controller.fault,
            position: ball.body.translation(),
            velocity: ball.body.linvel(),
            jaws: fork.jaws.phase,
            striker: fork.striker.phase,
            strikerPosition: fork.striker.body.translation(),
            watch: controller.watch,
          }) + "\n",
        );
      expect(controller.fault).toBeNull();
      expect(wakeCount).toBeGreaterThan(0);
      expect(controller.phase).toBe("done");
    } finally {
      world.free();
    }
  },
  30000,
);

it("does not wake an unrelated sleeping ball outside the fork", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 960;
  try {
    const fork = new ForkLab(
      world,
      0,
      new PlanarFrame(),
      STANDARD_FORK,
      false,
      true,
    );
    const selected = spawnSteelBall(world, { x: -0.065, y: 0.0136, z: 0 });
    for (let i = 0; i < 960; i++) world.step();
    const other = spawnSteelBall(world, { x: 5, y: 5, z: 5 });
    other.body.sleep();
    const target = { id: "target", body: selected.body };
    const controller = new ForkController(fork);
    controller.begin(target, 1);
    controller.beforeStep(world.timestep, 0, [
      target,
      { id: "other", body: other.body },
    ]);
    expect(other.body.isSleeping()).toBe(true);
  } finally {
    world.free();
  }
});
