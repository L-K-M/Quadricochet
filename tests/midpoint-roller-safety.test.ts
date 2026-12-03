import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { MidpointRollerLab } from "../src/physics/midpoint-roller-lab";
import { SideKicker } from "../src/physics/side-kicker";
import { crownHeight } from "../src/table/crown";

beforeAll(async () => {
  await RAPIER.init();
});
function fixture() {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  const lab = new MidpointRollerLab(world, 1, new SideKicker(world, 1));
  const ball = (id: string, x: number, z: number, vx = 0, vz = 0) => {
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(x, 0.06, z)
        .setLinvel(vx, 0, vz),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    return { id, body, collider };
  };
  return { world, lab, ball };
}
function expectHeld(lab: MidpointRollerLab) {
  for (const stop of lab.stops)
    expect(stop.body.nextTranslation()).toEqual(stop.body.translation());
  for (const body of lab.bodies) expect(body.angvel().y).toBe(0);
}

it("disarms queued blades and rollers before rejecting duplicate traffic", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1744, 0.075);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    expect(lab.stops[1].body.nextTranslation()).not.toEqual(
      lab.stops[1].body.translation(),
    );
    expect(() => lab.step(0, [a, a])).toThrow();
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("does not transfer a reservation to a replacement body with the same ID", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("same", 1.1744, 0.075),
      b = ball("same", 1.1744, -0.08);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    expect(() => lab.step(0, [b])).toThrow();
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("holds a blade for a ball predicted to enter the center from open play", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1744, 0.075),
      traffic = ball("traffic", 1.12, 0.04, 1, -0.2);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a, traffic]);
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("does not energize a bank touching an unreserved follower", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1744, 0.075),
      follower = ball("follower", 1.1744, 0.1207);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a, follower]);
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("holds when a reserved ball is omitted but still exists in the world", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1744, 0.075);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    expect(() => lab.step(0, [])).toThrow(/owner is missing/);
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("rejects a stale body/collider pose and cancels a previously queued blade", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1744, 0.075);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    a.body.setTranslation({ x: 1.15, y: 0.06, z: 0.075 }, true);
    expect(() => lab.step(0, [a])).toThrow();
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("does not grant a ball filtered out of roller collisions", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1744, 0.075);
    a.collider.setCollisionGroups(0x00020000);
    world.propagateModifiedBodyPositionsToColliders();
    expect(() => lab.step(0, [a])).toThrow(/cannot collide/);
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("disarms on malformed traffic and on an invalid world timestep", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1744, 0.075);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    expect(() => lab.step(0, [null as never])).toThrow();
    expectHeld(lab);
    lab.bodies[0].setAngvel({ x: 0, y: 200, z: 0 }, true);
    world.timestep = 0;
    expect(() => lab.step(0, [a])).toThrow(/timestep/);
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("holds powered hardware if a protective stop or roller is disabled", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1744, 0.075);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    lab.stops[1].body.setTranslation({ x: 1.1784, y: 0.14, z: 0.037 }, true);
    lab.stops[1].body.setNextKinematicTranslation({
      x: 1.1784,
      y: 0.14,
      z: 0.037,
    });
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    expect(lab.bodies.some((body) => body.angvel().y !== 0)).toBe(true);
    lab.stops[0].collider.setEnabled(false);
    expect(() => lab.step(0, [a])).toThrow(/stop/);
    expectHeld(lab);
    lab.stops[0].collider.setEnabled(true);
    lab.rollers[0].setEnabled(false);
    expect(() => lab.step(0, [a])).toThrow(/roller/);
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("retains the same reservation until the full ball reaches open play", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1745, 0);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    expect(lab.center.replayState().coil.nextTick).toBeGreaterThan(0);
    a.body.setTranslation({ x: 1.135, y: 0.06, z: 0 }, true);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(1, [a]);
    expectHeld(lab);
    a.body.setTranslation({ x: 1.1744, y: 0.06, z: 0.075 }, true);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(2, [a]);
    // The same token has not established the inward handoff; the blade
    // cannot reopen as though this were a new reservation.
    expect(lab.stops[1].body.nextTranslation()).toEqual(
      lab.stops[1].body.translation(),
    );
  } finally {
    world.free();
  }
});

