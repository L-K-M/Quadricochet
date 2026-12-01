import { beforeAll, expect, it, vi } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
import { outlaneInsideSump } from "../src/physics/outlane-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [2, 4].flatMap((microsteps) =>
      [
        [0.12, 0.32, 0, 0],
        [0.08, 0.315, 0, 0],
        [0.14, 0.329, 0, 0],
        [0.12, 0.32, -0.2, 0],
        [0.12, 0.32, 0.2, 0],
        [0.12, 0.32, 0, -0.2],
        [0.12, 0.32, 0, 0.2],
      ].map(([u, s, vu, vs]) => [player, microsteps, u, s, vu, vs] as const),
    ),
  ),
)(
  "physically drains and returns the same practice token at outlane %s, %s microsteps, u=%s s=%s velocity=%s/%s",
  (player, microsteps, u, s, vu, vs) => {
    const game = new GameSimulation(
      player,
      1,
      144,
      0,
      microsteps,
      false,
      false,
      false,
      true,
    );
    try {
      game.start();
      for (
        let i = 0;
        i < 1200 &&
        (game.rules.inventory.get("base-1").state !== "live" ||
          game["balls"].get("base-1")!.lane !== null);
        i++
      )
        game.step();
      expect(game.rules.inventory.get("base-1").state).toBe("live");
      expect(game["balls"].get("base-1")!.lane).toBeNull();
      const body = game["balls"].get("base-1")!.physics.body;
      const side = player === 1 || player === 3 ? 1 : -1;
      const frame = cornerFrame(player);
      const p = cornerPoint(frame, u, side * s);
      p.y = crownHeight(p.x, p.z) + 0.014;
      body.setTranslation(p, true);
      body.setLinvel(
        {
          x: vu * frame.inward.x + vs * side * frame.right.x,
          y: vu * frame.inward.y + vs * side * frame.right.y,
          z: vu * frame.inward.z + vs * side * frame.right.z,
        },
        true,
      );
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      let drained = false,
        feeding = false,
        reachedSump = false;
      for (let i = 0; i < 3000 && game.rules.match.phase === "running"; i++) {
        game.step();
        if (
          process.env.OUTLANE_GAME_TRACE_DETAIL &&
          player === 1 &&
          microsteps === 2
        ) {
          const cues = game.takeCues();
          if (cues.length)
            process.stderr.write(JSON.stringify({ i, cues }) + "\n");
        }
        drained ||= game.rules.inventory.get("base-1").state === "trough";
        if (drained && body.isValid())
          reachedSump ||= outlaneInsideSump(body.translation(), player);
        feeding ||= game.isBallFeeding("base-1");
        if (
          process.env.OUTLANE_GAME_TRACE_DETAIL &&
          player === 1 &&
          microsteps === 2 &&
          i % 20 === 0 &&
          i < 350
        )
          process.stderr.write(
            JSON.stringify({
              i,
              state: game.rules.inventory.get("base-1").state,
              position: body.isValid() ? body.translation() : null,
              velocity: body.isValid() ? body.linvel() : null,
              kickers: game.kickers.map((kicker) => kicker.replayState()),
            }) + "\n",
          );
        if (
          drained &&
          feeding &&
          game.rules.inventory.get("base-1").state === "live"
        )
          break;
      }
      if (process.env.OUTLANE_GAME_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            microsteps,
            u,
            s,
            vu,
            vs,
            drained,
            feeding,
            phase: game.rules.match.phase,
            ballState: game.rules.inventory.get("base-1").state,
            body: body.isValid() ? body.translation() : null,
            hidden: body.isValid() ? game["returnHidden"](body) : null,
            lane: game["balls"].get("base-1")?.lane,
            next: game.rules.shooters.next(player),
            fault: game.faultMessage,
          }) + "\n",
        );
      expect(game.faultMessage).toBeNull();
      expect(drained).toBe(true);
      expect(reachedSump).toBe(true);
      expect(feeding).toBe(true);
      expect(game.rules.inventory.get("base-1").state).toBe("live");
      expect(game.recoveryLog).toEqual([]);
      expect(game.getBallBodies().map(({ id }) => id)).toEqual(["base-1"]);
    } finally {
      game.dispose();
    }
  },
  60000,
);

