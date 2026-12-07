import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { TICKS_PER_SECOND } from "../src/core/clock";
import type { PlayerId } from "../src/core/scoring";
import { GameSimulation } from "../src/simulation/game";
import {
  LOCK_LANE,
  lockLaneLayout,
  RampLockHardware,
} from "../src/physics/ramp-lock";
import {
  RETURN_RAMP_LAYOUT,
  ReturnRamp,
  returnRampSections,
} from "../src/physics/return-ramp";
import {
  BallSleep,
  createCrownWorld,
  spawnSteelBall,
} from "../src/simulation/physics/crownWorld";
import { cornerFrame } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";

beforeAll(async () => {
  await RAPIER.init();
});

const FRONT_REST = LOCK_LANE.stopA - LOCK_LANE.stopHalfThickness - 0.0135;
const REAR_REST = FRONT_REST - LOCK_LANE.stopSpacing;

/**
 * The lock hardware alone: playfield, one corner's ramp and lane, and balls
 * sent up the approach at a measured flipper-shot speed (about 2 m/s at the
 * entry lip, from the full game's upper-flipper shots).
 */
function laneLab(player: PlayerId) {
  const lab = createCrownWorld(true);
  const world = lab.world;
  world.timestep = 1 / 960;
  const layout = lockLaneLayout(
    returnRampSections(player),
    RETURN_RAMP_LAYOUT.width,
  );
  const ramp = new ReturnRamp(world, player, RETURN_RAMP_LAYOUT, {
    from: layout.gapFrom,
    to: layout.gapTo,
    side: layout.side,
  });
  const lane = new RampLockHardware(
    world,
    layout,
    ramp.geometry.sections,
    RETURN_RAMP_LAYOUT.width,
  );
  const balls: { id: string; body: RAPIER.RigidBody }[] = [];
  /** Ramp switches each ball has crossed, in order. */
  const switches = new Map<string, string[]>();
  const step = (microsteps: number) => {
    for (let i = 0; i < microsteps; i++) {
      const before = balls.map((b) => b.body.translation());
      lane.step(world.timestep, balls);
      world.step();
      balls.forEach((b, k) => {
        for (const c of ramp.crossings(before[k], b.body.translation()))
          switches.get(b.id)!.push(c.feature);
      });
    }
  };
  const shoot = (id: string) => {
    const s = ramp.geometry.sections[2];
    const ball = spawnSteelBall(
      world,
      { x: s.x, y: s.y + 0.014, z: s.z },
      BallSleep.Never,
    );
    ball.body.setLinvel({ x: s.tx * 1.95, y: 0, z: s.tz * 1.95 }, true);
    balls.push({ id, body: ball.body });
    switches.set(id, []);
    step(2 * 960);
  };
  const at = (id: string) => {
    const body = balls.find((b) => b.id === id)!.body;
    const p = body.translation();
    return {
      inLane: lane.inLane(p),
      d: lane.laneCoordinates(p).d,
      speed: Math.hypot(...Object.values(body.linvel())),
    };
  };
  return {
    world,
    ramp,
    lane,
    balls,
    switches,
    step,
    shoot,
    at,
    dispose: lab.dispose,
  };
}

