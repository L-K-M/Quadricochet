import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { PopBumper, type BumperContact } from "../src/physics/pop-bumper";
import { EventReducer } from "../src/core/reducer";
import { ScoreLedger, serve } from "../src/core/scoring";
beforeAll(async () => {
  await RAPIER.init();
});
describe("physical pop bumper", () => {
  it("fires and scores once per coil interval from a real contact", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0.049, 0, 0)
          .setLinvel(-0.5, 0, 0)
          .setCcdEnabled(true),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      let contact: BumperContact | undefined;
      const ledger = new ScoreLedger(),
        reducer = new EventReducer(ledger, {
          score: (_feature, _ball, tick) =>
            !!contact && bumper.fire(tick, contact),
        });
      reducer.addBall("ball", serve(1));
      let fired = false;
      for (let step = 0; step < 60; step++) {
        world.step();
        contact = bumper.contacts(world, [{ id: "ball", body, collider }])[0];
        if (contact) {
          reducer.reduce([
            {
              kind: "score",
              priority: "score",
              tick: step,
              microstep: 0,
              hitFraction: 1000000,
              featureId: "pop",
              ballId: "ball",
              sequence: 0,
              eventId: `hit-${step}`,
              feature: "pop",
            },
          ]);
          if (ledger.score(1) > 0) fired = true;
        }
      }
      expect(fired).toBe(true);
      expect(ledger.score(1)).toBe(100);
      expect(body.linvel().x).toBeGreaterThan(0);
    } finally {
      world.free();
    }
  });
});

it("ignores speculative separated contacts without losing the subsequent real hit", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.07, 0, 0)
        .setLinvel(-6, 0, 0)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    let speculative = false,
      hit = false;
    for (let step = 0; step < 30; step++) {
      world.step();
      let impulse = 0,
        solverContact = false;
      world.contactPair(bumper.collider, collider, (manifold) => {
        solverContact ||= manifold.numSolverContacts() > 0;
        for (let i = 0; i < manifold.numContacts(); i++)
          impulse += Math.max(0, manifold.contactImpulse(i));
      });
      const gap =
        Math.hypot(body.translation().x, body.translation().z) - 0.0485;
      const contacts = bumper.contacts(world, [{ id: "ball", body, collider }]);
      if (solverContact && impulse === 0 && gap > 0.001) {
        speculative = true;
        expect(contacts).toEqual([]);
      }
      for (const contact of contacts)
        if (bumper.fire(step, contact)) hit = true;
    }
    expect(speculative).toBe(true);
    expect(hit).toBe(true);
  } finally {
    world.free();
  }
});

it("does not fire on a fast predictive bounce that never reaches the switch envelope", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.064, 0, 0)
        .setLinvel(-12, 0, 0)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.7),
      body,
    );
    const motion = {
      from: body.translation(),
      velocity: body.linvel(),
      dt: world.timestep,
    };
    world.step();
    let impulse = 0;
    world.contactPair(bumper.collider, collider, (manifold) => {
      for (let i = 0; i < manifold.numContacts(); i++)
        impulse += Math.max(0, manifold.contactImpulse(i));
    });
    expect(impulse).toBeGreaterThan(0);
    expect(body.translation().x - 0.0485).toBeGreaterThan(0.0003);
    expect(
      bumper.contacts(world, [{ id: "ball", body, collider, motion }]),
    ).toEqual([]);
  } finally {
    world.free();
  }
});

it.each([
  [480, 0.076],
  [960, 0.056],
])(
  "witnesses a fast grazing impact at %s Hz after rebound beyond the envelope",
  (rate, startX) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / rate;
    try {
      const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(startX, 0, 0.048)
          .setLinvel(-12, 0, 0)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.7),
        body,
      );
      let sweptHit = false;
      for (let step = 0; step < 12; step++) {
        const motion = {
          from: body.translation(),
          velocity: body.linvel(),
          dt: world.timestep,
        };
        world.step();
        for (const contact of bumper.contacts(world, [
          { id: "ball", body, collider, motion },
        ])) {
          const p = body.translation();
          if (
            Math.hypot(p.x, p.z) - 0.0485 > 0.0003 &&
            bumper.fire(step, contact)
          )
            sweptHit = true;
        }
      }
      expect(sweptHit).toBe(true);
    } finally {
      world.free();
    }
  },
);

it("does not fire through an intervening solid during a predictive impact", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.0005, 0.02, 0.02)
        .setTranslation(0.037, 0, 0)
        .setRestitution(0.7),
    );
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.057, 0, 0)
        .setLinvel(-12, 0, 0)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.7),
      body,
    );
    const motion = {
      from: body.translation(),
      velocity: body.linvel(),
      dt: world.timestep,
    };
    world.step();
    expect(body.translation().x - 0.0485).toBeGreaterThan(0.0003);
    expect(
      bumper.contacts(world, [{ id: "ball", body, collider, motion }]),
    ).toEqual([]);
  } finally {
    world.free();
  }
});

it.each(["support", "sensor", "filtered"] as const)(
  "does not let a %s suppress a fast grazing impact",
  (kind) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 960;
    try {
      const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
      const obstruction =
        kind === "support"
          ? RAPIER.ColliderDesc.cuboid(0.2, 0.01, 0.2).setTranslation(
              0,
              -0.0235,
              0,
            )
          : RAPIER.ColliderDesc.cuboid(0.0005, 0.02, 0.02).setTranslation(
              0.037,
              0,
              0,
            );
      if (kind === "sensor") obstruction.setSensor(true);
      if (kind === "filtered") obstruction.setCollisionGroups(0x00010000);
      world.createCollider(obstruction);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(0.056, 0, 0.048)
          .setLinvel(-12, 0, 0)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.7),
        body,
      );
      let fired = false;
      for (let step = 0; step < 12; step++) {
        const motion = {
          from: body.translation(),
          velocity: body.linvel(),
          dt: world.timestep,
        };
        world.step();
        for (const contact of bumper.contacts(world, [
          { id: "ball", body, collider, motion },
        ]))
          if (bumper.fire(step, contact)) fired = true;
      }
      expect(fired).toBe(true);
    } finally {
      world.free();
    }
  },
);

