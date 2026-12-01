import * as THREE from "three";
export type Point3 = { x: number; y: number; z: number };
export type Rotation3 = { x: number; y: number; z: number; w: number };
/** Rigid table-space transform; gravity remains vertical. */
export class PlanarFrame {
  private readonly rotation: THREE.Quaternion;
  private readonly inverse: THREE.Quaternion;
  readonly origin: Readonly<Point3>;
  constructor(origin: Point3 = { x: 0, y: 0, z: 0 }, yaw = 0) {
    if (![origin.x, origin.y, origin.z, yaw].every(Number.isFinite))
      throw new RangeError("Invalid table frame");
    this.origin = Object.freeze({ ...origin });
    this.rotation = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      yaw,
    );
    this.inverse = this.rotation.clone().invert();
  }
  toWorld(p: Point3): Point3 {
    const v = new THREE.Vector3(p.x, p.y, p.z).applyQuaternion(this.rotation);
    return {
      x: v.x + this.origin.x,
      y: v.y + this.origin.y,
      z: v.z + this.origin.z,
    };
  }
  toLocal(p: Point3): Point3 {
    const v = new THREE.Vector3(
      p.x - this.origin.x,
      p.y - this.origin.y,
      p.z - this.origin.z,
    ).applyQuaternion(this.inverse);
    return { x: v.x, y: v.y, z: v.z };
  }
  vectorToLocal(v: Point3): Point3 {
    const p = new THREE.Vector3(v.x, v.y, v.z).applyQuaternion(this.inverse);
    return { x: p.x, y: p.y, z: p.z };
  }
  vectorToWorld(v: Point3): Point3 {
    const p = new THREE.Vector3(v.x, v.y, v.z).applyQuaternion(this.rotation);
    return { x: p.x, y: p.y, z: p.z };
  }
  rotationToWorld(q: Rotation3): THREE.Quaternion {
    return this.rotation
      .clone()
      .multiply(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  }
  rotationToLocal(q: Rotation3): THREE.Quaternion {
    return this.inverse
      .clone()
      .multiply(new THREE.Quaternion(q.x, q.y, q.z, q.w));
  }
}