describe("ramp lock lane hardware", () => {
  it.each([1, 2, 3, 4] as const)(
    "steers corner %s's ramp ball into the lane and holds it at the front stop",
    (player) => {
      const lab = laneLab(player);
      try {
        lab.lane.requestStop("front", true);
        lab.lane.requestFlap(true);
        lab.step(120);
        lab.shoot("a");
        const at = lab.at("a");
        expect(at.inLane).toBe(true);
        expect(at.speed).toBeLessThan(0.01);
        expect(at.d).toBeCloseTo(FRONT_REST, 2);
      } finally {
        lab.dispose();
      }
    },
  );

  it.each([1, 2] as const)(
    "holds two balls in corner %s's lane and releases them 300 ms apart onto the playfield",
    (player) => {
      const lab = laneLab(player);
      try {
        lab.lane.requestStop("front", true);
        lab.lane.requestFlap(true);
        lab.step(120);
        lab.shoot("a");
        lab.lane.requestStop("rear", true);
        lab.step(96);
        expect(lab.lane.stopUp("rear")).toBe(true);
        lab.shoot("b");
        expect(lab.at("b").d).toBeCloseTo(REAR_REST, 2);
        lab.lane.requestFlap(false);
        lab.lane.requestStop("front", false);
        const left = new Map<string, number>();
        const previous = new Map(
          lab.balls.map((b) => [b.id, b.body.translation()]),
        );
        for (let microstep = 0; microstep < 3 * 960; microstep++) {
          if (microstep === 288) lab.lane.requestStop("rear", false);
          lab.step(1);
          for (const { id, body } of lab.balls) {
            const to = body.translation();
            if (lab.lane.crossings(previous.get(id)!, to).lip !== null)
              left.set(id, microstep);
            previous.set(id, to);
          }
        }
        expect([...left.keys()].sort()).toEqual(["a", "b"]);
        expect(left.get("b")! - left.get("a")!).toBeGreaterThan(240);
        for (const id of ["a", "b"]) expect(lab.at(id).inLane).toBe(false);
      } finally {
        lab.dispose();
      }
    },
  );

  it("passes a ramp ball along the return while the flap is closed", () => {
    const lab = laneLab(1);
    try {
      lab.lane.requestStop("front", true);
      lab.lane.requestStop("rear", true);
      lab.step(120);
      lab.shoot("a");
      expect(lab.switches.get("a")).toEqual(["entry", "crest", "exit"]);
    } finally {
      lab.dispose();
    }
  });

  it("never moves the flap or raises a stop into a ball", () => {
    const lab = laneLab(1);
    try {
      lab.lane.requestStop("front", true);
      lab.lane.requestFlap(true);
      lab.step(120);
      lab.shoot("a");
      // A ball resting at the front stop blocks the rear stop's stroke.
      const body = lab.balls[0].body;
      const s = lab.lane.layout.sections;
      const rear = s.find(
        (x) => x.d >= LOCK_LANE.stopA - LOCK_LANE.stopSpacing,
      )!;
      body.setTranslation(
        {
          x: (rear.near.x + rear.far.x) / 2,
          y: (rear.yNear + rear.yFar) / 2 + 0.03,
          z: (rear.near.z + rear.far.z) / 2,
        },
        true,
      );
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      lab.lane.requestStop("rear", true);
      lab.lane.step(1 / 960, lab.balls);
      lab.world.step();
      expect(lab.lane.postHeight("rear")).toBeLessThan(1e-6);
    } finally {
      lab.dispose();
    }
  });
});

describe("ramp lock lane surroundings", () => {
  it.each([1, 2] as const)(
    "adds no resting place around corner %s's lock lane",
    (player) => {
      const game = new GameSimulation(player, 1, 144, 0, 2);
      try {
        const world = game.world;
        const ramp = game.ramps[player - 1].geometry,
          lane = game.lockLanes[player - 1];
        const overRamp = (p: { x: number; z: number }, margin: number) =>
          ramp.sections.some(
            (s) => Math.hypot(s.x - p.x, s.z - p.z) < s.width / 2 + margin,
          );
        const nearLane = (p: { x: number; z: number }, margin: number) =>
          lane.layout.sections.some(
            (s) =>
              Math.hypot(
                (s.near.x + s.far.x) / 2 - p.x,
                (s.near.z + s.far.z) / 2 - p.z,
              ) <
              LOCK_LANE.laneWidth / 2 + margin,
          );
        const resting: string[] = [];
        let released = 0;
        const frame = cornerFrame(player),
          reflect = player === 1 ? 1 : -1;
        for (let u = 0.36; u <= 0.78; u += 0.02)
          for (let s = -0.62; s <= -0.26; s += 0.02) {
            const q = {
              x:
                frame.origin.x +
                frame.inward.x * u +
                frame.right.x * s * reflect,
              z:
                frame.origin.z +
                frame.inward.z * u +
                frame.right.z * s * reflect,
            };
            // Only the playfield around the lane, not inside the islands.
            if (!nearLane(q, 0.08) || nearLane(q, 0.018) || overRamp(q, 0.018))
              continue;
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
            for (let i = 0; i < 4 * 480; i++) {
              world.step();
              const v = ball.body.linvel();
              still = Math.hypot(v.x, v.y, v.z) < 0.01 ? still + 1 : 0;
            }
            const p = ball.body.translation();
            const drained = p.y < crownHeight(p.x, p.z) - 0.03;
            if (!drained && still > 480 && nearLane(p, 0.1))
              resting.push(`(${u.toFixed(2)}, ${s.toFixed(2)})`);
            world.removeRigidBody(ball.body);
          }
        expect(released).toBeGreaterThan(40);
        expect(resting).toEqual([]);
      } finally {
        game.dispose();
      }
    },
    300000,
  );
});

