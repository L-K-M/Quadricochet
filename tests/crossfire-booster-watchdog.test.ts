import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossfireBoosterLab } from "../src/physics/crossfire-booster-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([
  "mismatched",
  "nonfinite",
  "nonfinite radius",
  "foreign",
  "offset",
  "sensor",
])("fails closed before stepping with %s ball geometry or motion", (kind) => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const foreign = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const booster = new CrossfireBoosterLab(world, 3);
    const owner = kind === "foreign" ? foreign : world;
    const physical = owner.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
    const collider = owner.createCollider(
      RAPIER.ColliderDesc.ball(0.0135),
      physical,
    );
    const body =
      kind === "mismatched"
        ? world.createRigidBody(RAPIER.RigidBodyDesc.dynamic())
        : physical;
    if (kind === "nonfinite") body.setLinvel({ x: NaN, y: 0, z: 0 }, true);
    if (kind === "nonfinite radius") collider.setRadius(NaN);
    if (kind === "sensor") collider.setSensor(true);
    if (kind === "offset")
      collider.setTranslationWrtParent({ x: 0.001, y: 0, z: 0 });
    const ball = { id: "held", body, collider };
    const gate = booster.gate.body.translation();
    const striker = booster.pusher.body.translation();
    booster.step(world.timestep, 0, [ball], ball.id);
    expect(booster.phase).toBe("fault");
    expect(booster.fault).toBe("Invalid booster ball");
    expect(booster.gate.body.nextTranslation()).toEqual(gate);
    expect(booster.pusher.body.nextTranslation()).toEqual(striker);
  } finally {
    world.free();
    foreign.free();
  }
});

it.each(["nonfinite velocity", "nonfinite radius"])(
  "rejects secondary traffic with %s before moving a booster",
  (kind) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const booster = new CrossfireBoosterLab(world, 3);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135),
        body,
      );
      const other = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
      const otherCollider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135),
        other,
      );
      if (kind === "nonfinite velocity")
        other.setLinvel({ x: 0, y: NaN, z: 0 }, true);
      else otherCollider.setRadius(NaN);
      const target = { id: "held", body, collider };
      booster.step(
        world.timestep,
        0,
        [target, { id: "other", body: other, collider: otherCollider }],
        target.id,
      );
      expect(booster.phase).toBe("fault");
      expect(booster.fault).toBe("Invalid booster ball");
    } finally {
      world.free();
    }
  },
);

it("rejects a foreign ball even when its handles match at completion", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  const foreign = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const booster = new CrossfireBoosterLab(world, 3);
    new CrossfireBoosterLab(foreign, 3);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135),
      body,
    );
    const foreignBody = foreign.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
    const foreignCollider = foreign.createCollider(
      RAPIER.ColliderDesc.ball(0.0135),
      foreignBody,
    );
    expect([foreignBody.handle, foreignCollider.handle]).toEqual([
      body.handle,
      collider.handle,
    ]);
    const ball = { id: "held", body, collider };
    booster.step(world.timestep, 0, [ball], ball.id);
    world.step();
    booster.afterStep(world, {
      id: ball.id,
      body: foreignBody,
      collider: foreignCollider,
    });
    expect(booster.phase).toBe("fault");
    expect(booster.fault).toBe("Booster target changed");
  } finally {
    world.free();
    foreign.free();
  }
});

it("does not credit an incoming ball hitting a stationary guarded striker", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const booster = new CrossfireBoosterLab(world, 3);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.495, 0.1521, 0.157)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    const ball = { id: "target", body, collider };
    let step = 0;
    for (
      ;
      step < 2000 && booster.phase !== "driving" && !booster.fault;
      step++
    ) {
      booster.step(world.timestep, Math.floor(step / 2), [ball], ball.id);
      world.step();
      booster.afterStep(world, ball);
    }
    expect(booster.phase).toBe("driving");
    const plate = booster.pusher.body.translation(),
      length = Math.hypot(0.094, 0.068),
      dx = 0.094 / length,
      dz = 0.068 / length;
    body.setTranslation(
      { x: plate.x + 0.0185 * dx, y: 0.152, z: plate.z + 0.0185 * dz },
      true,
    );
    body.setLinvel({ x: -1.8 * dx, y: 0, z: -1.8 * dz }, true);
    expect(
      booster.pusher.collider.contactShape(
        collider.shape,
        body.translation(),
        collider.rotation(),
        0.01,
      )!.distance,
    ).toBeGreaterThan(0);
    booster.step(world.timestep, Math.floor(step / 2), [ball], ball.id);
    expect(booster.pusher.body.nextTranslation()).toEqual(plate);
    world.step();
    let impulse = 0;
    world.contactPair(booster.pusher.collider, collider, (manifold) => {
      for (let i = 0; i < manifold.numContacts(); i++)
        impulse += manifold.contactImpulse(i);
    });
    expect(impulse).toBeGreaterThan(1e-5);
    booster.afterStep(world, ball);
    expect(booster["contacted"]).toBe(false);
  } finally {
    world.free();
  }
});

