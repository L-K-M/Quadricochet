import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { Point3 } from "./planar-frame";

const covers = new WeakMap<RAPIER.Collider, RAPIER.Collider>();

/** Return the separate roof collider belonging to a covered trough. */
export function curvedTrackCover(
  track: RAPIER.Collider,
): RAPIER.Collider | null {
  return covers.get(track) ?? null;
}

/** Attach an additional protective collider to a curved track. */
export function attachCurvedTrackCover(
  track: RAPIER.Collider,
  cover: RAPIER.Collider,
): void {
  covers.set(track, cover);
}

/** Continuous, open-sided physical trough; optional clear top guards its first portion. */
export function buildCurvedTrack(
  world: RAPIER.World,
  points: readonly Point3[],
  width = 0.05,
  railHeight = 0.08,
  coveredFraction = 0,
  startWidth = width,
  floorFraction = 1,
  railFraction = 1,
  widthAt?: (center: Point3, t: number) => number,
  coverHeight = 0.065,
  divisions = 80,
  /**
   * Weld coplanar internal edges. Without this, a fast ball moving parallel
   * to the trough inside the contact prediction distance can be struck by a
   * ghost edge normal and gain energy.
   */
  fixedInternalEdges = false,
): RAPIER.Collider {
  if (
    points.length < 3 ||
    !points.every((p) => [p.x, p.y, p.z].every(Number.isFinite)) ||
    !Number.isFinite(width) ||
    width < 0.0405 ||
    !Number.isFinite(railHeight) ||
    railHeight < 0.04 ||
    !Number.isFinite(coveredFraction) ||
    coveredFraction < 0 ||
    coveredFraction > 1 ||
    !Number.isFinite(startWidth) ||
    startWidth < 0.0405 ||
    (coveredFraction > 0 && railHeight < 0.065) ||
    !Number.isFinite(floorFraction) ||
    floorFraction < 0 ||
    floorFraction > 1 ||
    !Number.isFinite(railFraction) ||
    railFraction < 0 ||
    railFraction > 1 ||
    !Number.isFinite(coverHeight) ||
    coverHeight < 0.04 ||
    !Number.isInteger(divisions) ||
    divisions < 8 ||
    typeof fixedInternalEdges !== "boolean" ||
    (coveredFraction > 0 && coverHeight > railHeight)
  )
    throw new RangeError("Invalid curved track");
  for (let i = 1; i < points.length; i++)
    if (
      Math.hypot(
        points[i].x - points[i - 1].x,
        points[i].y - points[i - 1].y,
        points[i].z - points[i - 1].z,
      ) < 0.001
    )
      throw new RangeError("Curved track points are too close");
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
    false,
    "centripetal",
  );
  const vertices: number[] = [],
    indices: number[] = [],
    coverIndices: number[] = [];
  for (let i = 0; i <= divisions; i++) {
    const t = i / divisions,
      center = curve.getPoint(t),
      tangent = curve.getTangent(t);
    const length = Math.hypot(tangent.x, tangent.z);
    if (length < 1e-6) throw new RangeError("Vertical curved track");
    const side = { x: -tangent.z / length, z: tangent.x / length };
    const sectionWidth =
      widthAt?.(center, t) ?? startWidth + (width - startWidth) * t;
    if (!Number.isFinite(sectionWidth) || sectionWidth < 0.0405)
      throw new RangeError("Curved track section is too narrow");
    const floorY = center.y;
    for (const offset of [-sectionWidth / 2, sectionWidth / 2]) {
      const x = center.x + side.x * offset,
        z = center.z + side.z * offset;
      vertices.push(
        x,
        floorY,
        z,
        x,
        floorY + railHeight,
        z,
        x,
        floorY + coverHeight,
        z,
      );
    }
    for (const offset of [-sectionWidth / 2, sectionWidth / 2]) {
      vertices.push(
        center.x + side.x * offset,
        floorY - 0.006,
        center.z + side.z * offset,
      );
    }
  }
  for (let i = 0; i < divisions; i++) {
    const a = i * 8,
      b = (i + 1) * 8;
    if ((i + 1) / divisions <= floorFraction) {
      indices.push(a, a + 3, b, a + 3, b + 3, b);
      indices.push(a + 6, b + 6, a + 7, a + 7, b + 6, b + 7);
      indices.push(a, a + 6, b, a + 6, b + 6, b);
      indices.push(a + 3, b + 3, a + 7, a + 7, b + 3, b + 7);
    }
    if ((i + 1) / divisions <= railFraction) {
      if ((i + 1) / divisions <= coveredFraction) {
        // Weld the cover edge into each wall, avoiding a T-junction when the
        // cover sits below the top of the side rail.
        indices.push(a, b, a + 2, a + 2, b, b + 2);
        indices.push(a + 3, a + 5, b + 3, a + 5, b + 5, b + 3);
        if (coverHeight < railHeight) {
          indices.push(a + 2, b + 2, a + 1, a + 1, b + 2, b + 1);
          indices.push(a + 5, a + 4, b + 5, a + 4, b + 4, b + 5);
        }
      } else {
        indices.push(a, b, a + 1, a + 1, b, b + 1);
        indices.push(a + 3, a + 4, b + 3, a + 4, b + 4, b + 3);
      }
    }
    if ((i + 1) / divisions <= coveredFraction)
      coverIndices.push(a + 2, b + 2, a + 5, a + 5, b + 2, b + 5);
  }
  const verticesData = new Float32Array(vertices);
  const flags = fixedInternalEdges
    ? RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED
    : undefined;
  const cover = coverIndices.length
    ? world.createCollider(
        RAPIER.ColliderDesc.trimesh(
          verticesData,
          new Uint32Array(coverIndices),
          flags,
        ).setFriction(0.1),
      )
    : null;
  const track = world.createCollider(
    RAPIER.ColliderDesc.trimesh(
      verticesData,
      new Uint32Array(indices),
      flags,
    ).setFriction(0.1),
  );
  if (cover) covers.set(track, cover);
  return track;
}