function rampSide(player: PlayerId): "left" | "right" {
  return player === 1 || player === 3 ? "left" : "right";
}

/** Place a ball on the upper ramp-side flipper and flip it up the ramp. */
function shoot(
  game: GameSimulation,
  player: PlayerId,
  id: string,
  onTick: (tick: number) => void = () => {},
) {
  const ball = game.getBallBodies().find((b) => b.id === id)!.body;
  const side = rampSide(player);
  const upper = game.flippers.find(
    (f) => f.player === player && f.side === side && f.upper,
  )!.physics;
  const rotation = new THREE.Quaternion().copy(upper.body.rotation()),
    rest = new THREE.Vector3(1, 0, 0).applyQuaternion(rotation),
    normal = new THREE.Vector3(0, 1, 0).applyQuaternion(rotation),
    frame = cornerFrame(player),
    inward = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z);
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
  for (let tick = 0; tick < 2 * 240; tick++) {
    if (tick === 15) game.setAction(player, side, true);
    if (tick === 60) game.setAction(player, side, false);
    game.step();
    onTick(tick);
  }
}

/**
 * A practice game with four live base balls. Balls 3 and 4 are parked above
 * the table as kinematic bodies: still live for the lock's capacity rules,
 * but out of the way of the shots. Unpark them within a few seconds, before
 * the stuck-ball search would recover them.
 */
function lockGame(player: PlayerId) {
  const game = new GameSimulation(player, 4, 144);
  game.start();
  const ids = ["base-1", "base-2", "base-3", "base-4"];
  for (let tick = 0; tick < 240 * 60; tick++) {
    if (ids.every((id) => game.rules.inventory.get(id).state === "live")) break;
    if (tick % 120 === 0) {
      game.setAction(player, "launch", true);
      game.step();
      game.setAction(player, "launch", false);
    }
    game.step();
  }
  expect(ids.map((id) => game.rules.inventory.get(id).state)).toEqual([
    "live",
    "live",
    "live",
    "live",
  ]);
  const parked = ["base-3", "base-4"];
  parked.forEach((id, i) => {
    const body = game.getBallBodies().find((b) => b.id === id)!.body;
    body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    // High over the table's centre: past every shooter lane's clear line,
    // and above the glass, so no other ball can reach it.
    body.setTranslation({ x: 0, y: 0.3, z: -0.1 + 0.2 * i }, true);
  });
  const unpark = () => {
    for (const id of parked) {
      const body = game.getBallBodies().find((b) => b.id === id)!.body;
      const p = cornerFrame(player).origin;
      body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      body.setTranslation({ x: p.x * 0.6, y: p.y + 0.06, z: p.z * 0.6 }, true);
    }
  };
  // Light the lock as a completed drop-target bank would.
  game.locks[player - 1].light(game.rules.match.tick);
  return { game, unpark };
}

