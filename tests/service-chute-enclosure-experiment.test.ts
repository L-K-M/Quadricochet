import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceShieldPassageLab } from "../src/physics/service-shield-passage-lab";
import { ServiceChuteLab } from "../src/physics/service-chute-lab";
import { ServiceChuteEnclosureLab } from "../src/physics/service-chute-enclosure-lab";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { ServiceChuteControllerLab } from "../src/physics/service-chute-controller-lab";
import { cornerFrame, cornerPoint } from "../src/table/corners";

beforeAll(async () => {
  await RAPIER.init();
});
function expectUnembedded(world: RAPIER.World, ball: RAPIER.Collider): void {
  const overlaps: object[] = [];
  world.forEachCollider((other) => {
    if (other.handle === ball.handle || other.isSensor()) return;
    const contact = ball.contactCollider(other, 0);
    if (contact && contact.distance < -0.00001)
      overlaps.push({ handle: other.handle, distance: contact.distance });
  });
  expect(overlaps).toEqual([]);
}

it.each(
  ([1, 2, 3, 4] as const).flatMap((seat) =>
    [2, 4].flatMap((rate) =>
      [4, 6, 12].flatMap((speed) =>
        [0, 10, 20].map((delay) => [seat, rate, speed, delay] as const),
      ),
    ),
  ),
)(
  "blocks a natural side approach during the committed drop at seat %s, rate %s, speed %s, delay %s",
  (seat, rate, speed, delay) => {
    const game = new GameSimulation(null, 4, 144, 0, rate, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const tray = game.serviceTrays[seat - 1];
      const chute = new ServiceChuteLab(new ServiceShieldPassageLab(tray));
      const enclosure = new ServiceChuteEnclosureLab(chute);
      const pocket = new ServiceOverflowLab(tray, {
        u: 0.22,
        s: 0.36,
        h: 0.2235,
      });
      const target = {
        id: "target",
        ...spawnSteelBall(game.world, pocket.ballStart),
      };
      for (let i = 0; i < 1200; i++) game.world.step();
      const controller = new ServiceChuteControllerLab(pocket, enclosure);
      controller.begin(target, 0);
      let step = 0;
      const advance = (balls: (typeof target)[]) => {
        controller.beforeStep(
          game.world.timestep,
          Math.floor(step / rate),
          balls,
        );
        game.world.step();
        controller.afterStep();
        step++;
      };
      while (
        !controller.replayState().crossed &&
        !controller.fault &&
        step < 4000
      )
        advance([target]);
      expect(controller.replayState().crossed).toBe(true);
      for (let i = 0; i < delay * rate; i++) advance([target]);
      const frame = cornerFrame(seat),
        side = seat === 1 || seat === 3 ? 1 : -1;
      const source = cornerPoint(frame, 0.275, side * 0.435, 0.285);
      const destination = cornerPoint(frame, 0.287, side * 0.351, 0.285);
      const delta = {
        x: destination.x - source.x,
        y: destination.y - source.y,
        z: destination.z - source.z,
      };
      const length = Math.hypot(delta.x, delta.y, delta.z);
      const intruder = {
        id: "intruder",
        ...spawnSteelBall(game.world, source),
      };
      expectUnembedded(game.world, intruder.collider);
      intruder.body.setLinvel(
        {
          x: (speed * delta.x) / length,
          y: (speed * delta.y) / length,
          z: (speed * delta.z) / length,
        },
        true,
      );
      let entered = false,
        impulse = 0;
      for (let i = 0; i < 200 * rate; i++) {
        advance([target, intruder]);
        game.world.contactPair(intruder.collider, target.collider, (m) => {
          for (let j = 0; j < m.numContacts(); j++)
            impulse += m.contactImpulse(j);
        });
        const p = intruder.body.translation(),
          d = {
            x: p.x - frame.origin.x,
            y: p.y - frame.origin.y,
            z: p.z - frame.origin.z,
          };
        const dot = (a: typeof d) => d.x * a.x + d.y * a.y + d.z * a.z;
        const u = dot(frame.inward),
          s = side * dot(frame.right),
          h = dot(frame.normal);
        entered ||=
          u > 0.265 &&
          u < 0.315 &&
          s > 0.326 &&
          s < 0.374 &&
          h > 0.01 &&
          h < 0.318;
      }
      expect(entered).toBe(false);
      expect(impulse).toBe(0);
    } finally {
      game.dispose();
    }
  },
  30000,
);

