import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { CrossoverLab } from "../src/physics/crossover-lab";
import { buildRampApproach } from "../src/physics/ramp-approach";
import { COMPACT_FORK, ForkLab } from "../src/physics/fork-lab";
import { PlanarFrame } from "../src/physics/planar-frame";
import { buildRampTurnLab, rampTurnPoints } from "../src/physics/ramp-turn-lab";
await RAPIER.init();
const game = new GameSimulation(null, 4, 144);
try {
  const world = game.world,
    labels = new Map<number, string>();
  world.forEachCollider((c) => labels.set(c.handle, "game"));
  new CrossoverLab(world, { continuousInlets: true });
  world.forEachCollider((c) => {
    if (!labels.has(c.handle)) labels.set(c.handle, "junction");
  });
  for (const player of [1, 2, 3, 4] as const) {
    const ramp = buildRampApproach(world, player).collider;
    labels.set(ramp.handle, `ramp-${player}`);
  }
  for (const player of [1, 2, 3, 4] as const) {
    const sx = player === 1 || player === 4 ? -1 : 1,
      sz = player <= 2 ? -1 : 1;
    new ForkLab(
      world,
      Math.PI / 60,
      new PlanarFrame(
        { x: sx * 0.7, y: 0.25, z: sz * 0.5 },
        sx < 0 ? Math.PI : 0,
      ),
      COMPACT_FORK,
    );
    world.forEachCollider((c) => {
      if (!labels.has(c.handle)) labels.set(c.handle, `fork-${player}`);
    });
  }
  for (const player of [1, 2, 3, 4] as const) {
    const prior: RAPIER.Collider[] = [];
    world.forEachCollider((c) => prior.push(c));
    const turn = buildRampTurnLab(world, player),
      hits = prior
        .filter((c) =>
          turn.intersectsShape(c.shape, c.translation(), c.rotation()),
        )
        .map((c) => ({ name: labels.get(c.handle), at: c.translation() }));
    labels.set(turn.handle, `turn-${player}`);
    const curve = new THREE.CatmullRomCurve3(
      rampTurnPoints(player),
      false,
      "centripetal",
    );
    let radius = Infinity,
      maxX = 0,
      maxZ = 0,
      maxY = -Infinity,
      minAt = 0;
    for (let i = 1; i < 1000; i++) {
      const a = curve.getPoint((i - 1) / 1000),
        b = curve.getPoint(i / 1000),
        c = curve.getPoint((i + 1) / 1000);
      const ab = Math.hypot(a.x - b.x, a.z - b.z),
        bc = Math.hypot(b.x - c.x, b.z - c.z),
        ca = Math.hypot(c.x - a.x, c.z - a.z),
        cross = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
      if (cross > 1e-12) {
        const candidate = (ab * bc * ca) / (2 * cross);
        if (candidate < radius) {
          radius = candidate;
          minAt = i / 1000;
        }
      }
      const t = curve.getTangent(i / 1000),
        l = Math.hypot(t.x, t.z);
      maxX = Math.max(maxX, Math.abs(b.x) + 0.025 * Math.abs(t.z / l));
      maxZ = Math.max(maxZ, Math.abs(b.z) + 0.025 * Math.abs(t.x / l));
      maxY = Math.max(maxY, b.y + 0.08);
    }
    console.log(
      JSON.stringify({
        player,
        hits,
        minCenterlineRadius: radius,
        minAt,
        maxX,
        maxZ,
        maxY,
      }),
    );
  }
} finally {
  game.dispose();
}
