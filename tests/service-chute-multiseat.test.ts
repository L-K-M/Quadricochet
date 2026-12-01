import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceShieldPassageLab } from "../src/physics/service-shield-passage-lab";
import { ServiceChuteLab } from "../src/physics/service-chute-lab";
import { ServiceChuteEnclosureLab } from "../src/physics/service-chute-enclosure-lab";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { ServiceChuteControllerLab } from "../src/physics/service-chute-controller-lab";
import { ServiceTrayControllerLab } from "../src/physics/service-tray-controller-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([2, 4])(
  "sequences four physical chute recoveries together at %s microsteps",
  (rate) => {
    const game = new GameSimulation(null, 4, 144, 0, rate, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const assemblies = game.serviceTrays.map((tray) => {
        const passage = new ServiceShieldPassageLab(tray);
        const chute = new ServiceChuteLab(passage);
        const enclosure = new ServiceChuteEnclosureLab(chute);
        const pocket = new ServiceOverflowLab(tray, {
          u: 0.22,
          s: 0.36,
          h: 0.2235,
        });
        const ball = {
          id: `recovered-${tray.player}`,
          ...spawnSteelBall(game.world, pocket.ballStart),
        };
        return {
          tray,
          chute,
          pocket,
          ball,
          controller: new ServiceChuteControllerLab(pocket, enclosure),
        };
      });
      const balls = assemblies.map((a) => a.ball);
      const identities = balls.map((b) => [b.body.handle, b.collider.handle]);
      for (let step = 0; step < 1200; step++) game.world.step();
      for (const a of assemblies) a.controller.begin(a.ball, 0);
      let interballImpulse = 0;
      for (
        let step = 0;
        step < 6000 * rate &&
        assemblies.some((a) => a.controller.phase !== "done") &&
        assemblies.every((a) => !a.controller.fault);
        step++
      ) {
        for (const a of assemblies)
          a.controller.beforeStep(
            game.world.timestep,
            Math.floor(step / rate),
            balls,
          );
        for (const a of assemblies) a.tray.lane.plunger.step();
        game.world.step();
        for (let i = 0; i < balls.length; i++)
          for (let j = i + 1; j < balls.length; j++)
            game.world.contactPair(
              balls[i].collider,
              balls[j].collider,
              (manifold) => {
                for (let k = 0; k < manifold.numContacts(); k++)
                  interballImpulse += manifold.contactImpulse(k);
              },
            );
        for (const a of assemblies) a.controller.afterStep();
      }
      expect(
        assemblies.map((a) => ({
          phase: a.controller.phase,
          fault: a.controller.fault,
        })),
      ).toEqual(assemblies.map(() => ({ phase: "done", fault: null })));
      expect(interballImpulse).toBe(0);
      for (let i = 0; i < assemblies.length; i++) {
        const a = assemblies[i];
        expect([a.ball.body.handle, a.ball.collider.handle]).toEqual(
          identities[i],
        );
        expect(a.ball.body.isValid()).toBe(true);
        expect(a.tray.feed.reservationKind).toBeNull();
        expect(a.pocket.gate.openness).toBeLessThan(0.001);
        for (const wall of [a.chute.outerWall, ...a.chute.sideWalls])
          expect(wall.openness).toBeLessThan(0.001);
      }
    } finally {
      game.dispose();
    }
  },
  60000,
);

it.each([2, 4])(
  "feeds four primary balls while four protected overflow balls wait at %s microsteps",
  (rate) => {
    const game = new GameSimulation(null, 4, 144, 0, rate, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const assemblies = game.serviceTrays.map((tray) => {
        const chute = new ServiceChuteLab(new ServiceShieldPassageLab(tray));
        new ServiceChuteEnclosureLab(chute);
        const pocket = new ServiceOverflowLab(tray, {
          u: 0.22,
          s: 0.36,
          h: 0.2235,
        });
        const primary = {
          id: `primary-${tray.player}`,
          ...spawnSteelBall(game.world, tray.ballStart),
        };
        const overflow = {
          id: `overflow-${tray.player}`,
          ...spawnSteelBall(game.world, pocket.ballStart),
        };
        return { tray, pocket, primary, overflow };
      });
      const balls = assemblies.flatMap((a) => [a.primary, a.overflow]);
      for (let step = 0; step < 1200; step++) game.world.step();
      for (const a of assemblies) a.pocket.reserve(a.overflow);
      const pockets = assemblies.map((a) => a.pocket);
      const controllers = assemblies.map(
        (a) => new ServiceTrayControllerLab(a.tray, pockets),
      );
      for (let i = 0; i < assemblies.length; i++) {
        assemblies[i].tray.lane.plunger.charge(0.65);
        controllers[i].begin(assemblies[i].primary, 0);
      }
      let impulses = 0;
      for (
        let step = 0;
        step < 6000 * rate &&
        controllers.some((c) => c.phase !== "done") &&
        controllers.every((c) => !c.fault);
        step++
      ) {
        for (const controller of controllers)
          controller.beforeStep(
            game.world.timestep,
            Math.floor(step / rate),
            balls,
          );
        for (const a of assemblies) a.tray.lane.plunger.step();
        game.world.step();
        for (const controller of controllers) controller.afterStep();
        for (const a of assemblies)
          game.world.contactPair(
            a.primary.collider,
            a.overflow.collider,
            (m) => {
              for (let i = 0; i < m.numContacts(); i++)
                impulses += m.contactImpulse(i);
            },
          );
        for (const a of assemblies)
          expect(a.pocket.protects(a.overflow)).toBe(true);
      }
      expect(
        controllers.map((c) => ({ phase: c.phase, fault: c.fault })),
      ).toEqual(controllers.map(() => ({ phase: "done", fault: null })));
      expect(impulses).toBe(0);
      for (const a of assemblies) {
        expect(a.primary.body.isValid()).toBe(true);
        expect(a.overflow.body.isValid()).toBe(true);
        expect(a.pocket.protects(a.overflow)).toBe(true);
        expect(a.tray.feed.reservationKind).toBeNull();
      }
    } finally {
      game.dispose();
    }
  },
  60000,
);
