import { beforeAll, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import { GameSimulation } from "../src/simulation/game";
import { cornerFrame } from "../src/table/corners";
import { ServiceShieldPassageLab } from "../src/physics/service-shield-passage-lab";
import { ServiceChuteLab } from "../src/physics/service-chute-lab";
import { ServiceChuteEnclosureLab } from "../src/physics/service-chute-enclosure-lab";
import { ServiceOverflowLab } from "../src/physics/service-overflow-lab";
import { sweptCuboids } from "./helpers/swept-cuboids";
import { CHUTE_OVERFLOW_STROKE } from "../src/physics/service-overflow-pusher-lab";

beforeAll(async () => {
  await RAPIER.init();
});

it("detects a real cuboid sweep and rejects an adjacent parallel pass", () => {
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  try {
    const a = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.01, 0.01, 0.01),
    );
    const b = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.01, 0.01, 0.01).setTranslation(0.05, 0, 0),
    );
    const movement = { x: 0.1, y: 0, z: 0 };
    const hit = sweptCuboids(a, b, movement);
    expect(hit).not.toBeNull();
    expect(hit!).toBeGreaterThan(0.29);
    expect(hit!).toBeLessThan(0.31);
    b.setTranslation({ x: 0.05, y: 0, z: 0.021 });
    expect(sweptCuboids(a, b, movement)).toBeNull();
  } finally {
    world.free();
  }
});

it.each([1, 2, 3, 4] as const)(
  "casts the full chute overflow stroke clear of hardware at seat %s",
  (seat) => {
    const game = new GameSimulation(null, 4, 144, 0, 2, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const tray = game.serviceTrays[seat - 1];
      const passage = new ServiceShieldPassageLab(tray);
      const chute = new ServiceChuteLab(passage);
      const enclosure = new ServiceChuteEnclosureLab(chute);
      const pocket = new ServiceOverflowLab(tray, {
        u: 0.22,
        s: 0.36,
        h: 0.2235,
      });
      pocket.gate.requestOpen(true);
      for (let i = 0; i < 1000 && !pocket.gate.readyForStriker; i++) {
        pocket.gate.step(game.world.timestep, []);
        game.world.step();
      }
      expect(pocket.gate.readyForStriker).toBe(true);
      const striker = pocket.pusher.collider;
      const direction = cornerFrame(seat).inward;
      const sweep = {
        x: direction.x * CHUTE_OVERFLOW_STROKE,
        y: direction.y * CHUTE_OVERFLOW_STROKE,
        z: direction.z * CHUTE_OVERFLOW_STROKE,
      };
      const zero = { x: 0, y: 0, z: 0 };
      const groups = {
        tray: tray.fixed,
        passage: passage.tunnel,
        chute: chute.fixed,
        enclosure: enclosure.colliders,
        pocket: pocket.fixed,
        walls: [
          chute.outerWall.collider,
          ...chute.sideWalls.map((w) => w.collider),
        ],
        gate: [pocket.gate.collider],
      };
      const hits: {
        handle: number;
        toi: number;
        name: string;
        distance: number | null;
      }[] = [];
      game.world.forEachCollider((other) => {
        if (other === striker || other.isSensor()) return;
        const hit = striker.shape.castShape(
          striker.translation(),
          striker.rotation(),
          sweep,
          other.shape,
          other.translation(),
          other.rotation(),
          zero,
          0,
          1,
          true,
        );
        if (other.shape.type === RAPIER.ShapeType.Cuboid) {
          const toi = sweptCuboids(striker, other, sweep);
          if (toi !== null)
            hits.push({
              handle: other.handle,
              toi,
              name: "cuboid",
              distance: null,
            });
          return;
        }
        if (hit) {
          const time = Math.min(1, hit.time_of_impact + 0.001);
          const p = striker.translation();
          const contact = striker.shape.contactShape(
            {
              x: p.x + sweep.x * time,
              y: p.y + sweep.y * time,
              z: p.z + sweep.z * time,
            },
            striker.rotation(),
            other.shape,
            other.translation(),
            other.rotation(),
            0.001,
          );
          const name =
            Object.entries(groups)
              .flatMap(([group, list]) =>
                list.map((c, i) =>
                  c.handle === other.handle ? `${group}[${i}]` : "",
                ),
              )
              .filter(Boolean)
              .join(",") || "other";
          hits.push({
            handle: other.handle,
            toi: hit.time_of_impact,
            name,
            distance: contact?.distance ?? null,
          });
        }
      });
      expect(hits).toEqual([]);
    } finally {
      game.dispose();
    }
  },
  30000,
);

it.each([1, 2, 3, 4] as const)(
  "keeps the adaptive feeder lowering sweep clear of assembled hardware at seat %s",
  (seat) => {
    const game = new GameSimulation(null, 4, 144, 0, 4, true, true);
    try {
      for (const old of game.getBallBodies())
        game.world.removeRigidBody(old.body);
      const pusher = game.feeds[seat - 1].pusher;
      const initial = pusher.replayState();
      const direction = new THREE.Vector3(
        initial.holding.x - initial.staged.x,
        0,
        initial.holding.z - initial.staged.z,
      ).normalize();
      const rotation = pusher.collider.rotation();
      const half = pusher.collider.halfExtents()!;
      for (const setback of [0, 0.0025, 0.005, 0.0052, 0.0065]) {
        const proxy = game.world.createCollider(
          RAPIER.ColliderDesc.cuboid(half.x, half.y, half.z)
            .setTranslation(
              initial.parked.x,
              initial.parked.y,
              initial.parked.z,
            )
            .setRotation(rotation),
        );
        const sweep = {
          x: initial.staged.x - initial.parked.x - direction.x * setback,
          y: initial.staged.y - initial.parked.y,
          z: initial.staged.z - initial.parked.z - direction.z * setback,
        };
        const hits: number[] = [];
        game.world.forEachCollider((other) => {
          if (
            other.handle === proxy.handle ||
            other.handle === pusher.collider.handle ||
            other.isSensor()
          )
            return;
          if (other.shape.type === RAPIER.ShapeType.Cuboid) {
            if (sweptCuboids(proxy, other, sweep) !== null)
              hits.push(other.handle);
          } else if (
            proxy.shape.castShape(
              proxy.translation(),
              proxy.rotation(),
              sweep,
              other.shape,
              other.translation(),
              other.rotation(),
              { x: 0, y: 0, z: 0 },
              0,
              1,
              true,
            )
          )
            hits.push(other.handle);
        });
        expect(hits).toEqual([]);
        game.world.removeCollider(proxy, true);
      }
    } finally {
      game.dispose();
    }
  },
);
