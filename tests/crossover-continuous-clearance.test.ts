import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
beforeAll(async () => {
  await RAPIER.init();
});
it("keeps continuous-inlet guides clear of stationary hardware while selecting routes", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    const gates = [...lab.inlets, ...lab.outlets];
    for (const gate of gates) gate.requestOpen(true);
    for (let i = 0; i < 60; i++) {
      for (const gate of gates) gate.step(world.timestep, []);
      world.step();
    }
    for (let route = 0; route < 4; route++) {
      lab.selectGuide(route);
      for (let step = 0; step < 160; step++) {
        lab.stepGuide(world.timestep, []);
        world.step();
        for (const guide of lab.guideColliders()) {
          const overlaps: number[] = [];
          world.forEachCollider((other) => {
            if (
              other.handle !== guide.handle &&
              other.parent()?.handle !== guide.parent()?.handle &&
              guide.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              overlaps.push(other.handle);
          });
          expect(overlaps).toEqual([]);
        }
      }
    }
  } finally {
    world.free();
  }
}, 30000);
it("blocks a raised guide sweep for an airborne ball outside the deck envelope", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, {
      guideIntercept: 0.065,
      guideOffset: 0.04,
    });
    lab.selectGuide(1);
    const point = { x: 0.19, y: 0.39, z: 0.24 };
    expect(
      lab.stepGuide(world.timestep, [
        { from: point, to: point, radius: 0.0135 },
      ]),
    ).toBe(true);
    expect(lab.guideReady).toBe(false);
  } finally {
    world.free();
  }
});
it("rejects guide geometry beyond the protected sweep envelope", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    expect(
      () => new CrossoverLab(world, { guideIntercept: 0.1, guideOffset: 0.08 }),
    ).toThrow();
  } finally {
    world.free();
  }
});
it("rejects an inlet height that does not match the welded geometry", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    expect(
      () =>
        new CrossoverLab(world, {
          continuousInlets: true,
          inletStartHeight: 0.25,
        }),
    ).toThrow(/height/);
    expect(
      () =>
        new CrossoverLab(world, {
          continuousInlets: true,
          inletStartHeight: 0.24,
        }),
    ).toThrow(/height/);
    expect(world.colliders.len()).toBe(0);
  } finally {
    world.free();
  }
});
it("rejects invalid cover options before creating physics objects", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    for (const fraction of [-0.01, 1.01, Infinity, NaN])
      expect(
        () =>
          new CrossoverLab(world, {
            continuousInlets: true,
            inletCoverFraction: fraction,
          }),
      ).toThrow(/cover fraction/);
    expect(() => new CrossoverLab(world, { inletCoverFraction: 0.95 })).toThrow(
      /cover fraction/,
    );
    expect(world.colliders.len()).toBe(0);
    expect(world.bodies.len()).toBe(0);
  } finally {
    world.free();
  }
});
it("stops the reproduced airborne approach at a closed inlet", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(-0.18, 0.292, -0.14)
        .setLinvel(3, 0, 3)
        .setCcdEnabled(true),
    );
    world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135).setMass(0.08).setFriction(0.1),
      body,
    );
    for (let step = 0; step < 48; step++) {
      world.step();
      expect(body.translation().x).toBeLessThan(-0.15);
      expect(lab.inlets[0].openness).toBeLessThan(1e-5);
    }
  } finally {
    world.free();
  }
});
it("stops the reproduced airborne approach over a closed outlet", () => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(0.2, 0.35, 0.19)
        .setLinvel(-12, 0, 0)
        .setCcdEnabled(true),
    );
    world.createCollider(RAPIER.ColliderDesc.ball(0.0135).setMass(0.08), body);
    for (let step = 0; step < 48; step++) {
      world.step();
      expect(body.translation().x).toBeGreaterThan(0.15);
      expect(lab.outlets[2].openness).toBeLessThan(1e-5);
    }
  } finally {
    world.free();
  }
});
it.each(
  ([-1, 1] as const).flatMap((sx) => [480, 960].map((hz) => [sx, hz] as const)),
)(
  "blocks an airborne ball over the closed central divider on side %s at %s Hz",
  (sx, hz) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / hz;
    try {
      new CrossoverLab(world, { continuousInlets: true });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx * 0.185, 0.295, 0)
          .setLinvel(-sx * 6, 0, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      for (let step = 0; step < hz / 10; step++) {
        world.step();
        expect(body.translation().x * sx).toBeGreaterThan(0.15);
      }
    } finally {
      world.free();
    }
  },
);
it.each(
  ([-1, 1] as const).flatMap((sx) =>
    ([-1, 1] as const).flatMap((sz) =>
      [1, 12].flatMap((speed) =>
        [480, 960].map((hz) => [sx, sz, speed, hz] as const),
      ),
    ),
  ),
)(
  "blocks the closed divider seam from %s,%s at %s m/s and %s Hz",
  (sx, sz, speed, hz) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / hz;
    try {
      new CrossoverLab(world, { continuousInlets: true });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx * 0.2, 0.235, sz * 0.077)
          .setLinvel(-sx * speed, 0, 0)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      for (let step = 0; step < hz / 10; step++) {
        world.step();
        expect(body.translation().x * sx).toBeGreaterThan(0.15);
      }
    } finally {
      world.free();
    }
  },
);
it.each(
  [0.35, 0.385, 0.42, 0.435].flatMap((y) =>
    [1, 6, 12].flatMap((speed) =>
      ([-1, 1] as const).flatMap((sx) =>
        ([-1, 1] as const).map((sz) => [y, speed, sx, sz] as const),
      ),
    ),
  ),
)(
  "blocks an airborne approach at height %s and speed %s on inlet %s,%s",
  (y, speed, sx, sz) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      new CrossoverLab(world, { continuousInlets: true });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(sx * 0.2, y, sz * 0.14)
          .setLinvel((-sx * speed) / Math.SQRT2, 0, (-sz * speed) / Math.SQRT2)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135).setMass(0.08),
        body,
      );
      for (let step = 0; step < 48; step++) {
        world.step();
        expect(body.translation().x * sx).toBeGreaterThan(0.15);
      }
    } finally {
      world.free();
    }
  },
);
it("keeps each pusher clear of hardware with the welded inlets", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    const gates = [...lab.inlets, ...lab.outlets];
    for (const gate of gates) gate.requestOpen(true);
    for (let i = 0; i < 60; i++) {
      for (const gate of gates) gate.step(world.timestep, []);
      world.step();
    }
    for (let route = 0; route < 4; route++) {
      lab.selectGuide(route);
      for (let i = 0; i < 160; i++) {
        lab.stepGuide(world.timestep, []);
        world.step();
      }
      const pusher = lab.pocketPushers[route];
      pusher.stage();
      for (let i = 0; i < 500; i++) {
        if (pusher.phase === "staged") pusher.drive();
        pusher.step(world.timestep, []);
        world.step();
        const overlaps: number[] = [];
        world.forEachCollider((other) => {
          if (
            other.handle !== pusher.collider.handle &&
            pusher.collider.intersectsShape(
              other.shape,
              other.translation(),
              other.rotation(),
            )
          )
            overlaps.push(other.handle);
        });
        expect(overlaps).toEqual([]);
        if (pusher.phase === "parked") break;
      }
      expect(pusher.phase).toBe("parked");
    }
  } finally {
    world.free();
  }
}, 30000);
it("keeps continuous inlets clear of outlet trough hardware", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    for (const inlet of lab.inletTracks.flat())
      for (const outlet of lab.outletTracks.flat())
        expect(
          inlet.collider.intersectsShape(
            outlet.collider.shape,
            outlet.collider.translation(),
            outlet.collider.rotation(),
          ),
        ).toBe(false);
  } finally {
    world.free();
  }
});
it("keeps metering stops clear of stationary hardware during their full strokes", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = 1 / 480;
  try {
    const lab = new CrossoverLab(world, { continuousInlets: true });
    const gates = [...lab.inlets, ...lab.outlets];
    for (const open of [true, false]) {
      for (const gate of gates) gate.requestOpen(open);
      for (let step = 0; step < 60; step++) {
        for (const gate of gates) gate.step(world.timestep, []);
        world.step();
        for (const gate of gates) {
          const overlaps: number[] = [];
          world.forEachCollider((other) => {
            if (
              other.handle !== gate.collider.handle &&
              gate.collider.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              overlaps.push(other.handle);
          });
          expect(overlaps).toEqual([]);
        }
      }
    }
  } finally {
    world.free();
  }
}, 30000);