it("rejects a filtered protective blade and stops a powered bank", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1744, 0.075);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    lab.stops[1].body.setTranslation({ x: 1.1784, y: 0.14, z: 0.037 }, true);
    lab.stops[1].body.setNextKinematicTranslation({
      x: 1.1784,
      y: 0.14,
      z: 0.037,
    });
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    expect(lab.bodies.some((body) => body.angvel().y !== 0)).toBe(true);
    lab.stops[0].collider.setCollisionGroups(0x00020000);
    expect(() => lab.step(1, [a])).toThrow(/cannot collide/);
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("rejects moving roller housings and a rotated center pad", () => {
  const { world, lab } = fixture();
  try {
    lab.bodies[0].setLinvel({ x: -1, y: 0, z: 0 }, true);
    expect(() => lab.step(0, [])).toThrow(/roller geometry/);
    expectHeld(lab);
    expect(lab.bodies[0].linvel()).toEqual({ x: 0, y: 0, z: 0 });
    lab.center.requireCollider().setRotation({
      x: Math.SQRT1_2,
      y: 0,
      z: 0,
      w: Math.SQRT1_2,
    });
    expect(() => lab.step(0, [])).toThrow(/center pad geometry/);
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it.each([-0.5, 0.5])(
  "never clears a target at unsupported height %s",
  (height) => {
    const { world, lab, ball } = fixture();
    try {
      const a = ball("a", 1.1745, 0);
      world.propagateModifiedBodyPositionsToColliders();
      lab.step(0, [a]);
      expect(lab.center.replayState().coil.nextTick).toBeGreaterThan(0);
      a.body.setTranslation({ x: 0.8, y: height, z: 0 }, true);
      a.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      world.propagateModifiedBodyPositionsToColliders();
      for (let i = 0; i < 480; i++) {
        world.step();
        lab.step(1 + Math.floor(i / 2), [a]);
      }
      expect(lab.replayState().owner).toBe("a");
    } finally {
      world.free();
    }
  },
);

it("releases only after the pulsed token is physically supported in open play", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const height = crownHeight(0.8, 0);
    const floor = world.createCollider(
      RAPIER.ColliderDesc.cuboid(1, 0.05, 1).setTranslation(
        0,
        height - 0.05,
        0,
      ),
    );
    const lab = new MidpointRollerLab(world, 1, new SideKicker(world, 1), {
      support: floor,
    });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(1.1745, 0.06, 0),
    );
    const collider = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
      body,
    );
    const a = { id: "a", body, collider };
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    expect(lab.center.replayState().coil.nextTick).toBeGreaterThan(0);
    body.setTranslation({ x: 0.8, y: height + 0.01345, z: 0 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    world.propagateModifiedBodyPositionsToColliders();
    for (let i = 0; i < 600; i++) {
      world.step();
      lab.step(1 + Math.floor(i / 2), [a]);
    }
    expect(lab.replayState().owner).toBeNull();
  } finally {
    world.free();
  }
});

it("rejects unauthorized roller spin when no bank is granted", () => {
  const { world, lab } = fixture();
  try {
    lab.bodies[0].setAngvel({ x: 0, y: 200, z: 0 }, true);
    expect(() => lab.step(0, [])).toThrow(/roller geometry/);
    expectHeld(lab);
  } finally {
    world.free();
  }
});

it("does not accept a fixed support excluded by active collision types", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const height = crownHeight(0.8, 0),
      parent = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(0, height - 0.05, 0),
      );
    const floor = world.createCollider(
      RAPIER.ColliderDesc.cuboid(1, 0.05, 1).setActiveCollisionTypes(
        RAPIER.ActiveCollisionTypes.DYNAMIC_KINEMATIC,
      ),
      parent,
    );
    const lab = new MidpointRollerLab(world, 1, new SideKicker(world, 1), {
      support: floor,
    });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(1.1745, 0.06, 0),
    );
    const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      ),
      a = { id: "a", body, collider };
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    body.setTranslation({ x: 0.8, y: height + 0.01345, z: 0 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    collider.setActiveCollisionTypes(
      RAPIER.ActiveCollisionTypes.DYNAMIC_KINEMATIC,
    );
    world.propagateModifiedBodyPositionsToColliders();
    for (let i = 0; i < 500; i++) {
      world.step();
      lab.step(1 + Math.floor(i / 2), [a]);
    }
    expect(lab.replayState().owner).toBe("a");
  } finally {
    world.free();
  }
});