// Candidate enclosure only. These sampled intrusions do not prove sealing.
it.each(
  ([1, 2, 3, 4] as const).flatMap((seat) =>
    [2, 4].flatMap((rate) =>
      [2, 12].flatMap((speed) =>
        [0.33, 0.34, 0.35, 0.36, 0.37].map(
          (s) => [seat, rate, speed, s] as const,
        ),
      ),
    ),
  ),
)(
  "blocks a descending ball at seat %s, rate %s, speed %s, lateral %s",
  (seat, rate, speed, s) => {
    const game = new GameSimulation(null, 4, 144, 0, rate, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const tray = game.serviceTrays[seat - 1],
        passage = new ServiceShieldPassageLab(tray),
        chute = new ServiceChuteLab(passage);
      new ServiceChuteEnclosureLab(chute);
      const pocket = new ServiceOverflowLab(tray, {
        u: 0.22,
        s: 0.36,
        h: 0.2235,
      });
      const held = spawnSteelBall(game.world, pocket.ballStart);
      for (let step = 0; step < 200; step++) game.world.step();
      const frame = cornerFrame(seat),
        side = seat === 1 || seat === 3 ? 1 : -1;
      const ball = spawnSteelBall(
        game.world,
        cornerPoint(frame, 0.29, side * s, 0.36),
      );
      expectUnembedded(game.world, ball.collider);
      ball.body.setLinvel(
        {
          x: -speed * frame.normal.x,
          y: -speed * frame.normal.y,
          z: -speed * frame.normal.z,
        },
        true,
      );
      let hitHeld = false;
      for (let step = 0; step < 240 * rate; step++) {
        game.world.step();
        game.world.contactPair(ball.collider, held.collider, (manifold) => {
          for (let i = 0; i < manifold.numContacts(); i++)
            if (manifold.contactImpulse(i) > 0) hitHeld = true;
        });
        const p = ball.body.translation(),
          d = {
            x: p.x - frame.origin.x,
            y: p.y - frame.origin.y,
            z: p.z - frame.origin.z,
          };
        const dot = (a: typeof d) => d.x * a.x + d.y * a.y + d.z * a.z;
        const u = dot(frame.inward),
          lateral = side * dot(frame.right),
          h = dot(frame.normal);
        expect(
          u > 0.265 &&
            u < 0.315 &&
            lateral > 0.326 &&
            lateral < 0.374 &&
            h < 0.3 &&
            h > 0.01,
        ).toBe(false);
      }
      expect(hitHeld).toBe(false);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it.each(
  ([1, 2, 3, 4] as const).flatMap((seat) =>
    [2, 4].flatMap((rate) =>
      [2, 12].flatMap((speed) =>
        [0.333, 0.34, 0.347].map((s) => [seat, rate, speed, s] as const),
      ),
    ),
  ),
)(
  "blocks an unrelated ball at the open striker slot in seat %s, rate %s, speed %s, lateral %s",
  (seat, rate, speed, s) => {
    const game = new GameSimulation(null, 4, 144, 0, rate, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const tray = game.serviceTrays[seat - 1],
        passage = new ServiceShieldPassageLab(tray),
        chute = new ServiceChuteLab(passage);
      new ServiceChuteEnclosureLab(chute);
      new ServiceOverflowLab(tray, { u: 0.22, s: 0.36, h: 0.2235 });
      for (const wall of [chute.outerWall, ...chute.sideWalls])
        wall.requestOpen(true);
      for (let step = 0; step < 200 * rate; step++) {
        for (const wall of [chute.outerWall, ...chute.sideWalls])
          wall.step(game.world.timestep, []);
        game.world.step();
      }
      for (const wall of [chute.outerWall, ...chute.sideWalls])
        expect(wall.openness).toBeGreaterThan(0.999);
      const frame = cornerFrame(seat),
        side = seat === 1 || seat === 3 ? 1 : -1;
      const staged = spawnSteelBall(game.world, tray.ballStart);
      for (let step = 0; step < 200; step++) game.world.step();
      const stagedPosition = staged.body.translation();
      expect(
        Math.hypot(
          stagedPosition.x - tray.ballStart.x,
          stagedPosition.y - tray.ballStart.y,
          stagedPosition.z - tray.ballStart.z,
        ),
      ).toBeLessThan(0.006);
      const ball = spawnSteelBall(
        game.world,
        cornerPoint(frame, 0.36, side * s, 0.05),
      );
      expectUnembedded(game.world, ball.collider);
      ball.body.setLinvel(
        {
          x: -speed * frame.inward.x,
          y: -speed * frame.inward.y,
          z: -speed * frame.inward.z,
        },
        true,
      );
      let entered = false;
      let hitStaged = false;
      for (let step = 0; step < 120 * rate; step++) {
        game.world.step();
        game.world.contactPair(ball.collider, staged.collider, (manifold) => {
          for (let i = 0; i < manifold.numContacts(); i++)
            if (manifold.contactImpulse(i) > 0) hitStaged = true;
        });
        const p = ball.body.translation(),
          d = {
            x: p.x - frame.origin.x,
            y: p.y - frame.origin.y,
            z: p.z - frame.origin.z,
          };
        const u =
          d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z;
        const lateral =
          side *
          (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z);
        const h =
          d.x * frame.normal.x + d.y * frame.normal.y + d.z * frame.normal.z;
        entered ||=
          u > 0.265 &&
          u < 0.315 &&
          lateral > 0.326 &&
          lateral < 0.374 &&
          h > 0.01 &&
          h < 0.318;
      }
      expect(entered).toBe(false);
      expect(hitStaged).toBe(false);
    } finally {
      game.dispose();
    }
  },
  30000,
);
