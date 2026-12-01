import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { CrossoverLab } from "../src/physics/crossover-lab";
import {
  PLAYFIELD_FRICTION,
  PLAYFIELD_RESTITUTION,
} from "../src/simulation/physics/crownWorld";
import {
  buildCrossoverUpstreamGuard,
  crossoverGuardFrame,
} from "../src/physics/crossover-upstream-guard";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [480, 960].map((hz) => [player, hz] as const),
  ),
)("stops a direct 12 m/s guard impact at corner %s, %s Hz", (player, hz) => {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / hz;
  try {
    new CrossoverLab(world, {
      continuousInlets: true,
      inletCoverFraction: 0.95,
    });
    const guard = buildCrossoverUpstreamGuard(world, player),
      frame = crossoverGuardFrame(player);
    const start = frame.toWorld({ x: -0.019, y: 0.27, z: 0 });
    world.forEachCollider((other) => {
      const contact = other.contactShape(
        new RAPIER.Ball(0.0135),
        start,
        { x: 0, y: 0, z: 0, w: 1 },
        0,
      );
      expect(contact?.distance ?? 0).toBeGreaterThanOrEqual(-0.0001);
    });
    const velocity = frame.vectorToWorld({ x: 12, y: 0, z: 0 });
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(start.x, start.y, start.z)
        .setLinvel(velocity.x, velocity.y, velocity.z)
        .setCcdEnabled(true)
        .setCanSleep(false),
    );
    const ball = world.createCollider(
      RAPIER.ColliderDesc.ball(0.0135)
        .setMass(0.08)
        .setFriction(PLAYFIELD_FRICTION)
        .setRestitution(PLAYFIELD_RESTITUTION),
      body,
    );
    let contact = false,
      impactSpeed = 0;
    for (let step = 0; step < hz; step++) {
      const speed = frame.vectorToLocal(body.linvel()).x;
      world.step();
      world.contactPair(guard.collider, ball, (manifold) => {
        for (let i = 0; i < manifold.numContacts(); i++)
          if (manifold.contactImpulse(i) > 0 && !contact) {
            contact = true;
            impactSpeed = speed;
          }
      });
      const p = frame.toLocal(body.translation());
      expect(p.x).toBeLessThan(0.0165);
      if (p.x < -0.08) break;
    }
    expect(contact).toBe(true);
    expect(impactSpeed).toBeGreaterThan(11.9);
  } finally {
    world.free();
  }
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [0.253, 0.27, 0.285].flatMap((height) =>
      [-0.008, 0, 0.008].flatMap((side) =>
        [1, 12].map((speed) => [player, height, side, speed] as const),
      ),
    ),
  ),
)(
  "blocks a local closed-stop approach at corner %s, y=%s, offset=%s, speed=%s",
  (player, height, side, speed) => {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = 1 / 480;
    try {
      new CrossoverLab(world, {
        continuousInlets: true,
        inletCoverFraction: 0.95,
      });
      const guard = buildCrossoverUpstreamGuard(world, player),
        frame = crossoverGuardFrame(player);
      const start = frame.toWorld({ x: -0.045, y: height, z: side });
      const initialOverlaps: { handle: number; distance: number }[] = [];
      world.forEachCollider((other) => {
        const contact = other.contactShape(
          new RAPIER.Ball(0.0135),
          start,
          { x: 0, y: 0, z: 0, w: 1 },
          0,
        );
        if (contact && contact.distance < -0.0001)
          initialOverlaps.push({
            handle: other.handle,
            distance: contact.distance,
          });
      });
      if (process.env.FORK_TRACE && initialOverlaps.length)
        process.stderr.write(
          JSON.stringify({ player, height, side, speed, initialOverlaps }) +
            "\n",
        );
      expect(initialOverlaps).toEqual([]);
      const velocity = frame.vectorToWorld({ x: speed, y: 0, z: 0 });
      const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(start.x, start.y, start.z)
          .setLinvel(velocity.x, velocity.y, velocity.z)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.ball(0.0135)
          .setMass(0.08)
          .setFriction(PLAYFIELD_FRICTION)
          .setRestitution(PLAYFIELD_RESTITUTION),
        body,
      );
      let furthest = -Infinity,
        lowest = Infinity,
        highest = -Infinity,
        contact = false,
        firstContactSpeed = 0,
        rebounded = false;
      for (let step = 0; step < 240; step++) {
        const before = frame.vectorToLocal(body.linvel());
        world.step();
        const p = frame.toLocal(body.translation());
        furthest = Math.max(furthest, p.x);
        lowest = Math.min(lowest, p.y);
        highest = Math.max(highest, p.y);
        world.contactPair(guard.collider, collider, (manifold) => {
          for (let i = 0; i < manifold.numContacts(); i++)
            if (manifold.contactImpulse(i) > 0) {
              if (!contact) firstContactSpeed = before.x;
              contact = true;
            }
        });
        // The upstream feeder is absent here; once a ball rebounds past this
        // boundary, containment requires a separate connected-route test.
        if (p.x < -0.08) {
          rebounded = true;
          break;
        }
      }
      if (
        process.env.FORK_TRACE &&
        (rebounded ||
          !contact ||
          furthest >= 0.0165 ||
          lowest <= 0.22 ||
          highest >= 0.34)
      )
        process.stderr.write(
          JSON.stringify({
            player,
            height,
            side,
            speed,
            furthest,
            lowest,
            highest,
            contact,
            firstContactSpeed,
            rebounded,
            end: body.translation(),
          }) + "\n",
        );
      expect(contact).toBe(true);
      expect(furthest).toBeLessThan(0.0165);
      expect(lowest).toBeGreaterThan(0.22);
      expect(highest).toBeLessThan(0.34);
    } finally {
      world.free();
    }
  },
  30000,
);
