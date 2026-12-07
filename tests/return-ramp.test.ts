import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../src/core/scoring";
import { GameSimulation } from "../src/simulation/game";
import {
  returnRampSections,
  RETURN_RAMP_LAYOUT,
} from "../src/physics/return-ramp";
import {
  BallSleep,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownGradient, crownHeight } from "../src/table/crown";

beforeAll(async () => {
  await RAPIER.init();
});

const PLAYERS: readonly PlayerId[] = [1, 2, 3, 4];
/** Ball center height on the crest floor, less a little tolerance. */
const CREST_REACHED = RETURN_RAMP_LAYOUT.crestHeight + 0.008;
/** Height above the crown a 1 m/s spinner shot must reach on the approach. */
const WEAK_SHOT_CLIMB = 0.01;

/** The flipper side whose spinner the ramp follows (s < 0 for player 1). */
function rampSide(player: PlayerId): "left" | "right" {
  return player === 1 || player === 3 ? "left" : "right";
}

function contacts(
  world: RAPIER.World,
  colliders: readonly RAPIER.Collider[],
  ball: RAPIER.Collider,
): boolean {
  let touched = false;
  for (const collider of colliders)
    world.contactPair(collider, ball, (manifold) => {
      for (let i = 0; i < manifold.numContacts(); i++)
        if (manifold.contactImpulse(i) > 1e-5) touched = true;
    });
  return touched;
}

/**
 * Rest a ball against the ramp-side upper flipper at a fraction of its
 * length, optionally rolling into it, then flip. Returns the ordered
 * milestones of the real shot. Delivery means real contact with the
 * ramp-side lower flipper, held raised once the ball crests.
 */
function upperFlipperShot(
  player: PlayerId,
  microsteps: number,
  along: number,
  roll: number,
) {
  const game = new GameSimulation(player, 1, 144, 0, microsteps);
  try {
    const world = game.world;
    const side = rampSide(player);
    const upper = game.flippers.find(
      (f) => f.player === player && f.side === side && f.upper,
    )!.physics;
    const lower = game.flippers.find(
      (f) => f.player === player && f.side === side && !f.upper,
    )!.physics;
    const pivot = upper.pivot.clone(),
      // Rest direction and plane normal of the bat, read from its pose.
      rest = new THREE.Vector3(1, 0, 0).applyQuaternion(
        new THREE.Quaternion().copy(upper.body.rotation()),
      ),
      normal = new THREE.Vector3(0, 1, 0).applyQuaternion(
        new THREE.Quaternion().copy(upper.body.rotation()),
      );
    const frame = cornerFrame(player),
      inward = new THREE.Vector3(
        frame.inward.x,
        frame.inward.y,
        frame.inward.z,
      );
    const face = new THREE.Vector3().crossVectors(normal, rest).normalize();
    if (face.dot(inward) < 0) face.negate();
    // The body origin is the bat's center; walk back to the pivot end.
    const start = pivot
      .clone()
      .addScaledVector(rest, (along - 0.5) * 0.07 + 0.035)
      .addScaledVector(face, 0.0125 + 0.0135 + 0.012);
    start.y = crownHeight(start.x, start.z) + 0.0135;
    const ball = spawnSteelBall(world, start, BallSleep.Never);
    ball.body.setLinvel({ x: -face.x * roll, y: 0, z: -face.z * roll }, true);
    let spinner = -1,
      crest = -1,
      delivered = -1;
    for (let i = 0; i < 5 * 240 * microsteps; i++) {
      if (i === 30 * (microsteps / 2)) upper.setPressed(true);
      for (const f of game.flippers) f.physics.advance();
      world.step();
      if (
        spinner < 0 &&
        game.spinners[player - 1]
          .contacts(world, [{ id: "shot", collider: ball.collider }])
          .some((c) => c.impulse > 0.001)
      )
        spinner = i;
      if (crest < 0 && ball.body.translation().y > CREST_REACHED) {
        crest = i;
        // A player holding the lower flipper up must be able to catch the
        // ball coming off the return; unflipped, it drains between the
        // flippers like any inlane feed.
        lower.setPressed(true);
      }
      if (
        crest >= 0 &&
        delivered < 0 &&
        contacts(world, lower.colliders, ball.collider)
      )
        delivered = i;
    }
    return { spinner, crest, delivered };
  } finally {
    game.dispose();
  }
}

