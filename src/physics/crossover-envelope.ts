import type { BallSweep } from "./meter-gate";
import { sweptBox } from "./swept-box";
/** Protected volume includes the raised guides and a ball-radius margin. */
export function crossesDeck(sweep: BallSweep): boolean {
  return sweptBox(
    sweep,
    { x: -0.15, y: 0.22, z: -0.22 },
    { x: 0.15, y: 0.415, z: 0.22 },
  );
}