it("requests search and freezes the same target after a blocked booster stalls", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const booster = new CrossfireBoosterLab(world, 3);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setGravityScale(0)
        .setTranslation(0.3, 0.2, 0.3),
    );
    const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135),
        body,
      ),
      ball = { id: "held", body, collider };
    let searchAt = -1;
    for (let step = 0; step < 8000 && !booster.fault; step++) {
      booster.step(world.timestep, Math.floor(step / 2), [ball], ball.id);
      world.step();
      booster.afterStep(world, ball);
      if (searchAt < 0 && booster.searchRequested)
        searchAt = Math.floor(step / 2);
    }
    expect(searchAt).toBe(1200);
    expect(booster.fault).toBe("Booster did not make progress");
    expect(booster.phase).toBe("fault");
    expect(body.translation()).toEqual({
      x: expect.closeTo(0.3, 5),
      y: expect.closeTo(0.2, 5),
      z: expect.closeTo(0.3, 5),
    });
    expect(booster.gate.openness).toBeLessThan(1e-5);
  } finally {
    world.free();
  }
}, 30000);

it.each(["different id", "reused id"])(
  "rejects a different body with a %s during a booster cycle",
  (kind) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const booster = new CrossfireBoosterLab(world, 3);
      const makeBall = (id: string) => {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135),
          body,
        );
        return { id, body, collider };
      };
      const first = makeBall("first"),
        second = makeBall(kind === "reused id" ? "first" : "second");
      booster.step(world.timestep, 0, [first], first.id);
      world.step();
      booster.afterStep(world, second);
      expect(booster.phase).toBe("fault");
      expect(booster.fault).toBe("Booster target changed");
    } finally {
      world.free();
    }
  },
);

it("rejects a replacement target supplied to a later step", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const booster = new CrossfireBoosterLab(world, 3);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135),
      body,
    );
    const first = { id: "first", body, collider };
    booster.step(world.timestep, 0, [first], first.id);
    world.step();
    booster.afterStep(world, first);
    const replacementBody = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic(),
    );
    const replacementCollider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135),
      replacementBody,
    );
    const replacement = {
      id: "first",
      body: replacementBody,
      collider: replacementCollider,
    };
    booster.step(world.timestep, 1, [replacement], replacement.id);
    expect(booster.fault).toBe("Booster target changed");
  } finally {
    world.free();
  }
});

it.each(["missing completion", "duplicate completion"])(
  "faults on a %s instead of reusing stale movement evidence",
  (kind) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const booster = new CrossfireBoosterLab(world, 3);
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic());
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135),
        body,
      );
      const ball = { id: "held", body, collider };
      booster.step(world.timestep, 0, [ball], ball.id);
      world.step();
      if (kind === "missing completion")
        booster.step(world.timestep, 1, [ball], ball.id);
      else {
        booster.afterStep(world, ball);
        booster.afterStep(world, ball);
      }
      expect(booster.phase).toBe("fault");
      expect(booster.fault).toBe(
        kind === "missing completion"
          ? "Booster step was not completed"
          : "Unexpected booster completion",
      );
    } finally {
      world.free();
    }
  },
);

it.each(["unsupported", "near support", "wrong height"])(
  "does not stage a stationary %s ball",
  (kind) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const booster = new CrossfireBoosterLab(world, 3);
      if (kind === "unsupported") world.removeCollider(booster.support, true);
      const y =
        kind === "wrong height"
          ? 0.24
          : kind === "near support"
            ? 0.1525
            : booster.holding.y - 0.011;
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setGravityScale(0)
          .setCanSleep(false)
          .setTranslation(booster.holding.x, y, booster.holding.z),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135),
        body,
      );
      if (kind === "wrong height")
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.03, 0.005, 0.03).setTranslation(
            booster.holding.x,
            y - 0.0185,
            booster.holding.z,
          ),
        );
      const ball = { id: "held", body, collider };
      for (let step = 0; step < 100; step++) {
        booster.step(world.timestep, Math.floor(step / 2), [ball], ball.id);
        world.step();
        booster.afterStep(world, ball);
      }
      expect(booster.phase).toBe("waiting");
      expect(booster.gate.openness).toBeLessThan(1e-5);
    } finally {
      world.free();
    }
  },
);

