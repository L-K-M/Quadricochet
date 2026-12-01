import { expect, it } from "vitest";
import { exceedsUtf8Limit } from "../src/input/utf8-limit";
it("counts ASCII, multibyte characters, pairs and lone surrogates like TextEncoder", () => {
  for (const value of [
    "",
    "a",
    "é",
    "漢",
    "💿",
    "\ud800",
    "\udc00",
    "aé漢💿\ud800z",
    "\ud800\ud800\udc00",
  ])
    for (
      let limit = 0;
      limit <= new TextEncoder().encode(value).length + 1;
      limit++
    )
      expect(exceedsUtf8Limit(value, limit)).toBe(
        new TextEncoder().encode(value).length > limit,
      );
});
