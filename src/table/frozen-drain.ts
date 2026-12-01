import data from "./generated-drain.json" with { type: "json" };
import { validateDrainData } from "./validate-drain";

// Validate the raw JSON once before any potentially coercing conversion.
validateDrainData(data);
const positions = new Float32Array(data.positions);
const indices = new Uint32Array(data.indices);

/** Return detached, checked-in geometry shared by the playable view and world. */
export function frozenDrainMesh(): {
  positions: Float32Array;
  indices: Uint32Array;
} {
  return {
    positions: positions.slice(),
    indices: indices.slice(),
  };
}
