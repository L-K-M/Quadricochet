import { expect, it } from "vitest";
import { encodeDiagnostic } from "../src/input/diagnostic-encoding";

it("encodes objects in stable key order while preserving array order and types", () => {
  expect(encodeDiagnostic({ b: [1, true], a: "x" })).toEqual(
    encodeDiagnostic({ a: "x", b: [1, true] }),
  );
  expect(encodeDiagnostic([1, 2])).not.toEqual(encodeDiagnostic([2, 1]));
  expect(encodeDiagnostic(1)).not.toEqual(encodeDiagnostic("1"));
  expect(encodeDiagnostic(-0)).toEqual(encodeDiagnostic(0));
});

it("rejects nonfinite, unsafe, unsupported, sparse and cyclic state", () => {
  expect(() => encodeDiagnostic(NaN)).toThrow(/non-finite/i);
  expect(() => encodeDiagnostic(Infinity)).toThrow(/non-finite/i);
  expect(() => encodeDiagnostic(2 ** 53)).toThrow(/integer/i);
  expect(() => encodeDiagnostic(undefined)).toThrow(/unsupported/i);
  expect(() => encodeDiagnostic(new Array(1))).toThrow(/sparse/i);
  expect(() => encodeDiagnostic(new Map([["x", 1]]))).toThrow(/object/i);
  expect(() => encodeDiagnostic(new Date(0))).toThrow(/object/i);
  expect(() => encodeDiagnostic(Object.assign([1], { extra: 2 }))).toThrow(
    /array properties/i,
  );
  expect(() =>
    encodeDiagnostic({
      get x() {
        return 1;
      },
    }),
  ).toThrow(/property/i);
  expect(() => encodeDiagnostic({ [Symbol("x")]: 1 })).toThrow(/properties/i);
  const cycle: { child?: unknown } = {};
  cycle.child = cycle;
  expect(() => encodeDiagnostic(cycle)).toThrow(/cyclic/i);
});
