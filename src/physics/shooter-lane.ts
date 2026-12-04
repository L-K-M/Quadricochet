import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { cornerFrame, cornerPoint } from "../table/corners";
import { SpringPlunger } from "./plunger";
import { OneWayFlap } from "./one-way-flap";
import { crownHeight } from "../table/crown";
/** Seat-local u of the lane floor's open end. */
const EXIT_U = 0.4;
/** Experimental mirrored physical shooter lane. Final route and clearance remain unverified. */
export class ShooterLane {
  readonly plunger: SpringPlunger;
  readonly colliders: RAPIER.Collider[] = [];
  readonly floorColliders: RAPIER.Collider[] = [];
  readonly innerRailSegments: RAPIER.Collider[] = [];
  readonly outerRailSegments: RAPIER.Collider[] = [];
  readonly exitLip: RAPIER.Collider;
  roof: RAPIER.Collider | null = null;
  floorMesh: { vertices: Float32Array; indices: Uint32Array } | null = null;
  readonly side: number;
  readonly flap: OneWayFlap;
  replayState() {
    return {
      player: this.player,
      plunger: this.plunger.replayState(),
      flap: this.flap.replayState(),
    };
  }
  constructor(
    readonly world: RAPIER.World,
    readonly player: PlayerId,
    readonly feedOpening = false,
  ) {
    const frame = cornerFrame(player);
    this.side = player === 1 || player === 3 ? 1 : -1;
    const x = new THREE.Vector3(frame.inward.x, frame.inward.y, frame.inward.z),
      y = new THREE.Vector3(frame.normal.x, frame.normal.y, frame.normal.z),
      z = new THREE.Vector3().crossVectors(x, y);
    const q = new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, y, z),
    );
    if (feedOpening) {
      // One closed mesh joins the side feed to the lane without coplanar
      // collider edges crossing a launched ball's rolling path.
      const outline = [
        [0.04, 0.235],
        [EXIT_U, 0.235],
        [EXIT_U, 0.285],
        [0.24, 0.285],
        [0.24, 0.425],
        [0.18, 0.425],
        [0.18, 0.285],
        [0.04, 0.285],
      ].map(([u, s]) => new THREE.Vector2(u, this.side * s));
      const faces = THREE.ShapeUtils.triangulateShape(outline, []);
      const vertices = new Float32Array(
        outline.flatMap((p) => [p.x, 0.01, p.y, p.x, 0, p.y]),
      );
      const triangles: number[] = [];
      for (const [a, b, c] of faces)
        triangles.push(2 * a, 2 * b, 2 * c, 2 * a + 1, 2 * c + 1, 2 * b + 1);
      const solid: number[] = [];
      for (let i = 0; i < outline.length; i++) {
        const j = (i + 1) % outline.length;
        const wall = [2 * i, 2 * i + 1, 2 * j + 1, 2 * i, 2 * j + 1, 2 * j];
        triangles.push(...wall);
        // The exit end face is drawn but not collided with. A rolling ball
        // rests a fraction of a millimetre into the floor top, so that
        // face's top edge sat inside the solver's predicted-contact range
        // and threw fast launches up into the canopy and back down the
        // lane. The exit riser below keeps the end closed.
        if (!(outline[i].x === EXIT_U && outline[j].x === EXIT_U))
          solid.push(...wall);
      }
      const indices = new Uint32Array(triangles);
      const collider = world.createCollider(
        RAPIER.ColliderDesc.trimesh(
          vertices,
          new Uint32Array([...triangles.slice(0, faces.length * 6), ...solid]),
        )
          .setTranslation(frame.origin.x, frame.origin.y, frame.origin.z)
          .setRotation(q)
          .setFriction(0.1),
      );
      this.floorMesh = { vertices, indices };
      this.floorColliders.push(collider);
      this.colliders.push(collider);
    } else {
      const floor = cornerPoint(frame, 0.22, this.side * 0.26, 0.005);
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.18, 0.005, 0.025)
          .setTranslation(floor.x, floor.y, floor.z)
          .setRotation(q)
          .setFriction(0.1),
      );
      this.floorColliders.push(collider);
      this.colliders.push(collider);
    }
    for (const offset of [-0.032, 0.032]) {
      // Continue the exposed inner rail past the stop so a ball outside the
      // lane cannot wedge between the rail endpoint and the flap edge.
      const inner = offset * this.side < 0;
      if (feedOpening && !inner) {
        // Laboratory alternative: leave a 60 mm opening for a guarded side
        // feed. The normal game lane remains continuous until it is proven.
        for (const [start, end] of [
          [0.04, 0.18],
          [0.24, 0.4],
        ]) {
          const p = cornerPoint(
            frame,
            (start + end) / 2,
            this.side * 0.26 + offset,
            0.025,
          );
          const collider = world.createCollider(
            RAPIER.ColliderDesc.cuboid((end - start) / 2, 0.025, 0.005)
              .setTranslation(p.x, p.y, p.z)
              .setRotation(q),
          );
          this.outerRailSegments.push(collider);
          this.colliders.push(collider);
        }
        continue;
      }
      const p = cornerPoint(
        frame,
        inner ? 0.25 : 0.22,
        this.side * 0.26 + offset,
        0.025,
      );
      const collider = world.createCollider(
        RAPIER.ColliderDesc.cuboid(inner ? 0.21 : 0.18, 0.025, 0.005)
          .setTranslation(p.x, p.y, p.z)
          .setRotation(q),
      );
      this.colliders.push(collider);
      (inner ? this.innerRailSegments : this.outerRailSegments).push(collider);
    }
    if (feedOpening) {
      // A clear physical canopy prevents airborne balls from dropping behind
      // the shooter stop while keeping the waiting ball visible from above.
      const p = cornerPoint(frame, 0.2225, this.side * 0.26, 0.065);
      this.roof = world.createCollider(
        RAPIER.ColliderDesc.cuboid(0.1825, 0.005, 0.025)
          .setTranslation(p.x, p.y, p.z)
          .setRotation(q),
      );
      this.colliders.push(this.roof);
    }
    const rest = cornerPoint(frame, 0.11, this.side * 0.26, 0.024);
    this.plunger = new SpringPlunger(world, rest, frame.inward, q);
    const end = cornerPoint(frame, 0.4, this.side * 0.26),
      ground = crownHeight(end.x, end.z);
    // The riser stops at the floor slab's underside, leaving a slot far too
    // low for a ball but keeping its top edge clear of a ball rolling off
    // the floor end, for the same predicted-contact reason as above.
    const lipHeight = end.y - ground;
    this.exitLip = world.createCollider(
      RAPIER.ColliderDesc.cuboid(0.003, lipHeight / 2, 0.025)
        .setTranslation(end.x, ground + lipHeight / 2, end.z)
        .setRotation(q),
    );
    this.colliders.push(this.exitLip);
    const flapBase = cornerPoint(frame, 0.412, this.side * 0.26),
      flapGround = crownHeight(flapBase.x, flapBase.z);
    const length = 0.075;
    this.flap = new OneWayFlap(
      world,
      {
        x: flapBase.x + frame.normal.x * length,
        y: flapGround + frame.normal.y * length + 0.004,
        z: flapBase.z + frame.normal.z * length,
      },
      q,
      length,
    );
  }
  ballPosition(): { x: number; y: number; z: number } {
    return cornerPoint(
      cornerFrame(this.player),
      0.1035,
      this.side * (this.feedOpening ? 0.248 : 0.26),
      0.0235,
    );
  }
}