describe("return ramp", () => {
  it.each(
    PLAYERS.flatMap((player) =>
      [2, 4].flatMap((microsteps) =>
        [
          [0.55, 0.5],
          [0.65, 0],
        ].map(([along, roll]) => [player, microsteps, along, roll] as const),
      ),
    ),
  )(
    "carries corner %s's upper-flipper spinner shot over the crest to its raised lower flipper at %s microsteps (bat %s, roll %s m/s)",
    (player, microsteps, along, roll) => {
      const shot = upperFlipperShot(player, microsteps, along, roll);
      expect(shot.spinner).toBeGreaterThanOrEqual(0);
      expect(shot.crest).toBeGreaterThan(shot.spinner);
      expect(shot.delivered).toBeGreaterThan(shot.crest);
    },
    30000,
  );

  it("rolls a weak spinner shot back off the approach", () => {
    for (const player of PLAYERS) {
      const game = new GameSimulation(player, 1, 144, 0, 4);
      try {
        const world = game.world;
        const ramp = game.ramps[player - 1].geometry;
        const frame = cornerFrame(player),
          reflect = player === 1 || player === 3 ? 1 : -1,
          layout = RETURN_RAMP_LAYOUT,
          du = Math.cos(layout.heading),
          ds = -Math.sin(layout.heading);
        const from = cornerPoint(
            frame,
            layout.spinnerU - du * 0.12,
            reflect * (layout.spinnerS - ds * 0.12),
          ),
          to = cornerPoint(frame, layout.spinnerU, reflect * layout.spinnerS);
        const length = Math.hypot(to.x - from.x, to.z - from.z),
          dx = (to.x - from.x) / length,
          dz = (to.z - from.z) / length,
          g = crownGradient(from.x, from.z);
        const ball = spawnSteelBall(
          world,
          { x: from.x, y: crownHeight(from.x, from.z) + 0.0135, z: from.z },
          BallSleep.Never,
        );
        ball.body.setLinvel({ x: dx, y: g.x * dx + g.z * dz, z: dz }, true);
        let highest = 0,
          aboveCrown = 0;
        for (let i = 0; i < 4 * 960; i++) {
          world.step();
          const q = ball.body.translation();
          highest = Math.max(highest, q.y);
          aboveCrown = Math.max(
            aboveCrown,
            q.y - crownHeight(q.x, q.z) - 0.0135,
          );
        }
        const p = ball.body.translation();
        const onRamp = ramp.sections.some(
          (s) =>
            Math.hypot(s.x - p.x, s.z - p.z) < s.width / 2 &&
            p.y > crownHeight(p.x, p.z) + 0.02,
        );
        // It must climb onto the approach, not stop at a blocked mouth.
        expect(aboveCrown).toBeGreaterThan(WEAK_SHOT_CLIMB);
        expect(highest).toBeLessThan(CREST_REACHED);
        expect(onRamp).toBe(false);
      } finally {
        game.dispose();
      }
    }
  }, 60000);

  it("adds no resting place beside the ramp", () => {
    const player: PlayerId = 1;
    const game = new GameSimulation(player, 1, 144, 0, 2);
    try {
      const world = game.world;
      const ramp = game.ramps[player - 1].geometry;
      const frame = cornerFrame(player);
      const nearRamp = (p: { x: number; z: number }, margin: number) =>
        ramp.sections.some(
          (s) => Math.hypot(s.x - p.x, s.z - p.z) < s.width / 2 + margin,
        );
      const resting: string[] = [];
      let released = 0;
      for (let u = 0.3; u <= 0.98; u += 0.06)
        for (let s = -0.7; s <= -0.08; s += 0.06) {
          const q = cornerPoint(frame, u, s);
          if (Math.abs(q.x) > 1.18 || Math.abs(q.z) > 0.655) continue;
          // Inside the closed ramp island no ball can be placed.
          if (nearRamp(q, 0.02)) continue;
          const at = { x: q.x, y: crownHeight(q.x, q.z) + 0.0137, z: q.z };
          let blocked = false;
          world.intersectionsWithShape(
            at,
            { x: 0, y: 0, z: 0, w: 1 },
            new RAPIER.Ball(0.0135),
            (c) => {
              blocked ||=
                c.handle !== game.crownCollider.handle && !c.isSensor();
              return !blocked;
            },
          );
          if (blocked) continue;
          const ball = spawnSteelBall(world, at, BallSleep.Never);
          released++;
          let still = 0;
          for (let i = 0; i < 6 * 480; i++) {
            world.step();
            const v = ball.body.linvel();
            still = Math.hypot(v.x, v.y, v.z) < 0.01 ? still + 1 : 0;
          }
          const p = ball.body.translation();
          const drained = p.y < crownHeight(p.x, p.z) - 0.03;
          if (!drained && still > 480 && nearRamp(p, 0.1))
            resting.push(`(${u.toFixed(2)}, ${s.toFixed(2)})`);
          world.removeRigidBody(ball.body);
        }
      expect(released).toBeGreaterThan(60);
      expect(resting).toEqual([]);
    } finally {
      game.dispose();
    }
  }, 120000);

  it("stands clear of the installed hardware and of the other corners' ramps", () => {
    for (const player of PLAYERS) {
      const game = new GameSimulation(player, 1, 144, 0, 4);
      try {
        const world = game.world;
        const ramp = game.ramps[player - 1].geometry;
        const installed: RAPIER.Collider[] = [];
        world.forEachCollider((c) => {
          if (
            c.handle !== game.crownCollider.handle &&
            c.handle !== ramp.track.handle &&
            c.handle !== ramp.cover.handle &&
            !c.isSensor()
          )
            installed.push(c);
        });
        const hits: string[] = [];
        for (const part of [ramp.track, ramp.cover])
          for (const other of installed) {
            // The engine cannot test two triangle meshes against each other;
            // the sampled ball sweep below covers those.
            if (other.shape.type === RAPIER.ShapeType.TriMesh) continue;
            if (
              part.intersectsShape(
                other.shape,
                other.translation(),
                other.rotation(),
              )
            )
              hits.push(`corner ${player} meets collider ${other.handle}`);
          }
        // A ball anywhere in the channel must touch only the ramp.
        for (const s of ramp.sections)
          for (const offset of [-0.011, 0, 0.011]) {
            const at = {
              x: s.x + s.tz * offset,
              y: s.y + s.bank * offset + 0.0145,
              z: s.z - s.tx * offset,
            };
            world.intersectionsWithShape(
              at,
              { x: 0, y: 0, z: 0, w: 1 },
              new RAPIER.Ball(0.0135),
              (c) => {
                if (
                  c.handle !== ramp.track.handle &&
                  c.handle !== ramp.cover.handle &&
                  c.handle !== game.crownCollider.handle &&
                  !c.isSensor()
                )
                  hits.push(
                    `corner ${player} ball at ${s.stage} meets ${c.handle}`,
                  );
                return true;
              },
            );
          }
        expect(hits).toEqual([]);
      } finally {
        game.dispose();
      }
    }
    // Neighboring corners' ramps keep a clear gap between their channels.
    const edges = PLAYERS.map((player) =>
      returnRampSections(player).flatMap((s) => [
        { x: s.x + (s.tz * s.width) / 2, z: s.z - (s.tx * s.width) / 2 },
        { x: s.x - (s.tz * s.width) / 2, z: s.z + (s.tx * s.width) / 2 },
      ]),
    );
    for (let a = 0; a < 4; a++)
      for (let b = a + 1; b < 4; b++) {
        let closest = Infinity;
        for (const p of edges[a])
          for (const q of edges[b])
            closest = Math.min(closest, Math.hypot(p.x - q.x, p.z - q.z));
        expect(closest, `corners ${a + 1} and ${b + 1}`).toBeGreaterThan(0.1);
      }
  }, 60000);

  it("winds every corner's inlane rail faces outward", () => {
    const game = new GameSimulation(1, 1, 144);
    try {
      // Corners 2 and 4 mirror the layout, the likeliest place to flip.
      expect(game.ramps).toHaveLength(4);
      for (const ramp of game.ramps) {
        const { vertices: v, railIndices: r } = ramp.geometry;
        const point = (k: number) =>
          new THREE.Vector3(v[k * 3], v[k * 3 + 1], v[k * 3 + 2]);
        // Each rail sample is four vertices: foot and top on either side.
        const sampleCenter = (first: number) =>
          point(first)
            .add(point(first + 1))
            .add(point(first + 2))
            .add(point(first + 3))
            .multiplyScalar(0.25);
        const caps = 4 * 3;
        let inward = 0;
        for (let i = 0; i < r.length; i += 3) {
          const [a, b, c] = [r[i], r[i + 1], r[i + 2]].map(point);
          const normal = new THREE.Vector3().crossVectors(
            b.clone().sub(a),
            c.clone().sub(a),
          );
          const first = Math.min(r[i], r[i + 1], r[i + 2]) & ~3,
            center = sampleCenter(first);
          // A cap must face away from its neighbouring sample; any other face
          // away from its own sample's center.
          const away =
            i >= r.length - caps
              ? center
                  .clone()
                  .sub(
                    sampleCenter(
                      i < r.length - caps / 2 ? first + 4 : first - 4,
                    ),
                  )
              : a.clone().add(b).add(c).divideScalar(3).sub(center);
          if (normal.dot(away) < 0) inward++;
        }
        expect(inward, ramp.id).toBe(0);
      }
    } finally {
      game.dispose();
    }
  });

  it("keeps the return floor flush with or above the playfield", () => {
    // Below the crown the opaque playfield would hide the floor the ball
    // rolls on, and the ball would ride the crown instead.
    for (const player of PLAYERS) {
      const below = returnRampSections(player)
        .filter((s) => s.stage === "return")
        .map((s) => crownHeight(s.x, s.z) - s.y)
        .filter((depth) => depth > 0.0005 + 1e-9);
      expect(below, `player ${player}`).toEqual([]);
    }
  });

  it("detects every switch at its aperture edges despite culling", () => {
    const game = new GameSimulation(1, 1, 144);
    try {
      for (const ramp of game.ramps)
        for (const side of [-0.99, 0, 0.99]) {
          const path = ramp.geometry.sections.map((s) => ({
            x: s.x + side * (s.width / 2) * s.tz,
            y: s.y + 0.0135,
            z: s.z - side * (s.width / 2) * s.tx,
          }));
          const seen = path
            .slice(1)
            .flatMap((to, i) => ramp.crossings(path[i], to))
            .map((c) => `${c.feature}${c.reverse ? "-" : ""}`);
          expect(seen, `${ramp.id} at ${side}`).toEqual([
            "entry",
            "crest",
            "exit",
          ]);
        }
      // A ball across the table crosses nothing.
      expect(
        game.ramps[0].crossings(
          { x: 1, y: 0.03, z: 0.5 },
          { x: 1.01, y: 0.03, z: 0.5 },
        ),
      ).toEqual([]);
    } finally {
      game.dispose();
    }
  });

  it("reflects player 1's ramp into every other corner", () => {
    const base = returnRampSections(1);
    for (const [player, sx, sz] of [
      [2, -1, 1],
      [3, -1, -1],
      [4, 1, -1],
    ] as const) {
      const other = returnRampSections(player);
      expect(other.length).toBe(base.length);
      other.forEach((s, i) => {
        expect(s.x).toBeCloseTo(sx * base[i].x, 9);
        expect(s.z).toBeCloseTo(sz * base[i].z, 9);
        expect(s.y).toBeCloseTo(base[i].y, 9);
      });
    }
  });
});

