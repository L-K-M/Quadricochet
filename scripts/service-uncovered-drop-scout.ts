import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { ServiceChuteEnclosureLab } from "../src/physics/service-chute-enclosure-lab";
import { ServiceChuteLab } from "../src/physics/service-chute-lab";
import { ServiceTrayControllerLab } from "../src/physics/service-tray-controller-lab";
import { ServiceShieldPassageLab } from "../src/physics/service-shield-passage-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";

// Open-ended laboratory passage: not safe for live traffic or a completed feed.
await RAPIER.init();
const results: object[] = [];
for (const seat of [1, 2, 3, 4] as const)
  for (const microsteps of [2, 4])
    for (const offset of [-0.005, 0, 0.005]) {
      if (
        process.env.CHUTE_CASE &&
        process.env.CHUTE_CASE !== `${seat},${microsteps},${offset}`
      )
        continue;
      const game = new GameSimulation(null, 4, 144, 0, microsteps, true);
      try {
        for (const old of game.getBallBodies())
          game.world.removeRigidBody(old.body);
        const tray = game.serviceTrays[seat - 1];
        const passage = new ServiceShieldPassageLab(tray);
        const chute = new ServiceChuteLab(passage);
        if (process.argv.includes("--enclosure"))
          new ServiceChuteEnclosureLab(chute);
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
        const trace: object[] = [];
        let gateCleared = false,
          shieldCleared = false,
          closest = Infinity,
          overflowImpulse = 0;
        pocket.pusher.begin(ball);
        for (let step = 0; step < 720 * microsteps; step++) {
          pocket.pusher.step(game.world.timestep, [ball]);
          if (process.argv.includes("--wake")) ball.body.wakeUp();
          game.world.step();
          game.world.contactPair(
            pocket.pusher.collider,
            ball.collider,
            (manifold) => {
              for (let i = 0; i < manifold.numContacts(); i++)
                overflowImpulse += Math.max(0, manifold.contactImpulse(i));
            },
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
          if (step % ((process.env.CHUTE_CASE ? 4 : 120) * microsteps) === 0)
            trace.push({
              step,
              u,
              s,
              h,
              velocity: ball.body.linvel(),
              sleeping: ball.body.isSleeping(),
            });
          const inside = Math.abs(s - 0.36) < 0.012 && h > 0.21 && h < 0.24;
          gateCleared ||= inside && u > 0.2615;
          shieldCleared ||= inside && u > 0.2705;
          closest = Math.min(
            closest,
            Math.hypot(u - 0.285, s - 0.35, h - 0.0235),
          );
        }
        const p = ball.body.translation();
        const d = {
          x: p.x - frame.origin.x,
          y: p.y - frame.origin.y,
          z: p.z - frame.origin.z,
        };
        const dot = (v: typeof d) => d.x * v.x + d.y * v.y + d.z * v.z;
        const contacts: object[] = [];
        game.world.forEachCollider((other) => {
          if (other.handle === ball.collider.handle || other.isSensor()) return;
          const contact = ball.collider.contactCollider(other, 0.001);
          if (contact && contact.distance < 0.0005) {
            const q = other.translation();
            const e = {
              x: q.x - frame.origin.x,
              y: q.y - frame.origin.y,
              z: q.z - frame.origin.z,
            };
            const toLocal = (v: typeof e) => e.x * v.x + e.y * v.y + e.z * v.z;
            contacts.push({
              handle: other.handle,
              local: [
                toLocal(frame.inward),
                side * toLocal(frame.right),
                toLocal(frame.normal),
              ],
              distance: contact.distance,
            });
          }
        });
        const contactPairs = (() => {
          const pairs: object[] = [];
          game.world.contactPairsWith(ball.collider, (other) => {
            const q = other.translation();
            const e = {
              x: q.x - frame.origin.x,
              y: q.y - frame.origin.y,
              z: q.z - frame.origin.z,
            };
            const d = (v: typeof e) => e.x * v.x + e.y * v.y + e.z * v.z;
            let activeContacts = 0;
            let minDistance = Infinity;
            game.world.contactPair(ball.collider, other, (manifold) => {
              activeContacts += manifold.numContacts();
              for (let i = 0; i < manifold.numContacts(); i++)
                minDistance = Math.min(minDistance, manifold.contactDist(i));
            });
            if (!activeContacts) return;
            pairs.push({
              activeContacts,
              minDistance,
              handle: other.handle,
              local: [d(frame.inward), side * d(frame.right), d(frame.normal)],
            });
          });
          return pairs;
        })();

        const stageSpeed = ball.body.linvel();
        const stageColliderPosition = ball.collider.translation();
        const stagePusher = pocket.pusher.position;
        const stageWall = chute.outerWall.openness;
        let service: object | null = null;
        if (process.argv.includes("--serve")) {
          try {
            pocket.pusher.requestRetraction();
            for (
              let step = 0;
              step < 1200 && !pocket.pusher.safeForGateClosure;
              step++
            ) {
              pocket.pusher.step(game.world.timestep, [ball]);
              game.world.step();
            }
            pocket.pusher.finish();
            pocket.gate.requestOpen(false);
            chute.outerWall.requestOpen(true);
            for (const wall of chute.sideWalls) wall.requestOpen(true);
            for (let step = 0; step < 200 * microsteps; step++) {
              pocket.gate.step(game.world.timestep, [sweep()]);
              chute.outerWall.step(game.world.timestep, [sweep()]);
              for (const wall of chute.sideWalls)
                wall.step(game.world.timestep, [sweep()]);
              game.world.step();
            }
            if (
              [chute.outerWall, ...chute.sideWalls].some(
                (wall) => wall.openness < 0.999,
              )
            )
              throw new Error("chute wall blocked");
            if (pocket.gate.openness > 0.001)
              throw new Error("overflow gate did not close");
            const controller = new ServiceTrayControllerLab(tray);
            const evidence: { impulse: number; crossings: object[] } = {
              impulse: 0,
              crossings: [],
            };
            const local = (point: { x: number; y: number; z: number }) => {
              const delta = {
                x: point.x - frame.origin.x,
                y: point.y - frame.origin.y,
                z: point.z - frame.origin.z,
              };
              const axis = (v: typeof delta) =>
                delta.x * v.x + delta.y * v.y + delta.z * v.z;
              return {
                u: axis(frame.inward),
                s: side * axis(frame.right),
                h: axis(frame.normal),
              };
            };
            controller.begin(ball, 0);
            for (
              let step = 0;
              step < 14000 && controller.phase !== "done" && !controller.fault;
              step++
            ) {
              const before = local(ball.body.translation());
              const phaseBefore = controller.phase;
              controller.beforeStep(
                game.world.timestep,
                Math.floor(step / microsteps),
                [ball],
              );
              tray.lane.plunger.step();
              game.world.step();
              controller.afterStep();
              game.world.contactPair(
                tray.pusher.collider,
                ball.collider,
                (manifold) => {
                  for (let i = 0; i < manifold.numContacts(); i++)
                    evidence.impulse += manifold.contactImpulse(i);
                },
              );
              const after = local(ball.body.translation());
              if (before.u > 0.25 && after.u <= 0.25)
                evidence.crossings.push({ step, phaseBefore, before, after });
            }
            service = {
              evidence,
              phase: controller.phase,
              fault: controller.fault,
              controller: controller.replayState(),
              bodyValid: ball.body.isValid(),
              ball: ball.body.translation(),
              ballLocal: local(ball.body.translation()),
              feedLocal: local(tray.feed.ballStart),
              velocity: ball.body.linvel(),
              pusherPhase: tray.pusher.phase,
              pusher: tray.pusher.body.translation(),
              targetRelativeToPusher: new THREE.Vector3()
                .copy(ball.body.translation())
                .sub(new THREE.Vector3().copy(tray.pusher.body.translation()))
                .applyQuaternion(
                  new THREE.Quaternion()
                    .copy(tray.pusher.body.rotation())
                    .invert(),
                ),
              gates: [
                tray.gate.openness,
                tray.entryGate.openness,
                tray.stop.openness,
              ],
            };
          } catch (error) {
            service = {
              error: error instanceof Error ? error.message : String(error),
              ball: ball.body.translation(),
              velocity: ball.body.linvel(),
              wall: chute.outerWall.openness,
            };
          }
        }
        results.push({
          service,
          contacts,
          contactPairs,
          trace,
          localEnd: {
            u: dot(frame.inward),
            s: side * dot(frame.right),
            h: dot(frame.normal),
          },
          stageSpeed,
          stageColliderPosition,
          radius: ball.collider.radius(),
          seat,
          microsteps,
          offset,
          gateCleared,
          shieldCleared,
          overflowImpulse,
          closestDuringDrop: closest,
          stagePusher,
          stageEnd: p,
          tunnelPieces: passage.tunnel.length,
          stageWall,
        });
      } finally {
        game.dispose();
      }
    }
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