it("does not complete clearance on a stale fixed-parent support", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const height = crownHeight(0.8, 0),
      parent = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(0, height - 0.05, 0),
      );
    const floor = world.createCollider(
      RAPIER.ColliderDesc.cuboid(1, 0.05, 1),
      parent,
    );
    const lab = new MidpointRollerLab(world, 1, new SideKicker(world, 1), {
      support: floor,
    });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(1.1745, 0.06, 0),
    );
    const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      ),
      a = { id: "a", body, collider };
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    body.setTranslation({ x: 0.8, y: height + 0.01345, z: 0 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    world.propagateModifiedBodyPositionsToColliders();
    for (let i = 0; i < 479; i++) {
      world.step();
      lab.step(1 + Math.floor(i / 2), [a]);
    }
    expect(lab.replayState().ownerClearSteps).toBe(479);
    parent.setTranslation({ x: 0, y: height + 0.45, z: 0 }, true);
    lab.step(240, [a]);
    expect(lab.replayState().owner).toBe("a");
    expect(lab.replayState().ownerClearSteps).toBe(0);
  } finally {
    world.free();
  }
});

it("does not accept a physically supported floor below the playfield", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const floor = world.createCollider(
      RAPIER.ColliderDesc.cuboid(1, 0.05, 1).setTranslation(0, -0.55, 0),
    );
    const lab = new MidpointRollerLab(world, 1, new SideKicker(world, 1), {
      support: floor,
    });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(1.1745, 0.06, 0),
    );
    const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      ),
      a = { id: "a", body, collider };
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    body.setTranslation({ x: 0.8, y: -0.48655, z: 0 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    world.propagateModifiedBodyPositionsToColliders();
    for (let i = 0; i < 500; i++) {
      world.step();
      lab.step(1 + Math.floor(i / 2), [a]);
    }
    expect(lab.replayState().owner).toBe("a");
  } finally {
    world.free();
  }
});

it("withdraws an uncommitted outer grant when another ball returns inside", () => {
  const { world, lab, ball } = fixture();
  try {
    const outer = ball("outer", 1.1744, 0.075);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [outer]);
    lab.stops[1].body.setTranslation({ x: 1.1784, y: 0.14, z: 0.037 }, true);
    lab.stops[1].body.setNextKinematicTranslation({
      x: 1.1784,
      y: 0.14,
      z: 0.037,
    });
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [outer]);
    const inner = ball("inner", 1.1744, -0.018);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(1, [outer, inner]);
    expect(lab.replayState().owner).toBe("outer");
    expect(lab.replayState().withdrawingGrant).toBe(true);
    expect(lab.stops[1].body.nextTranslation().y).toBeLessThan(
      lab.stops[1].body.translation().y,
    );
    for (const body of lab.bodies) expect(body.angvel().y).toBe(0);
    for (let i = 0; i < 150 && lab.replayState().owner; i++) {
      world.step();
      lab.step(1 + Math.floor((i + 1) / 2), [outer, inner]);
    }
    expect(lab.stops[1].openness).toBeLessThan(0.001);
    expect(lab.replayState().owner).toBeNull();
  } finally {
    world.free();
  }
});

