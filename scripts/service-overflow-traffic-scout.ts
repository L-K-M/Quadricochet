import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceTrayControllerLab } from "../src/physics/service-tray-controller-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// A fixed overflow sphere probes the present actuator guards while an ordinary
// tray ball is fed; OVERFLOW_DYNAMIC removes that artificial hold. Neither
// mode creates a supported tray or a transfer route.
await RAPIER.init();
const results: object[] = [];
for (const [u, s] of [
  [-1, -1], // no-overflow control
  [0.33, 0.35],
  [0.31, 0.32],
  [0.32, 0.37],
  [0.28, 0.4],
  [0.22, 0.44],
  [0.35, 0.41],
  [0.36, 0.33],
  [0.37, 0.39],
  [0.39, 0.39],
  [0.4, 0.4],
  [0.31, 0.33],
  [0.24, 0.43],
  [0.25, 0.43],
  [0.35, 0.33],
  [0.22, 0.28],
  [0.3, 0.32],
  [0.23, 0.43],
  [0.23, 0.42],
] as const)
  for (const seat of [1, 2, 3, 4] as const) {
    if (process.env.OVERFLOW_U && Number(process.env.OVERFLOW_U) !== u)
      continue;
    if (process.env.OVERFLOW_S && Number(process.env.OVERFLOW_S) !== s)
      continue;
    const game = new GameSimulation(null, 4, 144, 0, 4, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const tray = game.serviceTrays[seat - 1];
      const primary = {
        id: "primary",
        ...spawnSteelBall(game.world, tray.ballStart),
      };
      const balls = [primary];
      let overflowBody: RAPIER.RigidBody | null = null;
      let overflowStart: { x: number; y: number; z: number } | null = null;
      if (u >= 0) {
        const position = cornerPoint(
          cornerFrame(seat),
          u,
          (seat === 1 || seat === 3 ? 1 : -1) * s,
          Number(process.env.OVERFLOW_H ?? 0.0235),
        );
        const overflow = {
          id: "overflow",
          ...spawnSteelBall(game.world, position),
        };
        if (!process.env.OVERFLOW_DYNAMIC)
          overflow.body.setBodyType(
            RAPIER.RigidBodyType.KinematicPositionBased,
            true,
          );
        overflowBody = overflow.body;
        overflowStart = position;
        balls.push(overflow);
      }
      for (let step = 0; step < 200; step++) game.world.step();
      const controller = new ServiceTrayControllerLab(tray);
      controller.begin(primary, 0);
      let step = 0;
      for (
        ;
        step < 14000 && controller.phase !== "done" && !controller.fault;
        step++
      ) {
        controller.beforeStep(
          game.world.timestep,
          Math.floor(step / game.microsteps),
          balls,
        );
        game.lanes[seat - 1].plunger.step();
        game.world.step();
        controller.afterStep();
      }
      results.push({
        u,
        s,
        seat,
        phase: controller.phase,
        fault: controller.fault,
        pusher: tray.pusher.phase,
        steps: step,
        overflowEnd: overflowBody?.translation() ?? null,
        overflowStart,
      });
    } finally {
      game.dispose();
    }
  }
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
