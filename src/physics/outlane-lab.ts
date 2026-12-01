import RAPIER from "@dimforge/rapier3d-compat";
import * as THREE from "three";
import type { PlayerId } from "../core/scoring";
import { cornerFrame, cornerPoint } from "../table/corners";
import { sweptSwitch, type Vec3 } from "./swept-switch";
import { BALL_RADIUS } from "../simulation/physics/crownWorld";

/** The whole ball is inside the shared sump's horizontal footprint. */
export function outlaneInsideSump(position: Vec3, player: PlayerId): boolean {
  const frame = cornerFrame(player),
    side = player === 1 || player === 3 ? 1 : -1,
    d = {
      x: position.x - frame.origin.x,
      y: position.y - frame.origin.y,
      z: position.z - frame.origin.z,
    },
    u = d.x * frame.inward.x + d.y * frame.inward.y + d.z * frame.inward.z,
    s =
      side * (d.x * frame.right.x + d.y * frame.right.y + d.z * frame.right.z),
    h = d.x * frame.normal.x + d.y * frame.normal.y + d.z * frame.normal.z;
  return (
    u > -0.052 + BALL_RADIUS &&
    u < 0.036 - BALL_RADIUS &&
    s > -0.11 + BALL_RADIUS &&
    s < 0.16 - BALL_RADIUS &&
    h < -0.09 &&
    h > -0.28 + BALL_RADIUS
  );
}

/** Inward under-trough witness, valid only with the experimental outlane. */
export function outlaneCrossing(
  from: Vec3,
  to: Vec3,
  player: PlayerId,
): number | null {
  const f = cornerFrame(player),
    side = player === 1 || player === 3 ? 1 : -1;
  return sweptSwitch(
    from,
    to,
    {
      center: cornerPoint(f, 0.043, side * 0.27, -0.09),
      normal: {
        x: -side * f.right.x,
        y: -side * f.right.y,
        z: -side * f.right.z,
      },
      horizontal: f.inward,
      vertical: f.normal,
      halfWidth: 0.103,
      halfHeight: 0.065,
      direction: 1,
    },
    0,
  );
}

