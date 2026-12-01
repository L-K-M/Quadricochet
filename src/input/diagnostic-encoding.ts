import { CanonicalStateWriter } from "./canonical-state";

/**
 * Versioned encoding for the experimental diagnostic object, not the final
 * replay state schema. Non-integer numbers retain JS binary64 precision;
 * integers must be safe and negative zero is normalized. Physics-specific
 * f32 and quantized schemas still need to be defined for release. Object keys
 * use JavaScript UTF-16 code-unit order.
 */
export function encodeDiagnostic(value: unknown): Uint8Array {
  const writer = new CanonicalStateWriter().u32(1);
  const ancestors = new Set<object>();
  const write = (item: unknown): void => {
    if (item === null) {
      writer.u32(0);
    } else if (typeof item === "boolean") {
      writer.u32(1).boolean(item);
    } else if (typeof item === "number") {
      if (!Number.isFinite(item)) throw new RangeError("Non-finite diagnostic");
      if (Number.isInteger(item)) writer.u32(2).i64(item);
      else writer.u32(3).f64(item);
    } else if (typeof item === "string") {
      writer.u32(4).string(item);
    } else if (typeof item === "object") {
      if (ancestors.has(item)) throw new Error("Cyclic diagnostic state");
      ancestors.add(item);
      try {
        if (Array.isArray(item)) {
          if (Object.getPrototypeOf(item) !== Array.prototype)
            throw new Error("Invalid diagnostic array properties");
          writer.u32(5).u32(item.length);
          for (let i = 0; i < item.length; i++) {
            const descriptor = Object.getOwnPropertyDescriptor(item, String(i));
            if (!descriptor) throw new Error("Sparse diagnostic array");
            if (!descriptor.enumerable || !("value" in descriptor))
              throw new Error("Invalid diagnostic array item");
            write(descriptor.value);
          }
          if (Reflect.ownKeys(item).length !== item.length + 1)
            throw new Error("Invalid diagnostic array properties");
        } else {
          const prototype = Object.getPrototypeOf(item);
          if (prototype !== Object.prototype && prototype !== null)
            throw new Error("Unsupported diagnostic object");
          const keys = Object.keys(item).sort();
          if (Reflect.ownKeys(item).length !== keys.length)
            throw new Error("Invalid diagnostic object properties");
          writer.u32(6).u32(keys.length);
          for (const key of keys) {
            const descriptor = Object.getOwnPropertyDescriptor(item, key);
            if (!descriptor || !("value" in descriptor))
              throw new Error("Invalid diagnostic object property");
            writer.string(key);
            write(descriptor.value);
          }
        }
      } finally {
        ancestors.delete(item);
      }
    } else throw new Error("Unsupported diagnostic value");
  };
  write(value);
  return writer.bytes();
}
