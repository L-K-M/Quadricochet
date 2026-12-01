import { crownHeight } from "./crown";
/** The laboratory surface uses the analytic crown pending validated corner contour design. */
export function collaredHeight(x: number, z: number): number {
  return crownHeight(x, z);
}