it.each([
  "solver filtered",
  "disabled after contact",
  "solver filtered after contact",
  "target solver filtered after contact",
  "collision filtered after contact",
  "target collision filtered after contact",
])("does not use %s geometry as booster support", (kind) => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const booster = new CrossfireBoosterLab(world, 3);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setGravityScale(0)
        .setCanSleep(false)
        .setTranslation(booster.holding.x, 0.15195, booster.holding.z),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135),
      body,
    );
    const ball = { id: "held", body, collider };
    if (kind === "solver filtered") booster.support.setSolverGroups(0);
    let changed = false;
    for (let step = 0; step < 60; step++) {
      if (
        kind !== "solver filtered" &&
        !changed &&
        booster["stableSteps"] === 47
      ) {
        if (kind === "disabled after contact")
          booster.support.setEnabled(false);
        if (kind === "solver filtered after contact")
          booster.support.setSolverGroups(0);
        if (kind === "target solver filtered after contact")
          collider.setSolverGroups(0);
        if (kind === "collision filtered after contact")
          booster.support.setCollisionGroups(0);
        if (kind === "target collision filtered after contact")
          collider.setCollisionGroups(0);
        changed = true;
      }
      booster.step(world.timestep, Math.floor(step / 2), [ball], ball.id);
      world.step();
      booster.afterStep(world, ball);
    }
    if (kind !== "solver filtered") expect(changed).toBe(true);
    expect(booster.phase).toBe("waiting");
    expect(booster.gate.openness).toBeLessThan(1e-5);
  } finally {
    world.free();
  }
});

it("does not use a disabled fixed body as booster support", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const booster = new CrossfireBoosterLab(world, 3);
    const p = booster.support.translation(),
      q = booster.support.rotation();
    world.removeCollider(booster.support, true);
    const support = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(p.x, p.y, p.z).setRotation(q),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.04, 0.002, 0.019),
      support,
    );
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setGravityScale(0)
        .setCanSleep(false)
        .setTranslation(booster.holding.x, 0.15195, booster.holding.z),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135),
      body,
    );
    const ball = { id: "held", body, collider };
    let disabled = false;
    for (let step = 0; step < 60; step++) {
      if (!disabled && booster["stableSteps"] === 47) {
        support.setEnabled(false);
        disabled = true;
      }
      booster.step(world.timestep, Math.floor(step / 2), [ball], ball.id);
      world.step();
      booster.afterStep(world, ball);
    }
    expect(disabled).toBe(true);
    expect(booster.phase).toBe("waiting");
  } finally {
    world.free();
  }
});

it("does not stage using a stale contact after its support moves", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const booster = new CrossfireBoosterLab(world, 3);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setCanSleep(false)
        .setTranslation(booster.holding.x, 0.15199, booster.holding.z),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    const ball = { id: "held", body, collider };
    let moved = false;
    for (let step = 0; step < 300; step++) {
      if (booster["stableSteps"] === 47) {
        booster.support.setTranslation({ x: 3, y: 3, z: 3 });
        moved = true;
      }
      booster.step(world.timestep, Math.floor(step / 2), [ball], ball.id);
      if (moved) {
        expect(booster.phase).toBe("waiting");
        break;
      }
      world.step();
      booster.afterStep(world, ball);
    }
    expect(moved).toBe(true);
  } finally {
    world.free();
  }
});

it.each(["support parent", "target body"])(
  "does not stage from a stale collider after moving the %s",
  (movedPart) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      const booster = new CrossfireBoosterLab(world, 3);
      const p = booster.support.translation(),
        q = booster.support.rotation();
      world.removeCollider(booster.support, true);
      const support = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed()
          .setTranslation(p.x, p.y, p.z)
          .setRotation(q),
      );
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.04, 0.002, 0.019),
        support,
      );
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setCanSleep(false)
          .setTranslation(booster.holding.x, 0.15199, booster.holding.z),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      const ball = { id: "held", body, collider };
      let moved = false;
      for (let step = 0; step < 300; step++) {
        if (booster["stableSteps"] === 47) {
          if (movedPart === "support parent")
            support.setTranslation({ x: 3, y: 3, z: 3 }, true);
          else {
            const position = body.translation();
            body.setTranslation({ ...position, y: position.y + 0.002 }, true);
          }
          moved = true;
        }
        booster.step(world.timestep, Math.floor(step / 2), [ball], ball.id);
        if (moved) {
          expect(booster.phase).toBe("waiting");
          break;
        }
        world.step();
        booster.afterStep(world, ball);
      }
      expect(moved).toBe(true);
    } finally {
      world.free();
    }
  },
);
