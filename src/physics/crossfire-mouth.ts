import { CENTERED_OUTLET, centeredOutletZ } from "./crossfire-centered-layout";

/** Witness a struck ball crossing the physical outlet and clearing its support. */
export class CrossfireMouthWitness {
  private admitted = false;
  private completed = false;
  private readonly fx: number;
  private readonly fz: number;
  private readonly mouthZ: number;
  private readonly clearance: number;

  constructor(
    private readonly receiverX: -1 | 1,
    private readonly receiverZ: -1 | 1,
    centering = false,
  ) {
    const dx = centering ? 0.054 : 0.094;
    const dz = centering ? dx * CENTERED_OUTLET.slope : 0.068;
    const length = Math.hypot(dx, dz);
    this.fx = dx / length;
    this.fz = dz / length;
    this.mouthZ = centering ? centeredOutletZ(CENTERED_OUTLET.mouthX) : 0.178;
    // The centered wedges end upstream of the mouth. The 1 mm margin beyond
    // the full ball radius also covers the outlet's mesh end.
    this.clearance = centering
      ? 0.0145
      : -0.034 * this.fx - 0.018 * this.fz + 0.04 + 0.0135;
  }

  observe(
    previous: { x: number; y: number; z: number },
    current: { x: number; y: number; z: number },
    struck: boolean,
  ): boolean {
    if (this.completed) return false;
    const local = (point: { x: number; y: number; z: number }) => {
      const x = point.x * this.receiverX - CENTERED_OUTLET.mouthX;
      const z = point.z * this.receiverZ - this.mouthZ;
      return {
        along: x * this.fx + z * this.fz,
        lateral: -x * this.fz + z * this.fx,
        y: point.y,
      };
    };
    const a = local(previous),
      b = local(current);
    if (b.along <= 0 && a.along > 0) this.admitted = false;
    if (a.along <= 0 && b.along > 0) {
      const fraction = -a.along / (b.along - a.along);
      const lateral = a.lateral + fraction * (b.lateral - a.lateral);
      const y = a.y + fraction * (b.y - a.y);
      // Above the rail top, only the sphere's lower cross-section must fit.
      const aboveRail = Math.max(0, y - 0.17);
      const sectionRadius = Math.sqrt(
        Math.max(0, 0.0135 ** 2 - aboveRail ** 2),
      );
      this.admitted =
        struck &&
        Math.abs(lateral) <= 0.0219125 - sectionRadius &&
        y >= 0.13 + 0.0135 &&
        y <= 0.13 + 0.04 + 0.0135;
    }
    if (
      this.admitted &&
      a.along < this.clearance &&
      b.along >= this.clearance
    ) {
      this.completed = true;
      return true;
    }
    return false;
  }
}
