import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { curvedTrackCover } from "../src/physics/curved-track";
import { buildForkIngressLab } from "../src/physics/fork-ingress-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it("keeps the proposed four ingress troughs clear of the table and junction", () => {
  const game = new GameSimulation(null, 4, 144);
  try {
    const world = game.world;
    const crossover = new CrossoverLab(world, { continuousInlets: true });
    const existing: RAPIER.Collider[] = [];
    world.forEachCollider((collider) => existing.push(collider));
    const floor = existing[0].handle;
    const tracks: RAPIER.Collider[] = [];
    for (const player of [1, 2, 3, 4] as const) {
      const track = buildForkIngressLab(world, player);
      const cover = curvedTrackCover(track);
      const surfaces = cover ? [track, cover] : [track];
      const collisions = [...existing, ...tracks].filter((other) => {
        // The entry intentionally joins the crown and passes its own spinner.
        if (
          other.handle === floor ||
          other.handle === game.spinners[player - 1].collider.handle
        )
          return false;
        return surfaces.some((surface) =>
          surface.intersectsShape(
            other.shape,
            other.translation(),
            other.rotation(),
          ),
        );
      });
      expect(
        collisions.map((c) => ({
          handle: c.handle,
          position: c.translation(),
          inlet: crossover.inletTracks.findIndex((parts) =>
            parts.some((part) => part.collider.handle === c.handle),
          ),
        })),
      ).toEqual([]);
      tracks.push(...surfaces);
    }
  } finally {
    game.dispose();
  }
});
