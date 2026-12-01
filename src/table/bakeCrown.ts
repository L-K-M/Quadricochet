import { HALF_DEPTH, HALF_WIDTH } from "./crown";
import { collaredHeight } from "./collared-height";

/** Default tessellation used for runtime and checked-in crown geometry. */
export const DEFAULT_CROWN_SEGMENTS_X = 96;
export const DEFAULT_CROWN_SEGMENTS_Z = 54;
const MAX_SEGMENTS = 2_048;

export interface CrownBakeOptions {
  /** Grid segments across the width; defaults to {@link DEFAULT_CROWN_SEGMENTS_X}. */
  segmentsX?: number;
  /** Grid segments across the depth; defaults to {@link DEFAULT_CROWN_SEGMENTS_Z}. */
  segmentsZ?: number;
}

export interface BakedCrown {
  /** Flat xyz triplets in metres, row-major with z as the outer axis. */
  readonly positions: Float32Array;
  /** Triangle indices, counter-clockwise seen from +y. */
  readonly indices: Uint32Array;
  readonly segmentsX: number;
  readonly segmentsZ: number;
}

/**
 * Deterministically tessellate the analytic crown into a static surface mesh.
 *
 * Vertex order is row-major: `index = iz * (segmentsX + 1) + ix`. Cells share
 * their edge vertices, and the analytic height is evaluated exactly once per
 * vertex, so mirrored halves cannot diverge across a seam. Triangles are wound
 * counter-clockwise viewed from above (+y), matching Rapier's outward-normal
 * convention.
 */
export function bakeCrown(options: CrownBakeOptions = {}): BakedCrown {
  const segmentsX = options.segmentsX ?? DEFAULT_CROWN_SEGMENTS_X;
  const segmentsZ = options.segmentsZ ?? DEFAULT_CROWN_SEGMENTS_Z;
  if (!Number.isSafeInteger(segmentsX) || !Number.isSafeInteger(segmentsZ)) {
    throw new RangeError("Crown segments must be integers");
  }
  if (
    segmentsX < 2 ||
    segmentsZ < 2 ||
    segmentsX % 2 !== 0 ||
    segmentsZ % 2 !== 0
  ) {
    throw new RangeError("Crown segments must be positive even integers");
  }
  if (segmentsX > MAX_SEGMENTS || segmentsZ > MAX_SEGMENTS) {
    throw new RangeError(`Crown segments must not exceed ${MAX_SEGMENTS}`);
  }

  const strideX = (2 * HALF_WIDTH) / segmentsX;
  const strideZ = (2 * HALF_DEPTH) / segmentsZ;
  const columns = segmentsX + 1;
  const rows = segmentsZ + 1;
  const positions = new Float32Array(columns * rows * 3);
  let cursor = 0;
  for (let iz = 0; iz < rows; iz++) {
    const z = -HALF_DEPTH + iz * strideZ;
    for (let ix = 0; ix < columns; ix++) {
      const x = -HALF_WIDTH + ix * strideX;
      positions[cursor++] = x;
      positions[cursor++] = collaredHeight(x, z);
      positions[cursor++] = z;
    }
  }

  const indices = new Uint32Array(segmentsX * segmentsZ * 6);
  let triangle = 0;
  for (let iz = 0; iz < segmentsZ; iz++) {
    for (let ix = 0; ix < segmentsX; ix++) {
      const a = iz * columns + ix;
      const b = a + 1;
      const c = a + columns;
      const d = c + 1;
      // Reflect the diagonal across each axis while retaining upward winding.
      if (ix < segmentsX / 2 === iz < segmentsZ / 2) {
        indices[triangle++] = a;
        indices[triangle++] = c;
        indices[triangle++] = b;
        indices[triangle++] = b;
        indices[triangle++] = c;
        indices[triangle++] = d;
      } else {
        indices[triangle++] = a;
        indices[triangle++] = c;
        indices[triangle++] = d;
        indices[triangle++] = a;
        indices[triangle++] = d;
        indices[triangle++] = b;
      }
    }
  }

  return { positions, indices, segmentsX, segmentsZ };
}
