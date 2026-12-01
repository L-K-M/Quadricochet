/** Shared geometry for the experimental centered crossfire outlet. */
export const CENTERED_OUTLET = Object.freeze({
  slope: 0.45,
  referenceX: 0.47,
  referenceZ: 0.13894,
  mouthX: 0.524,
  gateX: 0.51,
  holdingX: 0.495,
  supportX: 0.49,
  supportHalfLength: 0.017,
  strikerSpeed: 2.05,
});

export function centeredOutletZ(x: number): number {
  return (
    CENTERED_OUTLET.referenceZ +
    (x - CENTERED_OUTLET.referenceX) * CENTERED_OUTLET.slope
  );
}
