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
