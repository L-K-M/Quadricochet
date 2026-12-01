import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  createCrownWorld,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { crownLandingResponse } from "./crown-contact";

beforeAll(async () => {
  await RAPIER.init();
});

it("detects a crown response in a controlled fall and not in free flight", () => {
  const { world, dispose } = createCrownWorld(true);
  try {
    const crown = world.getCollider(0),
      ball = spawnSteelBall(world, { x: 0, y: 0.3, z: 0 });
    let found = false;
    for (let step = 0; step < 240; step++) {
      const before = ball.body.linvel();
      world.step();
      const response = crownLandingResponse(
        crown,
        ball.collider,
        before,
        ball.body.linvel(),
      );
      if (ball.body.translation().y > 0.15) expect(response).toBe(false);
      if (response) found = true;
    }
    expect(found).toBe(true);
  } finally {
    dispose();
  }
});
