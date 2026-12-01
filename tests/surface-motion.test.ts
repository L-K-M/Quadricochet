import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";

beforeAll(async () => {
  await RAPIER.init();
});
it("reports real support below a live rolling ball and silence after it leaves the surface", () => {
  const game = new GameSimulation(1, 1);
  try {
    game.start();
    for (let i = 0; i < 400; i++) game.step();
    const ball = game.getBallBodies()[0];
    ball.body.setTranslation({ x: 0, y: 0.1305, z: 0 }, true);
    ball.body.setLinvel({ x: 0.2, y: 0, z: 0 }, true);
    ball.body.setAngvel({ x: 0, y: 0, z: -0.2 / 0.0135 }, true);
    for (let i = 0; i < 10; i++) game.world.step();
    const grounded = game.surfaceMotion().find((x) => x.id === ball.id)!;
    expect(grounded.rolling).toBe(true);
    expect(grounded.grounded).toBe(true);
    expect(grounded.speed).toBeGreaterThan(0.05);
    ball.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    expect(game.surfaceMotion().find((x) => x.id === ball.id)!.rolling).toBe(
      false,
    );
    ball.body.setTranslation({ x: 0, y: 0.1308, z: 0 }, true);
    ball.body.setLinvel({ x: 0.2, y: 0, z: 0 }, true);
    game.world.step();
    expect(game.surfaceMotion().find((x) => x.id === ball.id)!.grounded).toBe(
      false,
    );
    ball.body.setTranslation({ x: 0, y: 0.3, z: 0 }, true);
    ball.body.setLinvel({ x: 0.2, y: 0, z: 0 }, true);
    game.world.step();
    expect(game.surfaceMotion().find((x) => x.id === ball.id)!.grounded).toBe(
      false,
    );
  } finally {
    game.dispose();
  }
});

it("measures rolling speed relative to a moving kinematic support", () => {
  const game = new GameSimulation(1, 1);
  try {
    game.start();
    for (let i = 0; i < 400; i++) game.step();
    const ball = game.getBallBodies()[0];
    const support = game.world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, 0.2, 0),
    );
    game.world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.1, 0.01, 0.1),
      support,
    );
    ball.body.setTranslation({ x: 0, y: 0.2234, z: 0 }, true);
    ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    support.setNextKinematicTranslation({ x: 0.001, y: 0.2, z: 0 });
    game.world.step();
    const platformSpeed = support.velocityAtPoint({ x: 0, y: 0.21, z: 0 }).x;
    expect(platformSpeed).toBeGreaterThan(0.5);
    ball.body.setLinvel({ x: platformSpeed + 0.2, y: 0, z: 0 }, true);
    ball.body.setAngvel({ x: 0, y: 0, z: -0.2 / 0.0135 }, true);
    const rolling = game.surfaceMotion().find((x) => x.id === ball.id)!;
    expect(rolling.grounded).toBe(true);
    expect(rolling.rolling).toBe(true);
    expect(rolling.speed).toBeCloseTo(0.2, 3);
    ball.body.setLinvel({ x: 0.2, y: 0, z: 0 }, true);
    expect(game.surfaceMotion().find((x) => x.id === ball.id)!.rolling).toBe(
      false,
    );
  } finally {
    game.dispose();
  }
});
