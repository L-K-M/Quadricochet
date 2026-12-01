import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame, cornerPoint } from "../src/table/corners";
import { crownHeight } from "../src/table/crown";
beforeAll(async () => {
  await RAPIER.init();
});
it.each(
  ([1, 2, 3, 4] as const).flatMap((player) =>
    [2, 4].flatMap((microsteps) =>
      [1, 3, 8].flatMap((speed) =>
        [
          [speed, 0],
          [-speed, 0],
          [0, speed],
          [0, -speed],
          [speed / Math.SQRT2, speed / Math.SQRT2],
          [speed / Math.SQRT2, -speed / Math.SQRT2],
          [-speed / Math.SQRT2, speed / Math.SQRT2],
          [-speed / Math.SQRT2, -speed / Math.SQRT2],
        ].map(([vu, vs]) => [player, microsteps, vu, vs] as const),
      ),
    ),
  ),
)(
  "contains a moving outlane-area ball at corner %s, %s microsteps, velocity %s/%s",
  (player, microsteps, vu, vs) => {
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
      expect(game["balls"].get("base-1")?.lane).toBeNull();
      const frame = cornerFrame(player),
        side = player === 1 || player === 3 ? 1 : -1,
        body = game["balls"].get("base-1")!.physics.body,
        p = cornerPoint(frame, 0.12, side * 0.32);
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
      let hiddenLiveTicks = 0;
      for (let i = 0; i < 2400 && game.rules.match.phase === "running"; i++) {
        game.step();
        const current = game["balls"].get("base-1");
        hiddenLiveTicks =
          current &&
          current.lane === null &&
          game.rules.inventory.get("base-1").state === "live" &&
          game["returnHidden"](current.physics.body)
            ? hiddenLiveTicks + 1
            : 0;
        expect(hiddenLiveTicks).toBeLessThan(240);
        for (const { body: active } of game.getBallBodies()) {
          const at = active.translation();
          if (process.env.OUTLANE_SPEED_TRACE && at.y < 0.04) {
            const d = {
              x: at.x - frame.origin.x,
              y: at.y - frame.origin.y,
              z: at.z - frame.origin.z,
            };
            const dot = (v: { x: number; y: number; z: number }) =>
              d.x * v.x + d.y * v.y + d.z * v.z;
            const broadphasePairs: string[] = [];
            game.world.contactPairsWith(active.collider(0), (other) => {
              const index = game.outlaneColliders.findIndex(
                (c) => c.handle === other.handle,
              );
              const sump = game.sumps.findIndex(
                (c) => c.handle === other.handle,
              );
              if (index >= 0) broadphasePairs.push(`outlane-${index}`);
              else if (sump >= 0) broadphasePairs.push(`sump-${sump}`);
              else broadphasePairs.push(`other-${other.handle}`);
            });
            process.stderr.write(
              JSON.stringify({
                step: i,
                at,
                u: dot(frame.inward),
                s: side * dot(frame.right),
                h: dot(frame.normal),
                velocity: active.linvel(),
                state: game.rules.inventory.get("base-1").state,
                broadphasePairs,
              }) + "\n",
            );
          }
          expect(Math.abs(at.x)).toBeLessThan(1.23);
          expect(Math.abs(at.z)).toBeLessThan(0.705);
          expect(at.y).toBeGreaterThan(-0.3);
          expect(at.y).toBeLessThan(0.46);
        }
      }
      expect(game.faultMessage).toBeNull();
      expect(game.recoveryLog).toEqual([]);
    } finally {
      game.dispose();
    }
  },
  60000,
);
