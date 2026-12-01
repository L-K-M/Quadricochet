import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { spawnSteelBall } from "../src/simulation/physics/crownWorld";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { ServiceTrayControllerLab } from "../src/physics/service-tray-controller-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([{ name: "inner", layout: { u: 0.3, s: 0.32, h: 0.2235 } }])(
  "keeps four $name reserved overflow balls sheltered while the four primary feeds operate",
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
        for (const part of [
          ...pocket.fixed,
          pocket.gate.collider,
          pocket.pusher.collider,
        ])
          for (const other of [
            ...existing,
            ...pockets
              .slice(0, index)
              .flatMap((peer) => [
                ...peer.fixed,
                peer.gate.collider,
                peer.pusher.collider,
              ]),
          ]) {
            if (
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
            ).toBeGreaterThanOrEqual(-0.00001);
          }
      const overflow = pockets.map((pocket, index) => ({
        id: `overflow-${index}`,
        ...spawnSteelBall(game.world, pocket.ballStart),
      }));
      const primary = game.serviceTrays.map((tray, index) => ({
        id: `primary-${index}`,
        ...spawnSteelBall(game.world, tray.ballStart),
      }));
      const balls = [...primary, ...overflow];
      for (let step = 0; step < 200; step++) game.world.step();
      for (const [index, pocket] of pockets.entries()) {
        pocket.reserve(overflow[index]);
        expect(pocket.protects(overflow[index])).toBe(true);
        expect(() => pocket.reserve(overflow[index])).toThrow("reserved");
        expect(
          pocket.protects({ ...primary[index], id: overflow[index].id }),
        ).toBe(false);
        overflow[index].body.setLinvel({ x: 0.2, y: 0, z: 0 }, true);
        expect(pocket.protects(overflow[index])).toBe(false);
        overflow[index].body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        expect(pocket.protects(overflow[index])).toBe(false);
        pocket.reserve(overflow[index]);
        expect(() => pocket.release("wrong")).toThrow("reservation mismatch");
        pocket.gate.requestOpen(true);
        expect(pocket.protects(overflow[index])).toBe(false);
        pocket.gate.requestOpen(false);
        expect(pocket.protects(overflow[index])).toBe(false);
        pocket.gate.requestOpen(true);
        pocket.gate.step(game.world.timestep, []);
        pocket.gate.requestOpen(false);
        expect(() => pocket.reserve(overflow[index])).toThrow(
          "not safely held",
        );
        pocket.gate.step(game.world.timestep, []);
        const current = pocket.pusher.body.translation();
        pocket.pusher.body.setNextKinematicTranslation({
          x: current.x + 0.0005,
          y: current.y,
          z: current.z,
        });
        expect(() => pocket.reserve(overflow[index])).toThrow(
          "not safely held",
        );
        pocket.pusher.body.setNextKinematicTranslation(current);
        const position = pocket.ballStart;
        const offsetBody = game.world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic().setTranslation(
            position.x,
            position.y,
            position.z,
          ),
        );
        const offsetCollider = game.world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setTranslation(0.01, 0, 0),
          offsetBody,
        );
        expect(() =>
          pocket.reserve({
            id: "offset",
            body: offsetBody,
            collider: offsetCollider,
          }),
        ).toThrow("not safely held");
        game.world.removeRigidBody(offsetBody);
        pocket.reserve(overflow[index]);
        expect(pocket.protects(overflow[index])).toBe(true);
        pocket.synchronize([]);
        expect(pocket.protects(overflow[index])).toBe(false);
        pocket.reserve(overflow[index]);
      }
      const controllers = game.serviceTrays.map((tray, index) => {
        const controller = new ServiceTrayControllerLab(tray, pockets);
        controller.begin(primary[index], 0);
        return controller;
      });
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
        pocket.pusher.collider,
      ]);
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
        for (const [index, pocket] of pockets.entries())
          expect(pocket.protects(overflow[index])).toBe(true);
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
      for (const [index, pocket] of pockets.entries()) {
        expect(pocket.protects({ ...overflow[index], id: "wrong" })).toBe(
          false,
        );
        pocket.release(overflow[index].id);
        expect(pocket.protects(overflow[index])).toBe(false);
      }
    } finally {
      game.dispose();
    }
  },
  30000,
);

it("stops the service transaction when another ball has an offset collider", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true);
  try {
    for (const old of game.getBallBodies())
      game.world.removeRigidBody(old.body);
    const tray = game.serviceTrays[0];
    const target = {
      id: "target",
      ...spawnSteelBall(game.world, tray.ballStart),
    };
    for (let step = 0; step < 200; step++) game.world.step();
    const controller = new ServiceTrayControllerLab(tray);
    controller.begin(target, 0);
    const p = tray.ballStart;
    const body = game.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x + 0.2, p.y, p.z),
    );
    const collider = game.world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setTranslation(-0.1, 0, 0),
      body,
    );
    const before = tray.pusher.body.translation();
    controller.beforeStep(game.world.timestep, 0, [
      target,
      { id: "offset", body, collider },
    ]);
    expect(controller.fault).toContain("changed or disappeared");
    game.world.step();
    expect(tray.pusher.body.translation()).toEqual(before);
  } finally {
    game.dispose();
  }
}, 30000);

it("rejects the above-tray layout that intersects assembled hardware", () => {
  const game = new GameSimulation(null, 4, 144, 0, 4, true);
  try {
    const layout = { u: 0.22, s: 0.36, h: 0.2235 };
    const existing: RAPIER.Collider[] = [];
    game.world.forEachCollider((collider) => existing.push(collider));
    const pockets = game.serviceTrays.map(
      (tray) => new ServiceOverflowLab(tray, layout),
    );
    let overlap = false;
    for (let i = 0; i < pockets.length; i++)
      for (const part of pockets[i].fixed)
        for (const other of [
          ...existing,
          ...pockets
            .slice(0, i)
            .flatMap((peer) => [
              ...peer.fixed,
              peer.gate.collider,
              peer.pusher.collider,
            ]),
        ]) {
          const contact = part.contactCollider(other, 0);
          if (contact && contact.distance < -0.001) overlap = true;
        }
    expect(overlap).toBe(true);
  } finally {
    game.dispose();
  }
});