describe("return ramp scoring", () => {
  /** Start a practice game and hand back its live opening ball. */
  function liveBall(player: PlayerId) {
    const game = new GameSimulation(player, 1, 144);
    game.start();
    while (game.rules.inventory.get("base-1").state !== "live") game.step();
    const ball = game.getBallBodies().find((b) => b.id === "base-1")!.body;
    return { game, ball };
  }
  function rampAwards(game: GameSimulation) {
    return game.rules.ledger
      .history()
      .filter((entry) => entry.reason === "ramp");
  }

  it.each([1, 2] as const)(
    "awards corner %s one ramp score for a real flipper shot over the crest",
    (player) => {
      const { game, ball } = liveBall(player);
      try {
        const side = rampSide(player);
        const upper = game.flippers.find(
          (f) => f.player === player && f.side === side && f.upper,
        )!.physics;
        const rotation = new THREE.Quaternion().copy(upper.body.rotation()),
          rest = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation),
          normal = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation),
          frame = cornerFrame(player),
          inward = new THREE.Vector3(
            frame.inward.x,
            frame.inward.y,
            frame.inward.z,
          );
        const face = new THREE.Vector3().crossVectors(normal, rest).normalize();
        if (face.dot(inward) < 0) face.negate();
        const start = upper.pivot
          .clone()
          .addScaledVector(rest, 0.6 * 0.07)
          .addScaledVector(face, 0.0125 + 0.0135 + 0.012);
        start.y = crownHeight(start.x, start.z) + 0.0135;
        ball.setTranslation(start, true);
        ball.setLinvel({ x: -face.x * 0.5, y: 0, z: -face.z * 0.5 }, true);
        ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
        const cues = [];
        for (let tick = 0; tick < 5 * 240; tick++) {
          if (tick === 15) game.setAction(player, side, true);
          if (tick === 60) game.setAction(player, side, false);
          game.step();
          cues.push(...game.takeCues());
        }
        expect(rampAwards(game)).toEqual([
          expect.objectContaining({ player, points: 750 }),
        ]);
        // The completion is announced once, from the ramp's exit.
        const exit = game.ramps[player - 1].exit;
        expect(cues.filter((cue) => cue.kind === "ramp")).toEqual([
          expect.objectContaining({ source: `ramp-${player}`, x: exit.x }),
        ]);
      } finally {
        game.dispose();
      }
    },
    30000,
  );

  it("does not complete a passage the ball abandoned after the crest", () => {
    const player: PlayerId = 1;
    const { game, ball } = liveBall(player);
    try {
      const ramp = game.ramps[0];
      // The ball crested, then left the ramp (over the open return's
      // rails, or through a service recovery) and reached the playfield.
      ramp.record("base-1", { feature: "entry", fraction: 0, reverse: false });
      ramp.record("base-1", { feature: "crest", fraction: 0, reverse: false });
      const frame = cornerFrame(player),
        rest = cornerPoint(frame, 0.38, 0.12);
      ball.setTranslation(
        { x: rest.x, y: crownHeight(rest.x, rest.z) + 0.0135, z: rest.z },
        true,
      );
      ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
      for (let tick = 0; tick < 30; tick++) game.step();
      // A later drop into the return run must not finish the old passage.
      const sections = ramp.geometry.sections;
      let exit = sections.length - 1;
      while (sections[exit].stage !== "return") exit--;
      const high = sections[exit - 10];
      ball.setTranslation({ x: high.x, y: high.y + 0.0145, z: high.z }, true);
      ball.setLinvel({ x: high.tx, y: 0, z: high.tz }, true);
      ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
      for (let tick = 0; tick < 240; tick++) game.step();
      expect(rampAwards(game)).toEqual([]);
      expect(ramp.passages.replayState()).toEqual([]);
    } finally {
      game.dispose();
    }
  }, 30000);

  it("does not score a ball rolled backwards up the return", () => {
    const player: PlayerId = 1;
    const { game, ball } = liveBall(player);
    try {
      const sections = game.ramps[0].geometry.sections;
      let exit = sections.length - 1;
      while (sections[exit].stage !== "return") exit--;
      const low = sections[exit - 4];
      ball.setTranslation({ x: low.x, y: low.y + 0.0145, z: low.z }, true);
      ball.setLinvel({ x: -low.tx * 2.4, y: 0.6, z: -low.tz * 2.4 }, true);
      ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
      for (let tick = 0; tick < 4 * 240; tick++) game.step();
      expect(rampAwards(game)).toEqual([]);
    } finally {
      game.dispose();
    }
  }, 30000);
});
