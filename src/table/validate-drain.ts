/** Validate baked numbers before typed-array conversion can coerce them. */
export function validateDrainData(value: unknown): asserts value is {
  version: 1;
  positions: number[];
  indices: number[];
} {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("Invalid baked drain object");
  const data = value as Record<string, unknown>;
  if (
    Object.keys(data).sort().join(",") !== "indices,positions,version" ||
    data.version !== 1 ||
    !Array.isArray(data.positions) ||
    !Array.isArray(data.indices) ||
    data.positions.length < 9 ||
    data.positions.length % 3 !== 0 ||
    data.indices.length < 3 ||
    data.indices.length % 3 !== 0
  )
    throw new Error("Invalid baked drain shape");
  const positions: unknown[] = data.positions;
  const indices: unknown[] = data.indices;
  if (
    positions.some(
      (n) =>
        typeof n !== "number" ||
        !Number.isFinite(n) ||
        Object.is(n, -0) ||
        Math.fround(n) !== n,
    )
  )
    throw new Error("Invalid baked drain position");
  const vertices = positions.length / 3;
  if (
    indices.some(
      (n) =>
        typeof n !== "number" ||
        !Number.isSafeInteger(n) ||
        n < 0 ||
        n >= vertices,
    )
  )
    throw new Error("Invalid baked drain index");
  const p = positions as number[],
    t = indices as number[];
  const seen = new Set<string>();
  for (let i = 0; i < p.length; i += 3) {
    const key = `${p[i]},${p[i + 1]},${p[i + 2]}`;
    if (seen.has(key)) throw new Error("Duplicate baked drain vertex");
    seen.add(key);
  }
  for (let i = 0; i < t.length; i += 3) {
    const a = 3 * t[i],
      b = 3 * t[i + 1],
      c = 3 * t[i + 2];
    // The x/z projection is positive for all upward-facing surface triangles.
    const area =
      (p[b + 2] - p[a + 2]) * (p[c] - p[a]) -
      (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
    if (!(area > 0))
      throw new Error("Degenerate or inverted baked drain triangle");
  }
}
