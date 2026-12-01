import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { ServiceShieldPassageLab } from "../src/physics/service-shield-passage-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// Open-ended laboratory passage: not safe for live traffic or a completed feed.
await RAPIER.init();
const results: object[] = [];
for (const seat of [1, 2, 3, 4] as const)
  for (const microsteps of [2, 4])
    for (const offset of [-0.005, 0, 0.005]) {
      const game = new GameSimulation(null, 4, 144, 0, microsteps, true);
      try {
        for (const old of game.getBallBodies())
          game.world.removeRigidBody(old.body);
        const tray = game.serviceTrays[seat - 1];
        const passage = new ServiceShieldPassageLab(tray);
        const pocket = new ServiceOverflowLab(tray, {
          u: 0.22,
          s: 0.36,
          h: 0.2235,
        });
        const frame = cornerFrame(seat),
          side = seat === 1 || seat === 3 ? 1 : -1;
        const ball = {
          id: "overflow",
          ...spawnSteelBall(
            game.world,
            cornerPoint(frame, 0.22, side * (0.36 + offset), 0.2235),
          ),
        };
        const sweep = () => {
          const from = ball.body.translation(),
            v = ball.body.linvel(),
            dt = game.world.timestep;
          return {
            from,
            to: {
              x: from.x + v.x * dt,
              y: from.y + v.y * dt,
              z: from.z + v.z * dt,
            },
            radius: 0.0135,
          };
        };
        for (let step = 0; step < 200; step++) game.world.step();
        pocket.gate.requestOpen(true);
        for (let step = 0; step < 30 * microsteps; step++) {
          pocket.gate.step(game.world.timestep, [sweep()]);
          game.world.step();
        }
        let gateCleared = false,
          shieldCleared = false;
        pocket.pusher.begin(ball);
        for (let step = 0; step < 720 * microsteps && !shieldCleared; step++) {
          pocket.pusher.step(game.world.timestep, [ball]);
          game.world.step();
          const p = ball.body.translation(),
            d = {
              x: p.x - frame.origin.x,
              y: p.y - frame.origin.y,
              z: p.z - frame.origin.z,
            };
          const dot = (v: typeof d) => d.x * v.x + d.y * v.y + d.z * v.z;
          const u = dot(frame.inward),
            s = side * dot(frame.right),
            h = dot(frame.normal);
          const inside = Math.abs(s - 0.36) < 0.012 && h > 0.21 && h < 0.24;
          gateCleared ||= inside && u > 0.2615;
          shieldCleared ||= inside && u > 0.2705;
        }
        results.push({
          seat,
          microsteps,
          offset,
          gateCleared,
          shieldCleared,
          pusher: pocket.pusher.position,
          end: ball.body.translation(),
          tunnelPieces: passage.tunnel.length,
        });
      } finally {
        game.dispose();
      }
    }
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
