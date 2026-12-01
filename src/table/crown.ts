/** Canonical playfield construction envelope, in metres. */
export const HALF_WIDTH = 1.2;
export const HALF_DEPTH = 0.675;

export function crownHeight(x: number, z: number): number {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(z) ||
    Math.abs(x) > HALF_WIDTH ||
    Math.abs(z) > HALF_DEPTH
  ) {
    throw new RangeError("Point outside crown construction envelope");
  }
  return (
    0.075 * (1 - (x / HALF_WIDTH) ** 2) + 0.042 * (1 - (z / HALF_DEPTH) ** 2)
  );
}

/** Analytical height gradient, pointing uphill toward the crown. */
export function crownGradient(x: number, z: number): { x: number; z: number } {
  crownHeight(x, z); // Apply the same domain checks.
  return {
    x: (-0.15 * x) / HALF_WIDTH ** 2,
    z: (-0.084 * z) / HALF_DEPTH ** 2,
  };
}
