import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { ServiceTrayControllerLab } from "../src/physics/service-tray-controller-lab";

beforeAll(async () => {
  await RAPIER.init();
});

const placements = [
  { name: "low", layout: { u: 0.24, s: 0.43, h: 0.0735 } },
  { name: "high", layout: { u: 0.23, s: 0.42, h: 0.2235 } },
];

it.each(placements)(
  "holds four real balls in $name overflow pockets",
  ({ layout }) => {
    const game = new GameSimulation(null, 4, 144, 0, 4, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const pockets = game.serviceTrays.map(
        (tray) => new ServiceOverflowLab(tray, layout),
      );
      const balls = pockets.map((pocket) =>
        spawnSteelBall(game.world, pocket.ballStart),
      );
      for (let step = 0; step < 2400 * game.microsteps; step++)
        game.world.step();
      for (const [index, ball] of balls.entries()) {
        const start = pockets[index].ballStart;
        const p = ball.body.translation();
        const v = ball.body.linvel();
        expect(
          Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z),
        ).toBeLessThan(0.025);
        expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(0.05);
        expect(pockets[index].gate.openness).toBeLessThan(0.001);
      }
      expect(() => new ServiceOverflowLab(game.serviceTrays[0])).toThrow(
        "already installed",
      );
    } finally {
      game.dispose();
    }
  },
  30000,
);

it.each(placements)(
  "feeds four primary service balls with $name overflow pockets occupied",
  ({ layout }) => {
    const game = new GameSimulation(null, 4, 144, 0, 4, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const pockets = game.serviceTrays.map(
        (tray) => new ServiceOverflowLab(tray, layout),
      );
      const primary = game.serviceTrays.map((tray, index) => ({
        id: `primary-${index}`,
        ...spawnSteelBall(game.world, tray.ballStart),
      }));
      const overflow = pockets.map((pocket, index) => ({
        id: `overflow-${index}`,
        ...spawnSteelBall(game.world, pocket.ballStart),
      }));
      const balls = [...primary, ...overflow];
      const moving = game.serviceTrays.flatMap((tray, index) => [
        tray.gate.collider,
        tray.entryGate.collider,
        tray.stop.collider,
        tray.pusher.collider,
        game.feeds[index].gate.collider,
        game.feeds[index].pusher.collider,
      ]);
      const pocketParts = pockets.flatMap((pocket) => [
        ...pocket.fixed,
        pocket.gate.collider,
      ]);
      for (let step = 0; step < 200; step++) game.world.step();
      const controllers = game.serviceTrays.map((tray, index) => {
        const controller = new ServiceTrayControllerLab(tray);
        controller.begin(primary[index], 0);
        return controller;
      });
      for (
        let step = 0;
        step < 16000 &&
        controllers.some((controller) => controller.phase !== "done") &&
        controllers.every((controller) => !controller.fault);
        step++
      ) {
        for (const controller of controllers)
          controller.beforeStep(
            game.world.timestep,
            Math.floor(step / game.microsteps),
            balls,
          );
        for (const lane of game.lanes) lane.plunger.step();
        game.world.step();
        for (const controller of controllers) controller.afterStep();
        if (step % 8 === 0)
          for (const actuator of moving)
            for (const part of pocketParts) {
              if (
                !actuator.intersectsShape(
                  part.shape,
                  part.translation(),
                  part.rotation(),
                )
              )
                continue;
              expect(
                actuator.contactCollider(part, 0.001)?.distance ?? -Infinity,
                `step ${step}, actuator ${moving.indexOf(actuator)}, part ${pocketParts.indexOf(part)}, depth ${actuator.contactCollider(part, 0.001)?.distance}`,
              ).toBeGreaterThanOrEqual(-0.00001);
            }
      }
      expect(controllers.map((controller) => controller.fault)).toEqual([
        null,
        null,
        null,
        null,
      ]);
      expect(controllers.map((controller) => controller.phase)).toEqual([
        "done",
        "done",
        "done",
        "done",
      ]);
      for (const [index, ball] of overflow.entries()) {
        const p = ball.body.translation(),
          start = pockets[index].ballStart;
        expect(
          Math.hypot(p.x - start.x, p.y - start.y, p.z - start.z),
        ).toBeLessThan(0.025);
      }
    } finally {
      game.dispose();
    }
  },
  30000,
);

it.each(placements)(
  "samples four empty $name overflow gate strokes against assembled hardware",
  ({ layout }) => {
    const game = new GameSimulation(null, 4, 144, 0, 4, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const existing: RAPIER.Collider[] = [];
      game.world.forEachCollider((collider) => existing.push(collider));
      const pockets = game.serviceTrays.map(
        (tray) => new ServiceOverflowLab(tray, layout),
      );
      for (const [index, pocket] of pockets.entries())
        for (const fixed of pocket.fixed)
          for (const other of [
            ...existing,
            ...pockets.slice(0, index).flatMap((candidate) => candidate.fixed),
          ]) {
            if (
              other.isSensor() ||
              !fixed.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              continue;
            expect(
              fixed.contactCollider(other, 0.001)?.distance ?? -Infinity,
              `seat ${index + 1}, fixed ${pocket.fixed.indexOf(fixed)}, other ${other.handle}`,
            ).toBeGreaterThanOrEqual(-0.00001);
          }
      for (const pocket of pockets) pocket.gate.requestOpen(true);
      for (let step = 0; step <= 26 * game.microsteps; step++) {
        if (step > 0) {
          for (const pocket of pockets)
            pocket.gate.step(game.world.timestep, []);
          game.world.step();
        }
        if (step % 2) continue;
        for (const [index, pocket] of pockets.entries())
          for (const other of [
            ...existing,
            ...pockets.flatMap((candidate, otherIndex) => [
              ...candidate.fixed,
              ...(otherIndex === index ? [] : [candidate.gate.collider]),
            ]),
          ])
            if (!other.isSensor()) {
              const intersects = pocket.gate.collider.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              );
              if (!intersects) continue;
              // The closed gate meets its own floor at a shared edge. Allow
              // only tiny numeric contact, never an unmeasured intersection.
              const contact = pocket.gate.collider.contactCollider(
                other,
                0.001,
              );
              expect(
                contact?.distance ?? -Infinity,
                `seat ${index + 1}, step ${step}, other ${other.handle}`,
              ).toBeGreaterThanOrEqual(-0.00001);
            }
      }
      for (const pocket of pockets)
        expect(pocket.gate.openness).toBeGreaterThan(0.999);
    } finally {
      game.dispose();
    }
  },
  30000,
);
