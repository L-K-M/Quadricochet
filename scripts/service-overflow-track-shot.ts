import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { buildServiceOverflowTrackLab } from "../src/physics/service-overflow-track-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// Exploratory shots only. The track ends above an unmodified closed roof and
// has not passed packing, underpass, traffic, or full-volume clearance gates.
await RAPIER.init();
const results: object[] = [];
for (const seat of [1, 2, 3, 4] as const)
  for (const microsteps of [2, 4])
    for (const offset of [-0.005, 0, 0.005]) {
      if (
        process.env.OVERFLOW_TRACE &&
        (seat !== 1 || microsteps !== 4 || offset !== 0)
      )
        continue;
      const game = new GameSimulation(null, 4, 144, 0, microsteps, true);
      try {
        for (const old of game.getBallBodies())
          game.world.removeRigidBody(old.body);
        const pocket = new ServiceOverflowLab(game.serviceTrays[seat - 1], {
          u: 0.3,
          s: 0.32,
          h: 0.2235,
        });
        const route = buildServiceOverflowTrackLab(pocket);
        const frame = cornerFrame(seat),
          side = seat === 1 || seat === 3 ? 1 : -1;
        const ball = {
          id: "overflow",
          ...spawnSteelBall(
            game.world,
            cornerPoint(frame, 0.3, side * (0.32 + offset), 0.2235),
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
        let status = "not-open",
          crossedGate = false,
          crossedEnd = false,
          nearestEnd = Infinity;
        if (pocket.gate.openness > 0.999) {
          pocket.pusher.begin(ball);
          status = "running";
          let previousS = -Infinity;
          for (let step = 0; step < 720 * microsteps; step++) {
            let blocked = false;
            if (pocket.pusher.position < 0.0549)
              blocked = pocket.pusher.step(game.world.timestep, [ball]);
            game.world.step();
            if (
              process.env.OVERFLOW_TRACE &&
              seat === 1 &&
              microsteps === 4 &&
              offset === 0 &&
              step >= 105 &&
              step < 155
            )
              game.world.contactPairsWith(ball.collider, (other) =>
                game.world.contactPair(ball.collider, other, (manifold) => {
                  let impulse = 0;
                  for (let i = 0; i < manifold.numContacts(); i++)
                    impulse += Math.max(0, manifold.contactImpulse(i));
                  if (impulse > 0.0001)
                    process.stderr.write(
                      `${JSON.stringify({ step, impulse, route: other.handle === route.track.handle, roof: other.handle === route.roof.handle, pusher: other.handle === pocket.pusher.collider.handle, gate: other.handle === pocket.gate.collider.handle, fixed: pocket.fixed.findIndex((part) => part.handle === other.handle), at: other.translation() })}\n`,
                    );
                }),
              );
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
            if (
              process.env.OVERFLOW_TRACE &&
              seat === 1 &&
              microsteps === 4 &&
              offset === 0 &&
              step % 40 === 0 &&
              step < 800
            )
              process.stderr.write(
                `${JSON.stringify({ step, u, s, h, pusher: pocket.pusher.position, blocked, velocity: ball.body.linvel() })}\n`,
              );
            crossedGate ||=
              u > 0.3415 && Math.abs(s - 0.32) < 0.012 && h > 0.21 && h < 0.26;
            const end = route.points.at(-1)!;
            nearestEnd = Math.min(
              nearestEnd,
              Math.hypot(p.x - end.x, p.y - end.y, p.z - end.z),
            );
            if (
              crossedGate &&
              previousS < 0.35 &&
              s >= 0.35 &&
              Math.abs(u - 0.3) < 0.02 &&
              h > 0.195 &&
              h < 0.24
            )
              crossedEnd = true;
            previousS = s;
            if (crossedEnd) break;
          }
          status =
            pocket.pusher.position > 0.0549
              ? "stroke-complete"
              : "stroke-blocked";
          if (process.env.OVERFLOW_TRACE && status === "stroke-blocked") {
            const nearby: object[] = [];
            game.world.forEachCollider((other) => {
              if (other.handle === ball.collider.handle || other.isSensor())
                return;
              const contact = ball.collider.contactCollider(other, 0.002);
              if (contact)
                nearby.push({
                  distance: contact.distance,
                  route: other.handle === route.track.handle,
                  roof: other.handle === route.roof.handle,
                  gate: other.handle === pocket.gate.collider.handle,
                  pusher: other.handle === pocket.pusher.collider.handle,
                  fixed: pocket.fixed.findIndex(
                    (part) => part.handle === other.handle,
                  ),
                  at: other.translation(),
                });
            });
            process.stderr.write(`${JSON.stringify({ nearby })}\n`);
          }
        }
        results.push({
          seat,
          microsteps,
          offset,
          status,
          crossedGate,
          crossedEnd,
          nearestEnd,
          end: ball.body.translation(),
        });
      } finally {
        game.dispose();
      }
    }
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