/** Disposable physical outlane candidate, enabled only in diagnostic games. */
export function installOutlaneLab(
  world: RAPIER.World,
  player: PlayerId,
  sump: readonly RAPIER.Collider[],
  options: { lowerAndClip?: boolean } = {},
): {
  trough: RAPIER.Collider[];
  sumpBase: RAPIER.Collider[];
  sumpStrips: RAPIER.Collider[];
} {
  if (
    ![1, 2, 3, 4].includes(player) ||
    sump.length !== 5 ||
    (options.lowerAndClip !== undefined &&
      typeof options.lowerAndClip !== "boolean") ||
    sump.some(
      (collider) =>
        !collider.isValid() || world.getCollider(collider.handle) !== collider,
    )
  )
    throw new Error(
      "Outlane candidate requires the five live colliders of one sump",
    );
  const f = cornerFrame(player),
    side = player === 1 || player === 3 ? 1 : -1;
  // Do not remove another corner's wall, even if its collider handle is valid.
  const layout = [
    [-0.01, 0.025, -0.104, 0.14, 0.004, 0.045],
    [-0.052, 0.025, -0.105, 0.14, 0.095, 0.005],
    [0.036, 0.025, -0.105, 0.14, 0.095, 0.005],
    [-0.01, -0.11, -0.105, 0.005, 0.095, 0.046],
    [-0.01, 0.16, -0.105, 0.005, 0.095, 0.046],
  ];
  if (
    new Set(sump.map((collider) => collider.handle)).size !== 5 ||
    sump.some((collider, i) => {
      const [u, s, h, hx, hy, hz] = layout[i],
        expected = cornerPoint(f, u, side * s, h);
      const at = collider.translation(),
        half = collider.halfExtents();
      return (
        !half ||
        Math.hypot(at.x - expected.x, at.y - expected.y, at.z - expected.z) >
          0.00001 ||
        Math.max(
          Math.abs(half.x - hx),
          Math.abs(half.y - hy),
          Math.abs(half.z - hz),
        ) > 0.00001
      );
    })
  )
    throw new Error(
      "Outlane candidate sump does not match the requested corner",
    );
  const right = new THREE.Vector3().copy(f.right).multiplyScalar(side),
    normal = new THREE.Vector3().copy(f.normal),
    across = new THREE.Vector3().crossVectors(right, normal);
  const along = right.clone().addScaledVector(normal, 0.4).normalize(),
    crossSlope = across.clone().addScaledVector(normal, -0.3 * side),
    up = new THREE.Vector3().crossVectors(crossSlope, along).normalize(),
    slopedAcross = new THREE.Vector3().crossVectors(along, up).normalize();
  const slope = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(along, up, slopedAcross),
  );
  const straight = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(right, normal, across),
  );
  const angle = Math.atan(0.4);
  const sumpDown = right
    .clone()
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(normal, -Math.sin(angle));
  const sumpUp = right
    .clone()
    .multiplyScalar(Math.sin(angle))
    .addScaledVector(normal, Math.cos(angle));
  const sumpSlope = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(sumpDown, sumpUp, across),
  );
  if (
    sump.some((collider, index) => {
      const rotation = collider.rotation();
      const actual = new THREE.Quaternion(
        rotation.x,
        rotation.y,
        rotation.z,
        rotation.w,
      ).normalize();
      return actual.angleTo(index === 0 ? sumpSlope : straight) > 0.0001;
    })
  )
    throw new Error(
      "Outlane candidate sump rotation does not match the requested corner",
    );
  const trough: RAPIER.Collider[] = [],
    sumpBase: RAPIER.Collider[] = [],
    sumpStrips: RAPIER.Collider[] = [];
  const add = (
    list: RAPIER.Collider[],
    u: number,
    s: number,
    h: number,
    hx: number,
    hy: number,
    hz: number,
    q: THREE.Quaternion,
    friction = 0.5,
  ) => {
    const p = cornerPoint(f, u, side * s, h);
    list.push(
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, hy, hz)
          .setTranslation(p.x, p.y, p.z)
          .setRotation(q)
          .setFriction(friction),
      ),
    );
  };
  const addClipped = (
    u: number,
    s: number,
    h: number,
    hx: number,
    hy: number,
    hz: number,
    q: THREE.Quaternion,
    friction: number,
    drop: number,
    ceiling = -0.011,
  ) => {
    const center = new THREE.Vector3().copy(cornerPoint(f, u, side * s, h));
    center.y -= drop;
    const vertices: THREE.Vector3[] = [];
    for (const x of [-hx, hx])
      for (const y of [-hy, hy])
        for (const z of [-hz, hz])
          vertices.push(
            new THREE.Vector3(x, y, z).applyQuaternion(q).add(center),
          );
    let faces = [
      [0, 1, 3, 2],
      [4, 6, 7, 5],
      [0, 4, 5, 1],
      [2, 3, 7, 6],
      [0, 2, 6, 4],
      [1, 5, 7, 3],
    ].map((face) => face.map((i) => vertices[i]));
    const xSign = player === 1 || player === 4 ? -1 : 1;
    for (const distance of [
      (p: THREE.Vector3) => 1.199 - xSign * p.x,
      (p: THREE.Vector3) => ceiling - p.y,
    ])
      faces = faces
        .map((face) => {
          const result: THREE.Vector3[] = [];
          for (let i = 0; i < face.length; i++) {
            const a = face[i],
              b = face[(i + 1) % face.length],
              da = distance(a),
              db = distance(b);
            if (da >= 0) result.push(a);
            if (da >= 0 !== db >= 0)
              result.push(a.clone().lerp(b, da / (da - db)));
          }
          return result;
        })
        .filter((face) => face.length >= 3);
    const points = new Float32Array(
      faces.flatMap((face) => face.flatMap((p) => [p.x, p.y, p.z])),
    );
    const desc = RAPIER.ColliderDesc.convexHull(points);
    if (!desc) throw new Error("Clipped outlane has no solid volume");
    trough.push(world.createCollider(desc.setFriction(friction)));
  };
  try {
    if (options.lowerAndClip) {
      addClipped(0.045, 0.225, -0.09, 0.155, 0.004, 0.105, slope, 0.12, 0.08);
      for (const u of [-0.06, 0.146])
        addClipped(u, 0.245, -0.1, 0.13, 0.055, 0.004, straight, 0.5, 0.08);
      addClipped(0.043, 0.37, -0.1, 0.004, 0.055, 0.103, straight, 0.5, 0.08);
      addClipped(0.043, 0.37, -0.1, 0.004, 0.055, 0.103, straight, 0.5, 0);
      const xSign = player === 1 || player === 4 ? -1 : 1,
        zSign = player <= 2 ? -1 : 1;
      trough.push(
        world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.001, 0.149, 0.325).setTranslation(
            xSign * 1.2005,
            -0.16,
            zSign * 0.35,
          ),
        ),
      );
      // Funnel the lowered outlane toward the existing sump aperture. The
      // 45 mm mouth remains wider than a ball; its solids join the sump walls.
      for (const [u0, u1] of [
        [-0.06, -0.025],
        [0.146, 0.02],
      ]) {
        const a = new THREE.Vector3().copy(
            cornerPoint(f, u0, side * 0.25, -0.19),
          ),
          b = new THREE.Vector3().copy(cornerPoint(f, u1, side * 0.155, -0.19));
        const axis = b.clone().sub(a),
          length = axis.length();
        axis.normalize();
        const guideAcross = new THREE.Vector3()
            .crossVectors(axis, normal)
            .normalize(),
          rotation = new THREE.Quaternion().setFromRotationMatrix(
            new THREE.Matrix4().makeBasis(axis, normal, guideAcross),
          ),
          center = a.add(b).multiplyScalar(0.5);
        trough.push(
          world.createCollider(
            RAPIER.ColliderDesc.cuboid(length / 2, 0.065, 0.003)
              .setTranslation(center.x, center.y, center.z)
              .setRotation(rotation)
              .setFriction(0.1),
          ),
        );
      }
      // Continue both trough side walls up to the clipped underside of the
      // playfield. A fast ball can otherwise cross over the lowered walls
      // while still falling and escape before reaching the trough floor.
      addClipped(
        -0.06,
        0.245,
        -0.1,
        0.13,
        0.055,
        0.004,
        straight,
        0.5,
        0,
        0.02,
      );
      addClipped(
        0.146,
        0.245,
        -0.07,
        0.13,
        0.085,
        0.004,
        straight,
        0.5,
        0,
        0.04,
      );
      // Lower the shared sump floor and extend its three retained walls to
      // meet it. Construct all replacements before removing the originals.
      for (let index = 0; index < 4; index++) {
        const old = sump[index],
          half = old.halfExtents()!,
          at = new THREE.Vector3().copy(old.translation());
        let halfHeight = half.y;
        if (index === 0) at.y -= 0.08;
        else {
          halfHeight += 0.04;
          at.addScaledVector(normal, -0.04);
        }
        sumpBase.push(
          world.createCollider(
            RAPIER.ColliderDesc.cuboid(half.x, halfHeight, half.z)
              .setTranslation(at.x, at.y, at.z)
              .setRotation(old.rotation())
              .setFriction(old.friction()),
          ),
        );
      }
    } else {
      add(trough, 0.045, 0.225, -0.09, 0.155, 0.004, 0.105, slope, 0.12);
      for (const u of [-0.06, 0.146])
        add(trough, u, 0.245, -0.1, 0.13, 0.055, 0.004, straight);
      add(trough, 0.043, 0.37, -0.1, 0.004, 0.055, 0.103, straight);
      sumpBase.push(...sump.slice(0, 4));
    }
    for (const [h, hy] of [
      [-0.032, 0.022],
      [options.lowerAndClip ? -0.285 : -0.205, 0.02],
    ])
      add(sumpStrips, -0.01, 0.16, h, 0.005, hy, 0.046, straight);
    world.removeCollider(sump[4], true);
    if (options.lowerAndClip)
      for (const collider of sump.slice(0, 4))
        world.removeCollider(collider, true);
  } catch (error) {
    for (const collider of [
      ...trough,
      ...sumpStrips,
      ...(options.lowerAndClip ? sumpBase : []),
    ])
      if (collider.isValid()) world.removeCollider(collider, true);
    throw error;
  }
  return { trough, sumpBase, sumpStrips };
}