function awards(game: GameSimulation, reason: string) {
  return game.rules.ledger.history().filter((e) => e.reason === reason);
}

describe("ramp lock and multiball", () => {
  it.each([1, 2] as const)(
    "locks two ramp shots at corner %s, starts multiball and releases both",
    (player) => {
      const { game, unpark } = lockGame(player);
      try {
        const cycle = game.locks[player - 1];
        shoot(game, player, "base-1");
        expect(game.rules.inventory.get("base-1").state).toBe("locked");
        expect(cycle.state).toBe("one-held");
        expect(awards(game, "ramp")).toEqual([]);

        shoot(game, player, "base-2");
        unpark();
        expect(cycle.state).toBe("releasing");
        expect(awards(game, "multiball")).toEqual([
          expect.objectContaining({ player, points: 1000 }),
        ]);
        const extras = game.rules.inventory
          .replayState()
          .tokens.filter((t) => !t.base)
          .map((t) => t.id);
        expect(extras).toHaveLength(2);

        // Both stored balls roll out; the extras are fed to the shooter.
        for (
          let tick = 0;
          tick < 20 * TICKS_PER_SECOND && cycle.state === "releasing";
          tick++
        ) {
          game.step();
          if (tick % 240 === 0) {
            game.setAction(player, "launch", true);
            game.step();
            game.setAction(player, "launch", false);
          }
        }
        expect(cycle.state).toBe("cooldown");
        for (const id of ["base-1", "base-2"])
          expect(game.rules.inventory.get(id).state).not.toMatch(
            /locked|ejecting|capturing/,
          );
        expect(awards(game, "ramp")).toEqual([]);
        expect(game.faultMessage).toBeNull();
      } finally {
        game.dispose();
      }
    },
    120000,
  );

  it("ejects a lone locked ball when its timer runs out", () => {
    const player: PlayerId = 1;
    const { game, unpark } = lockGame(player);
    try {
      const cycle = game.locks[0];
      shoot(game, player, "base-1");
      expect(cycle.state).toBe("one-held");
      unpark();
      for (
        let tick = 0;
        tick < 15 * TICKS_PER_SECOND && cycle.state === "one-held";
        tick++
      )
        game.step();
      expect(cycle.state).toBe("cooldown");
      for (let tick = 0; tick < TICKS_PER_SECOND; tick++) game.step();
      expect(game.rules.inventory.get("base-1").state).not.toMatch(
        /locked|ejecting/,
      );
      expect(
        game.lockLanes[0].inLane(
          game
            .getBallBodies()
            .find((b) => b.id === "base-1")!
            .body.translation(),
        ),
      ).toBe(false);
      expect(game.faultMessage).toBeNull();
    } finally {
      game.dispose();
    }
  }, 120000);

  it("frees an ejected ball that leaves the lane without crossing its lip", () => {
    const player: PlayerId = 1;
    const { game, unpark } = lockGame(player);
    try {
      const cycle = game.locks[0];
      shoot(game, player, "base-1");
      unpark();
      while (game.rules.inventory.get("base-1").state === "locked") game.step();
      expect(game.rules.inventory.get("base-1").state).toBe("ejecting");
      // Knocked out over the lane's wall instead of rolling over its lip.
      const body = game.getBallBodies().find((b) => b.id === "base-1")!.body;
      const p = cornerFrame(player).origin;
      body.setTranslation({ x: p.x * 0.6, y: p.y + 0.06, z: p.z * 0.6 }, true);
      for (let tick = 0; tick < 24; tick++) game.step();
      expect(game.rules.inventory.get("base-1").state).not.toBe("ejecting");
      expect(cycle.state).toBe("cooldown");
    } finally {
      game.dispose();
    }
  }, 120000);

  it("feeds multiball extras to the locking corner's shooter", () => {
    const player: PlayerId = 1;
    const { game, unpark } = lockGame(player);
    try {
      shoot(game, player, "base-1");
      expect(game.locks[0].state).toBe("one-held");
      // The second ball is controlled by another player when it locks.
      const seats = new Map<string, PlayerId>();
      shoot(game, player, "base-2", (tick) => {
        if (tick === 80) {
          game.rules.reducer.suspend("base-2");
          game.rules.reducer.reactivate("base-2", {
            controller: 2,
            attackEligible: true,
          });
        }
        for (const seat of [1, 2, 3, 4] as const)
          for (const serve of game.rules.shooters.queued(seat))
            if (serve.reason === "new-multiball") seats.set(serve.ballId, seat);
      });
      unpark();
      expect(game.locks[0].state).toBe("releasing");
      expect(awards(game, "multiball")).toEqual([
        expect.objectContaining({ player: 2 }),
      ]);
      expect([...seats.values()]).toEqual([player, player]);
    } finally {
      game.dispose();
    }
  }, 120000);

  it("abandons a reservation when the shot rolls back over the crest", () => {
    const player: PlayerId = 1;
    const { game, unpark } = lockGame(player);
    try {
      unpark();
      const sections = game.ramps[0].geometry.sections;
      const crest = sections.findIndex((s) => s.stage === "turn");
      const s = sections[crest - 2];
      const body = game.getBallBodies().find((b) => b.id === "base-1")!.body;
      body.setTranslation({ x: s.x, y: s.y + 0.0145, z: s.z }, true);
      body.setLinvel({ x: s.tx * 0.4, y: 0, z: s.tz * 0.4 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      let tick = 0;
      for (; tick < 60; tick++) {
        game.step();
        if (game.rules.inventory.get("base-1").state === "capturing") break;
      }
      expect(game.rules.inventory.get("base-1").state).toBe("capturing");
      // Too weak to make the turn: it rolls back down the approach.
      body.setLinvel({ x: -s.tx * 0.6, y: 0, z: -s.tz * 0.6 }, true);
      for (let i = 0; i < TICKS_PER_SECOND / 2; i++) game.step();
      expect(game.rules.inventory.get("base-1").state).toBe("live");
      expect(game.locks[0].state).toBe("lit");
      expect(game.lockLanes[0].flapOpen).toBe(0);
    } finally {
      game.dispose();
    }
  }, 120000);

  it("lets out a ball that reached a well without entering past the flap", () => {
    // One live ball: the rules cannot capture it, so it must not stay.
    const game = new GameSimulation(1, 1, 144);
    try {
      game.start();
      while (game.rules.inventory.get("base-1").state !== "live") game.step();
      while (!game.lockLanes[0].stopUp("front")) game.step();
      const floor = game.lockLanes[0].wellFloor("front");
      const body = game.getBallBodies().find((b) => b.id === "base-1")!.body;
      body.setTranslation(
        { x: floor.x, y: floor.y + 0.0145, z: floor.z },
        true,
      );
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      let tick = 0;
      for (; tick < 3 * TICKS_PER_SECOND; tick++) {
        game.step();
        if (!game.lockLanes[0].inLane(body.translation())) break;
      }
      expect(tick).toBeLessThan(3 * TICKS_PER_SECOND);
      expect(game.rules.inventory.get("base-1").state).toBe("live");
    } finally {
      game.dispose();
    }
  }, 60000);

  it("sends a shot along the return when the rules cannot reserve a lock", () => {
    // One live ball: capturing it would leave fewer than two in play.
    const game = new GameSimulation(1, 1, 144);
    try {
      game.start();
      while (game.rules.inventory.get("base-1").state !== "live") game.step();
      game.locks[0].light(game.rules.match.tick);
      shoot(game, 1, "base-1");
      for (let tick = 0; tick < 240; tick++) game.step();
      expect(game.locks[0].state).toBe("lit");
      expect(awards(game, "ramp")).toHaveLength(1);
      expect(game.lockLanes[0].flapOpen).toBe(0);
    } finally {
      game.dispose();
    }
  }, 60000);
});