it("does not skip a blocking wall joined to a tangent floor mesh", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
    const y = -0.01349,
      x = 0.0375;
    world.createCollider(
      RAPIER.ColliderDesc.trimesh(
        new Float32Array([
          -0.3,
          y,
          -0.3,
          -0.3,
          y,
          0.3,
          0.3,
          y,
          0.3,
          0.3,
          y,
          -0.3,
          x,
          -0.02,
          -0.02,
          x,
          0.02,
          -0.02,
          x,
          0.02,
          0.02,
          x,
          -0.02,
          0.02,
        ]),
        new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]),
      ),
    );
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.057, 0, 0)
        .setLinvel(-12, 0, 0)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.7),
      body,
    );
    const motion = {
      from: body.translation(),
      velocity: body.linvel(),
      dt: world.timestep,
    };
    world.step();
    expect(body.translation().x - 0.0485).toBeGreaterThan(0.0003);
    expect(
      bumper.contacts(world, [{ id: "ball", body, collider, motion }]),
    ).toEqual([]);
  } finally {
    world.free();
  }
});

it("does not fire through an intervening moving wall", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
    const wall = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        0.04,
        0,
        0.012,
      ),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.0005, 0.02, 0.008).setRestitution(0.7),
      wall,
    );
    wall.setNextKinematicTranslation({ x: 0.04, y: 0, z: 0.027 });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.055, 0, 0)
        .setLinvel(-12, 0, 0)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.7),
      body,
    );
    const motion = {
      from: body.translation(),
      velocity: body.linvel(),
      dt: world.timestep,
    };
    world.step();
    expect(
      Math.hypot(body.translation().x, body.translation().z) - 0.0485,
    ).toBeGreaterThan(0.0003);
    expect(
      bumper.contacts(world, [{ id: "ball", body, collider, motion }]),
    ).toEqual([]);
  } finally {
    world.free();
  }
});

it("does not fire through a thin plate inside switch slop", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.00004, 0.02, 0.02)
        .setTranslation(0.03505, 0, 0)
        .setRestitution(0.7),
    );
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.05, 0, 0)
        .setLinvel(-3, 0, 0)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setRestitution(0.7),
      body,
    );
    const motion = {
      from: body.translation(),
      velocity: body.linvel(),
      dt: world.timestep,
    };
    world.step();
    let impulse = 0;
    world.contactPair(bumper.collider, collider, (manifold) => {
      for (let i = 0; i < manifold.numContacts(); i++)
        impulse += Math.max(0, manifold.contactImpulse(i));
    });
    const gap = body.translation().x - 0.0485;
    expect(impulse).toBeGreaterThan(0);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(0.0003);
    expect(
      bumper.contacts(world, [{ id: "ball", body, collider, motion }]),
    ).toEqual([]);
  } finally {
    world.free();
  }
});

it("searches a genuinely touching stationary ball without manufacturing a scoring impact", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.0484, 0, 0)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    const ball = { id: "ball", body, collider };
    for (let step = 0; step < 10; step++) world.step();
    let impulse = 0;
    world.contactPair(bumper.collider, collider, (manifold) => {
      for (let i = 0; i < manifold.numContacts(); i++)
        impulse += Math.max(0, manifold.contactImpulse(i));
    });
    expect(impulse).toBe(0);
    expect(bumper.collider.contactCollider(collider, 0)!.distance).toBeLessThan(
      0,
    );
    expect(bumper.contacts(world, [ball], false)).toEqual([]);
    const before = bumper.replayState();
    const contact = bumper.searchContact(world, ball);
    expect(contact).not.toBeNull();
    expect(bumper.replayState()).toEqual(before);
    const bumperTypes = bumper.collider.activeCollisionTypes();
    const ballTypes = collider.activeCollisionTypes();
    bumper.collider.setActiveCollisionTypes(
      RAPIER.ActiveCollisionTypes.DYNAMIC_DYNAMIC,
    );
    collider.setActiveCollisionTypes(
      RAPIER.ActiveCollisionTypes.DYNAMIC_DYNAMIC,
    );
    expect(bumper.searchContact(world, ball)).toBeNull();
    bumper.collider.setActiveCollisionTypes(bumperTypes);
    expect(bumper.searchContact(world, ball)).not.toBeNull();
    collider.setActiveCollisionTypes(ballTypes);
    collider.setSensor(true);
    expect(bumper.searchContact(world, ball)).toBeNull();
    collider.setSensor(false);
    expect(bumper.fire(240, contact!)).toBe(true);
    expect(body.linvel().x).toBeGreaterThan(0);
  } finally {
    world.free();
  }
});

it("does not search from a stale collider pose after its ball moves", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const bumper = new PopBumper(world, "pop", { x: 0, y: 0, z: 0 });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(0.0484, 0, 0),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    const ball = { id: "ball", body, collider };
    world.step();
    expect(bumper.searchContact(world, ball)).not.toBeNull();
    body.setTranslation({ x: 0.2, y: 0, z: 0 }, true);
    expect(bumper.searchContact(world, ball)).toBeNull();
  } finally {
    world.free();
  }
});
