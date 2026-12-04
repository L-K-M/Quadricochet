import { describe, expect, it } from "vitest";
import { reelMarkup } from "../src/ui/hud";

/** Visible reel faces: digits, CSS zeros on blank reels, and separators. */
function faces(markup: string): string {
  return [
    ...markup.matchAll(
      /<span class="(reel(?: blank)?|reel-gap)"[^>]*>([^<]*)<\/span>/g,
    ),
  ]
    .map(([, kind, text]) => (kind === "reel blank" ? "0" : text))
    .join("");
}

/** The element's text content, which excludes the CSS-only zeros. */
function text(markup: string): string {
  return markup.replace(/<[^>]+>/g, "");
}

describe("score reels", () => {
  it("pads positive scores with blank zero reels that stay out of the text", () => {
    const markup = reelMarkup("250", 5);
    expect(faces(markup)).toBe("00250");
    expect(text(markup)).toBe("250");
  });

  it("keeps a negative score's sign in front of the padding", () => {
    const markup = reelMarkup("-1000", 5);
    expect(faces(markup)).toBe("-01000");
    expect(text(markup)).toBe("-1000");
  });

  it("adds reels for long scores and separates clock digits", () => {
    expect(faces(reelMarkup("123456", 5))).toBe("123456");
    expect(faces(reelMarkup("2:48"))).toBe("2:48");
  });
});
