# Photoreal UI sources

These are Codex built-in image-generation outputs created on 2026-12-03 for
the photoreal cabinet UI (`src/ui/cabinet.css`), which follows the approved
`assets/source/concepts/concept-machine-v3.png`. Each was
generated headlessly through `codex exec` with the imagegen skill in built-in
mode, from the exact prompt retained under `assets/prompts/`, and copied
unmodified from the generator's output directory (byte-identical, checked with
`cmp`). The generator did not report seeds or model identifiers, so none are
recorded.

References were supplied as style references only:
`assets/source/concepts/concept-machine-v3.png` for every asset, plus
`assets/source/concepts/material-board-v1.png` for the steel plate and panel
frame. No external images were used.

Runtime derivatives live in `public/assets/ui/` and were resized with macOS
`sips`; their hashes, sizes and review notes are in
`assets/manifests/assets.json`. Numerals, labels and seat numbers are never
part of these images: the UI renders them as DOM text.

| Source                             | Prompt                                            | Size        | Alpha | SHA-256                                                            |
| ---------------------------------- | ------------------------------------------------- | ----------- | ----- | ------------------------------------------------------------------ |
| `ui-steel-plate-v1.png`            | `assets/prompts/ui-steel-plate-v1.txt`            | 1774 × 887  | no    | `06fa7ad9937d7a63c3f7fb7b29dc4bbb9713d9f51545c1c29db241269d4662a2` |
| `ui-panel-frame-v1.png`            | `assets/prompts/ui-panel-frame-v1.txt`            | 1536 × 1024 | no    | `6a34bc05e71ecf72b7d723251ab9f609621b140568c374bb12a257794e986875` |
| `ui-button-cap-v1.png`             | `assets/prompts/ui-button-cap-v1.txt`             | 1254 × 1254 | yes   | `85034bbe1df3913a4689ebd13707aa13556dc8f9dc196c0461148b2aad9ba3fa` |
| `ui-chrome-knob-v1.png`            | `assets/prompts/ui-chrome-knob-v1.txt`            | 1254 × 1254 | yes   | `e64b087c1adfe861d8e330a81374fd8f01159ea55797d8156b14f219ecc8b80f` |
| `ui-enamel-amber-triangle-v1.png`  | `assets/prompts/ui-enamel-amber-triangle-v1.txt`  | 1448 × 1086 | no    | `0b5dcacd4018c3679af4ed77c056959e4800b0f79de7c7c535f2440c542419e9` |
| `ui-enamel-cyan-square-v1.png`     | `assets/prompts/ui-enamel-cyan-square-v1.txt`     | 1448 × 1086 | no    | `235cbc9485d82be2e89adf7da4099073e25d0fdf1e8360a21b70e4f916306022` |
| `ui-enamel-magenta-diamond-v1.png` | `assets/prompts/ui-enamel-magenta-diamond-v1.txt` | 1448 × 1086 | no    | `2b0b6e6f412c318c3c716409558a2ce4976fe6db5ddc270d02b561f20276f5d7` |
| `ui-enamel-green-circle-v1.png`    | `assets/prompts/ui-enamel-green-circle-v1.txt`    | 1448 × 1086 | no    | `a4e021415417a60429b6981597879bfa99bbf977d85674e826fba4672e16accc` |

Inspection notes, all at full resolution:

- Steel plate: straight-on, even bevel, four symmetric slotted screws. The
  pixels outside its rounded corners are opaque black, so CSS clips them with
  `border-radius`. A soft vertical highlight crosses the field.
- Panel frame: uniform riveted band, symmetric corner brackets, cream
  pinstripe and a quiet navy field. Rivet pitch differs slightly between long
  and short sides.
- Button cap and chrome knob: genuine alpha (fully transparent corners), clean
  circular silhouettes, no painted checkerboard.
- Enamel plates: one clean cream outline shape each, no text. Screw heads are
  slotted on cyan and cross-head on the others; amber leans orange and magenta
  leans crimson compared with the concept plates.

All eight were accepted on the first generation; no outputs were rejected.

## Early-1960s redesign (2026-12-04)

The navy direction above was replaced at the user's request by a look
grounded in early-1960s American electromechanical machines: stenciled
geometric cabinet paint, stainless rails, black backglass windows with score
reels, and typed apron instruction cards. These three sources were generated
the same way (headless `codex exec`, built-in imagegen, prompt used verbatim,
copied unmodified) but from text prompts alone, with no reference images, so
the navy concept could not bleed into them. `ui-steel-plate-v1.png` and
`ui-panel-frame-v1.png` remain here as history; their runtime copies were
removed.

| Source                        | Prompt                                       | Size        | Alpha | SHA-256                                                            |
| ----------------------------- | -------------------------------------------- | ----------- | ----- | ------------------------------------------------------------------ |
| `ui-cabinet-stencil-v1.png`   | `assets/prompts/ui-cabinet-stencil-v1.txt`   | 1672 × 941  | no    | `a532e05f6ef17c84df8aca985740194b408cba8a0ea3f550741d881b1d503216` |
| `ui-score-card-v1.png`        | `assets/prompts/ui-score-card-v1.txt`        | 1536 × 1024 | no    | `2a7e64c35f2219c104cea9c6d0c2c5a6de6704eb6c89aad74978e72f183a1d3d` |
| `ui-backglass-marquee-v1.png` | `assets/prompts/ui-backglass-marquee-v1.txt` | 2172 × 724  | no    | `2c084ad55d84effe811b059019b2cb7f4e369bcf177da9dd3340d530900e72f4` |

Inspection notes, all at full resolution:

- Cabinet stencil: original repeating diamonds, chevrons and four-point stars
  in vermilion, mustard and black over ivory, with overspray and chips. It is
  busy at full strength, so the page shades it toward the edges.
- Score card: even red rule, inner black rule and four red corner stars; the
  stars sit inside the 150 px source slice.
- Backglass marquee: about 3:1 rather than the requested 4:1. The calm red
  field is in the middle and right, so a CSS shade on the left keeps the
  title and intro legible over the rays.

All three were accepted on the first generation.
