import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { SideKicker } from "../src/physics/side-kicker";
import { crownHeight } from "../src/table/crown";
beforeAll(async () => {
  await RAPIER.init();
});
describe("physical side kicker", () => {
  it("rejects a switch region outside its physical face", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    try {
      for (const switchBottom of [-0.001, 0.12, NaN])
        expect(() => new SideKicker(world, -1, { switchBottom })).toThrow();
    } finally {
      world.free();
    }
  });
  it("alternates coil cycles between two persistent contacts", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const kicker = new SideKicker(world, -1);
      const balls = [-0.1, 0.1].map((z, index) => {
        const body = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic().setTranslation(-1.1746, 0.06, z),
        );
        const collider = world.createCollider(
          RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
          body,
        );
        return { id: `ball-${index}`, body, collider, z };
      });
      world.step();
      kicker.step(world, 0, balls);
      expect(balls[0].body.linvel().x).toBeGreaterThan(0.5);
      for (const ball of balls) {
        ball.body.setTranslation({ x: -1.1746, y: 0.06, z: ball.z }, true);
        ball.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      world.step();
      kicker.step(world, 240, balls);
      expect(balls[1].body.linvel().x).toBeGreaterThan(0.5);
      expect(kicker.replayState().lastBallId).toBe("ball-1");
    } finally {
      world.free();
    }
  });
  it("only energizes a ball touching its rail", () => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / 480;
    try {
      const kicker = new SideKicker(world, -1);
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-1.1744, 0.06, 0)
          .setCcdEnabled(true),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      kicker.step(world, 0, [{ id: "ball", body, collider }]);
      expect(body.linvel().x).toBe(0);
      body.setTranslation({ x: -1.1746, y: 0.06, z: 0 }, true);
      for (let i = 0; i < 5; i++) {
        world.step();
        kicker.step(world, i, [{ id: "ball", body, collider }]);
      }
      expect(body.linvel().x).toBeGreaterThan(0.5);
    } finally {
      world.free();
    }
  });
});

it("does not fire on a speculative separated solver contact", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 960;
  try {
    const kicker = new SideKicker(world, -1);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(-1.15, 0.06, 0)
        .setLinvel(-6, 0, 0)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    let speculative = false;
    for (let step = 0; step < 20; step++) {
      world.step();
      let solver = false;
      world.contactPair(kicker.requireCollider(), collider, (m) => {
        solver ||= m.numSolverContacts() > 0;
      });
      const gap = body.translation().x - (-1.188 + 0.0135);
      if (solver && gap > 0.001) {
        speculative = true;
        const before = body.linvel();
        kicker.step(world, step, [{ id: "ball", body, collider }]);
        expect(body.linvel().x).toBeCloseTo(before.x, 6);
        break;
      }
    }
    expect(speculative).toBe(true);
  } finally {
    world.free();
  }
});

it("does not kick a stationary ball on a separated speculative contact", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const kicker = new SideKicker(world, -1);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(-1.17, 0.06, 0)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    world.step();
    let solver = false,
      impulse = 0;
    world.contactPair(kicker.requireCollider(), collider, (m) => {
      solver ||= m.numSolverContacts() > 0;
      for (let i = 0; i < m.numContacts(); i++)
        impulse += Math.max(0, m.contactImpulse(i));
    });
    expect(solver).toBe(true);
    expect(impulse).toBe(0);
    expect(
      kicker.requireCollider().contactCollider(collider, 0.05)!.distance,
    ).toBeGreaterThan(0.004);
    kicker.step(world, 0, [{ id: "ball", body, collider }]);
    expect(body.linvel().x).toBe(0);
  } finally {
    world.free();
  }
});

it("does not kick a ball touching the back of its rail", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const kicker = new SideKicker(world, -1);
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(-1.2114, 0.06, 0)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    world.step();
    const contact = kicker.requireCollider().contactCollider(collider, 0);
    expect(contact).not.toBeNull();
    expect(contact!.normal1.x).toBeLessThan(-0.5);
    const before = body.linvel();
    kicker.step(world, 0, [{ id: "ball", body, collider }]);
    expect(body.linvel().x).toBeCloseTo(before.x, 6);
  } finally {
    world.free();
  }
});

it.each([2, 4])(
  "uses a raised physical switch without firing on a lower contact at %s microsteps",
  (microsteps) => {
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    world.timestep = 1 / (240 * microsteps);
    try {
      const kicker = new SideKicker(world, -1, { switchBottom: 0.03 });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(-1.1746, 0.015, 0)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      world.step();
      expect(
        kicker.requireCollider().contactCollider(collider, 0),
      ).not.toBeNull();
      const before = body.linvel();
      kicker.step(world, 0, [{ id: "ball", body, collider }]);
      expect(body.linvel().x).toBeCloseTo(before.x, 6);
      expect(kicker.replayState().lastBallId).toBeNull();
      body.setTranslation({ x: -1.1746, y: 0.06, z: 0 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      world.step();
      kicker.step(world, 1, [{ id: "ball", body, collider }]);
      expect(body.linvel().x).toBeGreaterThan(0.5);
      expect(kicker.replayState().lastBallId).toBe("ball");
    } finally {
      world.free();
    }
  },
);

it("senses a ball resting at a perimeter midpoint but not one in the air above it", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const kicker = new SideKicker(world, 1, {
      axis: "z",
      pockets: false,
      halfLength: 0.1,
      maxSpeed: 0.1,
      colliderFree: true,
      senseRadius: 0.02,
    });
    const z = 0.6615,
      resting = crownHeight(0, z) + 0.0135;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0, resting + 0.2, z)
        .setCanSleep(false),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    const ball = [{ id: "ball", body, collider }];
    kicker.step(world, 0, ball);
    expect(body.linvel().z).toBe(0);
    body.setTranslation({ x: 0, y: resting, z }, true);
    kicker.step(world, 1, ball);
    expect(body.linvel().z).toBeLessThan(-0.5);
  } finally {
    world.free();
  }
});
