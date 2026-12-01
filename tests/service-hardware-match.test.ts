import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { MATCH_TICKS } from "../src/core/clock";

beforeAll(async () => {
  await RAPIER.init();
});

it.each([144, 0, 1, 2, 3, 4, 5, 6, 7, 8])(
  "completes seed %s with all four experimental service trays installed",
  (seed) => {
    const game = new GameSimulation(null, 4, seed, seed % 4, 4, true);
    try {
      game.start();
      while (
        game.rules.match.phase === "running" &&
        game.rules.match.tick < MATCH_TICKS
      ) {
        game.step();
        if (
          process.env.SERVICE_TRACE &&
          [1000, 2000, 3000, 4000].includes(game.rules.match.tick)
        ) {
          const body = game
            .getBallBodies()
            .find(
              (ball) => ball.id === (process.env.SERVICE_BALL ?? "base-3"),
            )!.body;
          const contacts: object[] = [];
          game.world.forEachCollider((other) => {
            if (other.handle === body.collider(0).handle || other.isSensor())
              return;
            const contact = body.collider(0).contactCollider(other, 0.003);
            if (!contact) return;
            contacts.push({
              distance: contact.distance,
              position: other.translation(),
              shape: other.shape.type,
              tray: game.serviceTrays.flatMap((tray, seat) =>
                tray.fixed
                  .map((collider, part) =>
                    collider.handle === other.handle ? { seat, part } : null,
                  )
                  .filter(Boolean),
              ),
              feed: game.feeds.flatMap((feed, seat) =>
                feed.fixed
                  .map((collider, part) =>
                    collider.handle === other.handle ? { seat, part } : null,
                  )
                  .filter(Boolean),
              ),
              lane: game.lanes.flatMap((lane, seat) =>
                lane.colliders
                  .map((collider, part) =>
                    collider.handle === other.handle ? { seat, part } : null,
                  )
                  .filter(Boolean),
              ),
            });
          });
          game.world.contactPairsWith(body.collider(0), (other) => {
            const names = game.serviceTrays
              .flatMap((tray, seat) =>
                tray.fixed.map((collider, part) => ({ seat, part, collider })),
              )
              .filter(({ collider }) => collider.handle === other.handle)
              .map(({ seat, part }) => ({ seat, part }));
            game.world.contactPair(body.collider(0), other, (manifold) => {
              if (manifold.numSolverContacts())
                contacts.push({
                  tick: game.rules.match.tick,
                  position: other.translation(),
                  shape: other.shape.type,
                  names,
                  feeds: game.feeds.flatMap((feed, seat) =>
                    feed.fixed
                      .map((collider, part) =>
                        collider.handle === other.handle
                          ? { seat, part }
                          : null,
                      )
                      .filter(Boolean),
                  ),
                  lanes: game.lanes.flatMap((lane, seat) =>
                    lane.colliders
                      .map((collider, part) =>
                        collider.handle === other.handle
                          ? { seat, part }
                          : null,
                      )
                      .filter(Boolean),
                  ),
                  roof: game.serviceTrays.findIndex(
                    (tray) => tray.roof.handle === other.handle,
                  ),
                  normal: manifold.normal(),
                });
            });
          });
          process.stderr.write(
            JSON.stringify({
              position: body.translation(),
              velocity: body.linvel(),
              contacts,
            }) + "\n",
          );
        }
      }
      expect(
        game.rules.match.phase,
        `${game.faultMessage ?? "match ended early"} ${JSON.stringify(game.recoveryLog)}`,
      ).toBe("results");
      expect(game.rules.match.tick).toBe(MATCH_TICKS);
      expect(game.recoveryLog).toEqual([]);
    } finally {
      game.dispose();
    }
  },
  180000,
);