it("does not release after an initially contacted support moves away", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const height = crownHeight(0.8, 0),
      parent = world.createRigidBody(
        RAPIER.RigidBodyDesc.fixed().setTranslation(0, height - 0.05, 0),
      );
    const floor = world.createCollider(
      RAPIER.ColliderDesc.cuboid(1, 0.05, 1),
      parent,
    );
    const lab = new MidpointRollerLab(world, 1, new SideKicker(world, 1), {
      support: floor,
    });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(1.1745, 0.06, 0),
    );
    const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      ),
      a = { id: "a", body, collider };
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a]);
    body.setTranslation({ x: 0.8, y: height + 0.0134, z: 0 }, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    world.propagateModifiedBodyPositionsToColliders();
    world.step();
    lab.step(1, [a]);
    expect(lab.replayState().ownerSawSupport).toBe(true);
    parent.setTranslation({ x: 0, y: height - 0.55, z: 0 }, true);
    for (let i = 0; i < 500; i++) {
      world.step();
      lab.step(1 + Math.floor((i + 1) / 2), [a]);
    }
    expect(lab.replayState().owner).toBe("a");
  } finally {
    world.free();
  }
});

it("powers only the inner bank while the armed stop holds an outer follower", () => {
  const { world, lab, ball } = fixture();
  try {
    const inner = ball("a", 1.1745, 0.018),
      follower = ball("b", 1.1744, 0.063);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [inner, follower]);
    expect(lab.replayState().owner).toBe("a");
    expect(
      lab.bodies.some(
        (body) =>
          Math.abs(body.translation().z) < 0.034 && body.angvel().y !== 0,
      ),
    ).toBe(true);
    expect(
      lab.bodies
        .filter((body) => Math.abs(body.translation().z) >= 0.034)
        .every((body) => body.angvel().y === 0),
    ).toBe(true);
    for (const stop of lab.stops)
      expect(stop.body.nextTranslation()).toEqual(stop.body.translation());
  } finally {
    world.free();
  }
});

it("redirects an inner reservation when the same ball crosses the center seam", () => {
  const { world, lab, ball } = fixture();
  try {
    const a = ball("a", 1.1745, 0.018),
      follower = ball("b", 1.1744, 0.063);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a, follower]);
    expect(lab.replayState().ownerEnd).toBe(1);
    a.body.setTranslation({ x: 1.1745, y: 0.06, z: -0.018 }, true);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [a, follower]);
    expect(lab.replayState().owner).toBe("a");
    expect(lab.replayState().ownerEnd).toBe(-1);
    expect(
      lab.bodies.some(
        (body) => body.translation().z < 0 && body.angvel().y !== 0,
      ),
    ).toBe(true);
    expect(
      lab.bodies
        .filter((body) => body.translation().z > 0)
        .every((body) => body.angvel().y === 0),
    ).toBe(true);
  } finally {
    world.free();
  }
});

it("keeps a moving owner reserved while an open stop withdraws", () => {
  const { world, lab, ball } = fixture();
  try {
    const outer = ball("outer", 1.1744, 0.075);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [outer]);
    lab.stops[1].body.setTranslation({ x: 1.1784, y: 0.14, z: 0.037 }, true);
    lab.stops[1].body.setNextKinematicTranslation({
      x: 1.1784,
      y: 0.14,
      z: 0.037,
    });
    outer.body.setTranslation({ x: 1.1744, y: 0.06, z: 0.0521 }, true);
    outer.body.setLinvel({ x: 0, y: 0, z: -1.5 }, true);
    const inner = ball("inner", 1.15, 0);
    world.propagateModifiedBodyPositionsToColliders();
    lab.step(0, [outer, inner]);
    expect(lab.replayState().withdrawingGrant).toBe(true);
    for (let i = 0; i < 12; i++) {
      world.step();
      lab.step(1 + Math.floor(i / 2), [outer, inner]);
      if (lab.stops[1].openness > 0.001)
        expect(lab.replayState().owner).toBe("outer");
    }
  } finally {
    world.free();
  }
});
