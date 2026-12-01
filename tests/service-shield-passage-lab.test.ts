import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { ServiceShieldPassageLab } from "../src/physics/service-shield-passage-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});

it("checks the assembled passages against the existing machine and each other", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const baseline: RAPIER.Collider[] = [];
    game.world.forEachCollider((collider) => baseline.push(collider));
    const groups = game.serviceTrays.map((tray) => {
      const passage = new ServiceShieldPassageLab(tray);
      const pocket = new ServiceOverflowLab(tray, {
        u: 0.22,
        s: 0.36,
        h: 0.2235,
      });
      return {
        passage,
        pocket,
        parts: [
          passage.lower,
          passage.upper,
          ...passage.tunnel,
          ...pocket.fixed,
          pocket.gate.collider,
          pocket.pusher.collider,
        ],
      };
    });
    for (const [index, group] of groups.entries())
      for (const part of group.parts)
        for (const other of [
          ...baseline,
          ...groups.slice(0, index).flatMap((peer) => peer.parts),
        ]) {
          if (
            !other.isValid() ||
            other.isSensor() ||
            !part.intersectsShape(
              other.shape,
              other.translation(),
              other.rotation(),
            )
          )
            continue;
          expect(
            part.contactCollider(other, 0.001)?.distance ?? -Infinity,
            `seat ${index + 1}, part ${group.parts.indexOf(part)}, other ${other.handle}`,
          ).toBeGreaterThanOrEqual(-0.00001);
        }
    for (const group of groups) group.pocket.gate.requestOpen(true);
    for (let step = 0; step <= 26 * game.microsteps; step++) {
      if (step > 0) {
        for (const group of groups)
          group.pocket.gate.step(game.world.timestep, []);
        game.world.step();
      }
      if (step % 2) continue;
      for (const [index, group] of groups.entries())
        for (const other of [
          ...baseline,
          ...groups.flatMap((peer, peerIndex) =>
            peer.parts.filter(
              (part) =>
                peerIndex !== index || part !== group.pocket.gate.collider,
            ),
          ),
        ]) {
          if (
            !other.isValid() ||
            other.isSensor() ||
            !group.pocket.gate.collider.intersectsShape(
              other.shape,
              other.translation(),
              other.rotation(),
            )
          )
            continue;
          expect(
            group.pocket.gate.collider.contactCollider(other, 0.001)
              ?.distance ?? -Infinity,
            `seat ${index + 1}, step ${step}, other ${other.handle}`,
          ).toBeGreaterThanOrEqual(-0.00001);
        }
    }
  } finally {
    game.dispose();
  }
}, 30000);

it.each(
  ([1, 2, 3, 4] as const).flatMap((seat) =>
    [2, 4].flatMap((microsteps) =>
      [-0.005, 0, 0.005].map((offset) => [seat, microsteps, offset] as const),
    ),
  ),
)(
  "physically clears the laboratory shield passage at seat %s, rate %s and offset %s",
  (seat, microsteps, offset) => {
    const game = new GameSimulation(null, 4, 144, 0, microsteps, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const tray = game.serviceTrays[seat - 1];
      new ServiceShieldPassageLab(tray);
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
      pocket.pusher.begin(ball);
      let shieldCleared = false,
        contact = false;
      for (let step = 0; step < 720 * microsteps && !shieldCleared; step++) {
        pocket.pusher.step(game.world.timestep, [ball]);
        game.world.step();
        game.world.contactPair(
          pocket.pusher.collider,
          ball.collider,
          (manifold) => {
            for (let i = 0; i < manifold.numContacts(); i++)
              if (manifold.contactImpulse(i) > 0) contact = true;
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
        shieldCleared =
          u > 0.2705 && Math.abs(s - 0.36) < 0.012 && h > 0.21 && h < 0.24;
      }
      expect(contact).toBe(true);
      expect(shieldCleared).toBe(true);
    } finally {
      game.dispose();
    }
  },
  30000,
);