it.each([2, 4])(
  "accounts for four simultaneous competitive outlane drains at %s microsteps",
  (microsteps) => {
    const game = new GameSimulation(
      null,
      4,
      144,
      0,
      microsteps,
      false,
      false,
      false,
      true,
    );
    try {
      game.start();
      const players = [1, 2, 3, 4] as const;
      for (
        let i = 0;
        i < 1400 &&
        players.some(
          (player) =>
            game.rules.inventory.get(`base-${player}`).state !== "live" ||
            game["balls"].get(`base-${player}`)!.lane !== null,
        );
        i++
      )
        game.step();
      for (const player of players) {
        expect(game.rules.inventory.get(`base-${player}`).state).toBe("live");
        expect(game["balls"].get(`base-${player}`)!.lane).toBeNull();
      }
      const scores = players.map((player) => game.rules.ledger.score(player));
      for (const player of players) {
        const body = game["balls"].get(`base-${player}`)!.physics.body;
        const side = player === 1 || player === 3 ? 1 : -1;
        const point = cornerPoint(cornerFrame(player), 0.12, side * 0.32);
        point.y = crownHeight(point.x, point.z) + 0.014;
        body.setTranslation(point, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      const drained = new Set<number>();
      for (
        let i = 0;
        i < 1200 && drained.size < 4 && game.rules.match.phase === "running";
        i++
      ) {
        game.step();
        for (const player of players)
          if (game.rules.inventory.get(`base-${player}`).state === "trough")
            drained.add(player);
      }
      expect(game.faultMessage).toBeNull();
      expect(drained.size).toBe(4);
      expect(
        players.map((player, i) => game.rules.ledger.score(player) - scores[i]),
      ).toEqual([-1000, -1000, -1000, -1000]);
      const returned = new Set<number>();
      for (
        let i = 0;
        i < 2400 && returned.size < 4 && game.rules.match.phase === "running";
        i++
      ) {
        game.step();
        for (const player of players)
          if (game.rules.inventory.get(`base-${player}`).state === "live")
            returned.add(player);
      }
      expect(game.faultMessage).toBeNull();
      expect(returned.size).toBe(4);
      expect(game.recoveryLog).toEqual([]);
    } finally {
      game.dispose();
    }
  },
  60000,
);

it.each([2, 4])(
  "credits an attributed outlane attack once at %s microsteps",
  (microsteps) => {
    const game = new GameSimulation(
      null,
      4,
      144,
      0,
      microsteps,
      false,
      false,
      false,
      true,
    );
    try {
      game.start();
      for (
        let i = 0;
        i < 1400 &&
        (game.rules.inventory.get("base-1").state !== "live" ||
          game["balls"].get("base-1")!.lane !== null);
        i++
      )
        game.step();
      expect(game.rules.inventory.get("base-1").state).toBe("live");
      expect(game["balls"].get("base-1")!.lane).toBeNull();
      // Seed attribution at a boundary; the drain, collision and return remain physical.
      game.rules.reducer.reduce([
        {
          kind: "flipper",
          priority: "flipper",
          tick: game.rules.match.tick,
          microstep: 0,
          hitFraction: 0,
          featureId: "fixture-flipper-1",
          ballId: "base-1",
          sequence: 0,
          player: 1,
          impulse: 1,
        },
      ]);
      expect(game.rules.reducer.attribution("base-1").attackEligible).toBe(
        true,
      );
      const priorEntries = game.rules.ledger.history().length;
      const body = game["balls"].get("base-1")!.physics.body;
      const point = cornerPoint(cornerFrame(2), 0.12, -0.32);
      point.y = crownHeight(point.x, point.z) + 0.014;
      body.setTranslation(point, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      for (
        let i = 0;
        i < 1200 &&
        game.rules.inventory.get("base-1").state === "live" &&
        game.rules.match.phase === "running";
        i++
      )
        game.step();
      expect(game.rules.inventory.get("base-1").state).toBe("trough");
      expect(
        game.rules.ledger
          .history()
          .slice(priorEntries)
          .filter((entry) => entry.eventId.startsWith("base-1-"))
          .map(({ reason, player, points }) => ({ reason, player, points })),
      ).toEqual([
        { reason: "drain", player: 2, points: -1000 },
        { reason: "attack", player: 1, points: 2000 },
      ]);
      expect(game.faultMessage).toBeNull();
    } finally {
      game.dispose();
    }
  },
  60000,
);

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [2, 4].flatMap((microsteps) =>
      [
        [0.12, 0.32, 0, 0],
        [0.08, 0.315, 0, 0],
        [0.14, 0.329, 0, 0],
        [0.12, 0.32, -0.2, 0],
        [0.12, 0.32, 0.2, 0],
        [0.12, 0.32, 0, -0.2],
        [0.12, 0.32, 0, 0.2],
      ].map(([u, s, vu, vs]) => [player, microsteps, u, s, vu, vs] as const),
    ),
  ),
)(
  "retains a covered outlane ball while corner %s's feeder is busy at %s microsteps, u=%s s=%s velocity=%s/%s",
  (player, microsteps, u, s, vu, vs) => {
    const game = new GameSimulation(
      player,
      1,
      144,
      0,
      microsteps,
      false,
      false,
      false,
      true,
    );
    try {
      game.start();
      for (
        let i = 0;
        i < 1200 &&
        (game.rules.inventory.get("base-1").state !== "live" ||
          game["balls"].get("base-1")!.lane !== null);
        i++
      )
        game.step();
      expect(game["balls"].get("base-1")!.lane).toBeNull();
      const body = game["balls"].get("base-1")!.physics.body,
        feed = game.feeds[player - 1],
        lease = {};
      expect(feed.claim(lease, "service")).toBe(true);
      const side = player === 1 || player === 3 ? 1 : -1,
        frame = cornerFrame(player),
        p = cornerPoint(frame, u, side * s);
      p.y = crownHeight(p.x, p.z) + 0.014;
      body.setTranslation(p, true);
      body.setLinvel(
        {
          x: vu * frame.inward.x + vs * side * frame.right.x,
          y: vu * frame.inward.y + vs * side * frame.right.y,
          z: vu * frame.inward.z + vs * side * frame.right.z,
        },
        true,
      );
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      let hidden = false,
        drained = false,
        reachedSump = false;
      for (let i = 0; i < 1800 && game.rules.match.phase === "running"; i++) {
        game.step();
        drained ||= game.rules.inventory.get("base-1").state === "trough";
        if (drained && body.isValid() && game["returnHidden"](body))
          hidden = true;
        if (drained && body.isValid()) {
          const at = body.translation(),
            dx = at.x - frame.origin.x,
            dy = at.y - frame.origin.y,
            dz = at.z - frame.origin.z,
            localU =
              dx * frame.inward.x + dy * frame.inward.y + dz * frame.inward.z,
            localS =
              side *
              (dx * frame.right.x + dy * frame.right.y + dz * frame.right.z);
          reachedSump ||=
            localS < 0.1465 && localU > -0.0385 && localU < 0.0225;
        }
        if (hidden) {
          expect(body.isValid()).toBe(true);
          expect(game["returnHidden"](body)).toBe(true);
          expect(game.rules.inventory.get("base-1").state).toBe("trough");
        }
      }
      expect(hidden).toBe(true);
      expect(reachedSump).toBe(true);
      if (process.env.OUTLANE_BLOCKED_TRACE)
        process.stderr.write(
          JSON.stringify({
            player,
            microsteps,
            u,
            s,
            vu,
            vs,
            position: body.translation(),
            velocity: body.linvel(),
          }) + "\n",
        );
      expect(game.faultMessage).toBeNull();
      expect(game.recoveryLog).toEqual([]);
      feed.release(lease);
      let fed = false;
      for (let i = 0; i < 1800 && game.rules.match.phase === "running"; i++) {
        game.step();
        fed ||= game.isBallFeeding("base-1");
        if (fed && game.rules.inventory.get("base-1").state === "live") break;
      }
      expect(fed).toBe(true);
      expect(game.rules.inventory.get("base-1").state).toBe("live");
      expect(game.faultMessage).toBeNull();
    } finally {
      game.dispose();
    }
  },
  60000,
);

it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [2, 4].flatMap((microsteps) =>
      [false, true].map((blocked) => [player, microsteps, blocked] as const),
    ),
  ),
)(
  "queues two balls through corner %s's physical outlane and feeder at %s microsteps, initially blocked=%s",
  (player, microsteps, blocked) => {
    const game = new GameSimulation(
      player,
      2,
      144,
      0,
      microsteps,
      false,
      false,
      false,
      true,
    );
    try {
      game.start();
      const ids = ["base-1", "base-2"];
      for (
        let i = 0;
        i < 3000 &&
        ids.some(
          (id) =>
            game.rules.inventory.get(id).state !== "live" ||
            game["balls"].get(id)?.lane !== null,
        );
        i++
      )
        game.step();
      for (const id of ids) {
        expect(game.rules.inventory.get(id).state).toBe("live");
        expect(game["balls"].get(id)?.lane).toBeNull();
      }
      const frame = cornerFrame(player),
        side = player === 1 || player === 3 ? 1 : -1,
        feed = game.feeds[player - 1],
        lease = {};
      if (blocked) expect(feed.claim(lease, "service")).toBe(true);
      for (const [index, id] of ids.entries()) {
        const body = game["balls"].get(id)!.physics.body,
          p = cornerPoint(frame, index === 0 ? 0.08 : 0.15, side * 0.325);
        p.y = crownHeight(p.x, p.z) + 0.014;
        body.setTranslation(p, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      }
      const drained = new Set<string>(),
        fed = new Set<string>(),
        returned = new Set<string>();
      if (blocked) {
        for (let i = 0; i < 1800 && game.rules.match.phase === "running"; i++) {
          game.step();
          for (const id of ids)
            if (game.rules.inventory.get(id).state === "trough")
              drained.add(id);
        }
        expect([...drained].sort()).toEqual(ids);
        for (const id of ids) {
          const body = game["balls"].get(id)!.physics.body;
          expect(body.isValid()).toBe(true);
          expect(game["returnHidden"](body)).toBe(true);
        }
        expect(game.faultMessage).toBeNull();
        feed.release(lease);
      }
      for (
        let i = 0;
        i < 3600 && returned.size < 2 && game.rules.match.phase === "running";
        i++
      ) {
        game.step();
        for (const id of ids) {
          const state = game.rules.inventory.get(id).state;
          if (state === "trough") drained.add(id);
          if (drained.has(id) && game.isBallFeeding(id)) fed.add(id);
          if (fed.has(id) && state === "live") returned.add(id);
        }
      }
      expect(game.faultMessage).toBeNull();
      expect([...drained].sort()).toEqual(ids);
      expect([...fed].sort()).toEqual(ids);
      expect([...returned].sort()).toEqual(ids);
      expect(game.recoveryLog).toEqual([]);
    } finally {
      game.dispose();
    }
  },
  60000,
);

it.each([2, 4])(
  "retires an outlane extra only after it reaches the covered sump at %s microsteps",
  (microsteps) => {
    const game = new GameSimulation(
      null,
      4,
      144,
      0,
      microsteps,
      false,
      false,
      false,
      true,
    );
    try {
      game.start();
      for (let i = 0; i < 400; i++) game.step();
      expect(
        game.rules.inventory.reserveCapture("fixture", "base-1", true),
      ).toBe(true);
      const [extra] = game.rules.inventory.commitCapture("fixture");
      game.rules.shooters.enqueue({
        ballId: extra,
        seat: 2,
        readyTick: game.rules.match.tick,
        reason: "new-multiball",
        controller: 1,
      });
      for (
        let i = 0;
        i < 4000 &&
        (game.rules.inventory.get(extra).state !== "live" ||
          game["balls"].get(extra)?.lane !== null) &&
        game.rules.match.phase === "running";
        i++
      )
        game.step();
      expect(game.rules.inventory.get(extra).state).toBe("live");
      expect(game["balls"].get(extra)?.lane).toBeNull();
      const body = game["balls"].get(extra)!.physics.body,
        remove = game.world.removeRigidBody.bind(game.world);
      let removedAtSump = false,
        removedHidden = false;
      vi.spyOn(game.world, "removeRigidBody").mockImplementation(
        (candidate) => {
          if (candidate.handle === body.handle) {
            removedAtSump = outlaneInsideSump(candidate.translation(), 1);
            removedHidden = game["returnHidden"](candidate);
          }
          remove(candidate);
        },
      );
      const p = cornerPoint(cornerFrame(1), 0.12, 0.32);
      p.y = crownHeight(p.x, p.z) + 0.014;
      body.setTranslation(p, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      for (
        let i = 0;
        i < 1800 && body.isValid() && game.rules.match.phase === "running";
        i++
      )
        game.step();
      expect(game.faultMessage).toBeNull();
      expect(game.rules.inventory.get(extra).state).toBe("retired");
      expect(body.isValid()).toBe(false);
      expect(removedAtSump).toBe(true);
      expect(removedHidden).toBe(true);
    } finally {
      game.dispose();
    }
  },
  60000,
);

it.each([2, 4])(
  "handles four simultaneous base-and-extra outlane pairs at %s microsteps",
  (microsteps) => {
    const game = new GameSimulation(
      null,
      4,
      144,
      0,
      microsteps,
      false,
      false,
      false,
      true,
    );
    try {
      game.start();
      const bases = ["base-1", "base-2", "base-3", "base-4"];
      for (
        let i = 0;
        i < 2400 &&
        bases.some(
          (id) =>
            game.rules.inventory.get(id).state !== "live" ||
            game["balls"].get(id)?.lane !== null,
        );
        i++
      )
        game.step();
      for (const id of bases)
        expect(game.rules.inventory.get(id).state).toBe("live");
      // Fixture setup allocates legitimate extra tokens and serves them through
      // the real launchers. It does not claim a physical lock-shot success.
      const extras: string[] = [];
      for (const [i, id] of bases.slice(0, 2).entries()) {
        const reservation = `fixture-eight-${i}`;
        expect(game.rules.inventory.reserveCapture(reservation, id, true)).toBe(
          true,
        );
        extras.push(...game.rules.inventory.commitCapture(reservation));
        game.rules.inventory.transition(id, "locked", "ejecting");
        game.rules.inventory.transition(id, "ejecting", "live");
      }
      for (const [i, id] of extras.entries())
        game.rules.shooters.enqueue({
          ballId: id,
          seat: (i + 1) as 1 | 2 | 3 | 4,
          readyTick: game.rules.match.tick,
          reason: "new-multiball",
          controller: (i + 1) as 1 | 2 | 3 | 4,
        });
      for (
        let i = 0;
        i < 5000 &&
        extras.some(
          (id) =>
            game.rules.inventory.get(id).state !== "live" ||
            game["balls"].get(id)?.lane !== null,
        ) &&
        game.rules.match.phase === "running";
        i++
      )
        game.step();
      for (const id of extras) {
        expect(game.rules.inventory.get(id).state).toBe("live");
        expect(game["balls"].get(id)?.lane).toBeNull();
      }
      const extraBodies = extras.map(
        (id) => game["balls"].get(id)!.physics.body,
      );
      const safelyRemoved = new Set<string>();
      const remove = game.world.removeRigidBody.bind(game.world);
      vi.spyOn(game.world, "removeRigidBody").mockImplementation((body) => {
        const index = extraBodies.indexOf(body);
        if (
          index >= 0 &&
          outlaneInsideSump(body.translation(), (index + 1) as 1 | 2 | 3 | 4) &&
          game["returnHidden"](body)
        )
          safelyRemoved.add(extras[index]);
        remove(body);
      });
      for (let i = 0; i < 4; i++) {
        const player = (i + 1) as 1 | 2 | 3 | 4,
          frame = cornerFrame(player),
          side = player === 1 || player === 3 ? 1 : -1;
        for (const [j, id] of [bases[i], extras[i]].entries()) {
          const body = game["balls"].get(id)!.physics.body,
            p = cornerPoint(frame, j === 0 ? 0.08 : 0.15, side * 0.325);
          p.y = crownHeight(p.x, p.z) + 0.014;
          body.setTranslation(p, true);
          body.setLinvel({ x: 0, y: 0, z: 0 }, true);
          body.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
      }
      const drained = new Set<string>(),
        returned = new Set<string>();
      for (
        let i = 0;
        i < 5000 &&
        (returned.size < 4 || safelyRemoved.size < 4) &&
        game.rules.match.phase === "running";
        i++
      ) {
        game.step();
        for (const id of bases) {
          const state = game.rules.inventory.get(id).state;
          if (state === "trough" || state === "shooter") drained.add(id);
          if (drained.has(id) && state === "live") returned.add(id);
        }
      }
      expect(game.faultMessage).toBeNull();
      expect([...drained].sort()).toEqual([...bases].sort());
      expect([...returned].sort()).toEqual([...bases].sort());
      expect([...safelyRemoved].sort()).toEqual([...extras].sort());
      for (const id of extras)
        expect(game.rules.inventory.get(id).state).toBe("retired");
      expect(game.recoveryLog).toEqual([]);
    } finally {
      game.dispose();
    }
  },
  120000,
);

it("pauses rather than losing a retired outlane ball that cannot reach its sump", () => {
  const game = new GameSimulation(
    null,
    4,
    144,
    0,
    4,
    false,
    false,
    false,
    true,
  );
  try {
    game.start();
    for (let i = 0; i < 400; i++) game.step();
    expect(game.rules.inventory.reserveCapture("fixture", "base-1", true)).toBe(
      true,
    );
    const [extra] = game.rules.inventory.commitCapture("fixture");
    game.rules.shooters.enqueue({
      ballId: extra,
      seat: 2,
      readyTick: game.rules.match.tick,
      reason: "new-multiball",
      controller: 1,
    });
    for (
      let i = 0;
      i < 4000 &&
      (game.rules.inventory.get(extra).state !== "live" ||
        game["balls"].get(extra)?.lane !== null) &&
      game.rules.match.phase === "running";
      i++
    )
      game.step();
    const body = game["balls"].get(extra)!.physics.body;
    const p = cornerPoint(cornerFrame(1), 0.12, 0.32);
    p.y = crownHeight(p.x, p.z) + 0.014;
    body.setTranslation(p, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (
      let i = 0;
      i < 500 && game.rules.inventory.get(extra).state !== "retired";
      i++
    )
      game.step();
    expect(game.rules.inventory.get(extra).state).toBe("retired");
    const pending = game["pendingOutlaneSump"].get(extra);
    expect(pending).toBeDefined();
    expect(outlaneInsideSump(body.translation(), 1)).toBe(false);
    body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
    while (game.rules.match.tick < pending!.since + 3600)
      game.rules.match.clock.advance();
    game.step();
    expect(game.rules.match.phase).toBe("paused");
    expect(game.faultMessage).toContain(
      `Retired ball ${extra} did not reach the outlane sump`,
    );
    expect(body.isValid()).toBe(true);
    game.resume();
    expect(game.rules.match.phase).toBe("paused");
  } finally {
    game.dispose();
  }
}, 60000);
