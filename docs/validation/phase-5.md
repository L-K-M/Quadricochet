# Phase 5 visual and audio evidence — development, 2026-11-28

This is an incremental greybox record, not phase or release approval. The
remaining ramps, locks, multiball hardware, production audio, and final material
families have not been integrated or reviewed.

The navy lacquer source was created with Codex's built-in image generation
using the retained machine style board as a style reference. The source,
[prompt](../../assets/prompts/navy-lacquer-v1.txt), runtime copy, reference, and
SHA-256 are registered as draft in
[the asset manifest](../../assets/manifests/assets.json). The texture is used on
the non-colliding cabinet frame. Rendering ends the extended barrier meshes at
the inner trim; the physical barriers were not changed.

- [720p practice capture](screenshots/cabinet-frame-draft-720p-2026-11-28.png)
- [1080p practice capture](screenshots/cabinet-frame-draft-1080p-2026-11-28.png)
- The 1280×720 capture's canvas measured 967.11 CSS pixels wide. With a
  2.54 m orthographic width, a 27 mm ball projects to 10.28 CSS pixels. The
  equivalent 1920×1080 capture measured 17.08 CSS pixels. These are projections,
  not a human readability assessment.
- Sol 6.2 identified cropped diagonal barrier renders, then reviewed the clipped
  rendering and both captures. All four drain rims remained visible in those
  captures. Opus 5.5 was unavailable for the latest review due to its weekly
  usage limit.
- The ownership marker projection was updated for the wider camera. A browser
  fixture compares its position with Three.js's actual camera projection.
- `npm run assets:validate -- --draft` passed. Strict asset validation still
  rejects missing or unapproved production families.
- The PCM fallback regression loaded the eight existing draft WAVs and started a
  sound after a flipper input in Chromium, Firefox, and Playwright WebKit. A
  full Firefox run previously failed native Opus and WAV decoding checks; the
  separate PCM fallback now works, while native Opus decoding remains
  unverified in this environment. Playwright WebKit is not real Safari.

The playfield and cabinet images still need inspection with all final moving
mechanisms and eight active balls. Real audio listening, full material and
hardware coverage, lower-end reference hardware, and the human playtest are
also open. Use the [playtest form](human-playtest.md) and
[control sheet](control-sheet.md) only with an actual release candidate.

## Moving-body and material draft — 2026-11-29

The target and spinner render meshes now follow their actual physics bodies,
including interpolation. Previously they remained at the origin beneath the
playfield. The development browser fixture checks alignment with all twelve
physical targets and four physical spinners. Seat-colored top inserts fit within
the target footprints and move with the targets; they still need final
readability review when the table is complete.

A neutral-lit red rubber source was generated with the approved machine concept
as a style reference. Its exact [prompt](../../assets/prompts/red-rubber-v1.txt),
source and derivative hashes, and reference role are in the draft manifest.
It is applied to the flipper sleeves and bumper rings. A previously generated
brushed-steel source now has a 512 px runtime derivative on the draft metal
rails. Slingshot plates and fasteners follow their existing triangular physical
vertices; cabinet corner fillers use the draft lacquer. None of these changes
modify collision bodies.

The [720p](screenshots/mechanisms-live-draft-720p-2026-11-29.png) and
[1080p](screenshots/mechanisms-live-draft-1080p-2026-11-29.png) headless
Chromium captures show a moving practice ball, confirmed by recording its
projected position 500 ms apart. They predate the colored target tops. The
sampled draft scene reported 175 draw calls and 38,968 triangles, after
instancing the repeated bumpers and slingshot fasteners; this is not the
specified eight-ball performance benchmark. The captures still show sparse,
flat greybox hardware and no completed ramp or lock assemblies. They do not
meet the approved concept or constitute production art approval.

A further draft renders the tall corner guards as translucent panels with metal
edges, using the physical guard poses and shared instanced geometry. Actual
[720p](screenshots/clear-guards-draft-720p-2026-11-29.png) and
[1080p](screenshots/clear-guards-draft-1080p-2026-11-29.png) practice captures
show the ball at different positions 500 ms apart. The one-ball sample reported
182 draw calls and 39,304 triangles. The large diagonal structures are the
shooter/feed hardware, and the complete machine still lacks its ramp and lock
assemblies and the approved concept's material depth. These are draft captures,
not an eight-ball benchmark or visual sign-off.

A neutral four-way studio-light draft and a low-specular, lightly clear-coated
playfield finish were compared in [720p](screenshots/ball-shadow-draft-720p-2026-11-29.png)
and [1080p](screenshots/ball-shadow-draft-1080p-2026-11-29.png) Chromium
practice captures. The ball moved between recorded positions 500 ms apart; the
sample reported 183 draw calls and 39,306 triangles. A translucent, fading
contact shadow is projected onto the ground beneath a visible elevated ball.
The restrained finish preserves more of the navy artwork and avoids the
one-sided glare seen in the earlier draft. The result remains sparse and falls
well short of the approved complete-machine concept; it is not visual or
performance approval.

The [v2 bumper print source](../../assets/source/plastics/bumper-cap-v2.png)
was generated from the approved machine concept as a style reference. Its exact
[prompt](../../assets/prompts/bumper-cap-v2.txt), source and runtime hashes,
and reference role are retained in the draft manifest. The map is applied to
the smaller modeled cap; the steel rim, red rubber ring and central stud remain
separate geometry. In the [720p](screenshots/bumper-v2-draft-720p-2026-11-29.png)
and [1080p](screenshots/bumper-v2-draft-1080p-2026-11-29.png) live practice
captures, the ball moved over a 500 ms interval and the cap's cream and red
sunburst is distinguishable from its red rubber edge. The full machine is
still incomplete and these captures are not final art approval.

The later [720p](screenshots/inserts-fasteners-draft-720p-2026-11-29.png)
and [1080p](screenshots/inserts-fasteners-draft-1080p-2026-11-29.png)
practice captures include flush central lenses and fasteners on the real
shooter-rail tops. In both captures the ownership marker moved over a 500 ms
interval and the game showed no pause overlay. The single-ball scene reported
187 draw calls and 43,242 triangles; this is not the eight-ball performance
benchmark. The lenses remain small at 720p, and the overall machine is still
much flatter and sparser than the approved concept, with major mechanisms and
material depth unfinished. These images are draft evidence, not art approval.

A generated grayscale lacquer roughness map was tried and retained as a source
experiment with its prompt and reference in the asset manifest. It contributed
little visible detail, and two 1080p software-rendered attempts paused, so it
was withdrawn from the runtime. One of three subsequent 1080p baseline repeats
also paused; the map's role in those pauses is unconfirmed. The default
headless Chromium renderer identified itself as SwiftShader. Frame samples
near a pause showed 50–67 ms between callbacks while the measured game callback
was about 4 ms; this is not a complete GPU profile.

The fixed metal box hardware is now instanced at its collider transforms,
reducing the one-ball scene from 187 to 154 draw calls with the same 43,242
triangles. A development check compares all instance poses and dimensions to
their physical colliders. With headless Chromium explicitly using ANGLE Metal
on an Apple M4 Max, the [720p](screenshots/metal-rails-draft-720p-2026-11-29.png)
and [1080p](screenshots/metal-rails-draft-1080p-2026-11-29.png) practice
captures show a moving ball and no pause during the short observation. These
are neither the five-minute eight-ball benchmark nor the primary M1-class
reference-machine result. Both still show a sparse, flat machine compared with
the approved concept, so visual release approval remains open.

A prefiltered studio environment was tried on the steel ball and metal parts.
The first pass washed out the rail tops; lower reflection intensities produced
the [720p](screenshots/tuned-reflections-draft-720p-2026-11-29.png) and
[1080p](screenshots/tuned-reflections-draft-1080p-2026-11-29.png) captures.
Both used ANGLE Metal, show movement across the recorded interval, and stayed
running during a short follow-up. This is a draft lighting adjustment; the
complete machine, material detail, and release performance remain unapproved.

Flush metal washers were added at the real flipper pivots. In the
[four-base-ball practice 720p](screenshots/four-ball-pivots-draft-720p-2026-11-29.png)
and [1080p](screenshots/four-ball-pivots-draft-1080p-2026-11-29.png) captures,
two visible balls moved during the measured 500 ms interval and no pause was
shown. They were clustered around the midpoint hardware, which remains a
known gameplay problem. The other two tokens were not visible at capture;
this is not four freely rolling balls or visual sign-off.

## Production art sources generated with the Codex CLI — 2026-11-29

Six additional raster sources were generated with the Codex CLI's built-in
imagegen tool, using the approved machine concept as a style reference. Each
was inspected with a separate vision pass and registered as draft in
[the asset manifest](../../assets/manifests/assets.json) with its exact
prompt, native-resolution source, SHA-256 and review notes. None is consumed
by the runtime yet.

- `tex.corner.identity-v1` — a 1254×1254 2×2 atlas of the four corner
  identity decals (amber triangle 1, cyan square 2, magenta diamond 3, green
  circle 4). The grid, shapes, numerals and palette were confirmed; no corner
  score-panel surface exists in the renderer.
- `concept.machine.material-board-v1` — a 1672×941 3×2 material board (navy
  lacquer, brushed steel, chrome, red rubber, cream phenolic, brass),
  reference only.
- `tex.plastics.target-face-v1` — a 1254×1254 2×2 drop-target face atlas in
  the four corner identities. The renderer still uses plain colored target
  caps, so this decal is not applied.
- `tex.material.cream-phenolic-v1` — a 1254×1254 warm ivory phenolic swatch.
- `tex.cabinet.apron-v1` — a 1774×887 navy apron panel with cream linework,
  brass trim and four corner accents; cabinet geometry and UV registration
  are unfinished.
- `tex.plastics.slingshot-face-v1` — a 1347×1167 transparent triangular
  slingshot face decal with a cream field, red rubber border, brass line and
  corner-color chevron. The slingshot plate mesh has no UVs yet, so it is not
  applied.

`npm run assets:validate -- --draft` passes with these records. Strict release
validation still fails on unapproved and missing production families, and the
new sources do not replace the unfinished runtime surfaces, mechanisms or
material review.

## Shooter-side guide pocket kicker — 2026-11-29

The installed physics suite had one failure: a ball released on the playable
side of a corner guide settled in the wedge between the shooter lane's outer
rail and the cabinet wall. The shared midpoint side kicker was 6.9 mm away
from the settled ball and its inward impulse pressed the ball into the rail.
Each `SideKicker` now carries two seat-local pocket pads (one per seat on that
side) that contact the settled ball and drive it along the pocket toward the
lane's feed opening with a 0.7 N·s coil. The pad only energizes on real
contact. `npm run test:physics` passes all 94 files and 1,038 tests, including
the four-corner guide-trap fixture, with no regression in the side-kicker,
replay, clearance or match-lifecycle fixtures. The new colliders and coil
state are part of the kicker replay state.

## Release gate status — 2026-11-29

`npm run check` passes end to end: typecheck, lint, format, 211 unit tests,
1,038 physics tests, the strict asset manifest, table validation, the baked
drain-mesh check and the production build. The strict asset gate now registers
the consumed textures, the mechanical audio (Opus primary with a plain-PCM WAV
fallback under `public/assets/audio`), the parametric hardware families and the
deterministic UI families, with corner/hardware/audio coverage.

The production preview passes 11/11 and the development browser suite passes
43/43. The service experiment passes 671/671. The 432,000-tick pressure soak
fields eight tokens (four base plus four recirculated development extras),
holds 97% of ticks at full load and records zero recoveries; the four-base
benchmark runs 2400 ticks at about 2006 ticks/s with no recovery.

Two physics changes landed with this state. The shooter-side guide pocket now
has a collider-free proximity-sensed coil pad per seat (a physical plate blocks
the shared pocket and a sensor collider perturbs the solver island graph, so
the pad adds no collider). The perimeter side kicker generalizes to the top and
bottom midpoints, which were the same low-slope rail sections; the soak
previously stalled a ball against the top wall.

Still open and not part of the automated release gate: the experimental routing
command's 46 laboratory cases (early ramp, fork ingress,
crossfire and midpoint candidates), the eight-token pressure fixture's
shipped-rules equivalent, and the human playtest/control-sheet protocol.

## Feeder retention and browser backend — 2026-11-30

The shortened feeder wall now implies its matching outer retention curb. A
0.395 m wall without the curb left the staging pocket at its outer end, so the
wall-only laboratory configuration was not a meaningful retention test. The
feeder-opening, feeder-curb, shooter-feed and side-kicker fixtures pass 264
cases together.

The Playwright config requests the native Metal ANGLE backend on macOS
(`--use-angle=metal --enable-gpu`). The full 43-case browser flow suite passes
in one run, including the long four-seat match and results/rematch cases that
previously timed out under SwiftShader. The deliberate-stall test also passes;
adding `--disable-software-rasterizer` was rejected because it stalled the
countdown test.

## Playfield silkscreen registered to the hardware — 2026-12-05

The generated v5 playfield did not resemble the approved machine concept in
play: its large lobes crossed the drains, shooter lanes and flippers, because a
generated image cannot be registered to the table, and the field around the
hardware was empty ivory. The silkscreen is now painted at load from the
corner frames and collider footprints (`src/ui/playfield-art.ts`), on mirrored
tiles of the generated ivory phenolic swatch. It borrows the concept's layout
vocabulary in the early-1960s palette: a pointed flipper zone per seat with a
black keyline, a vermilion band and a seat-colored band; graduated seat-colored
lamp inserts above the lower flippers and an arc beyond the bumpers; the seat
shape between the upper flippers; a central medallion with twelve clear
inserts, a steel disc, axis stars and sweeping lines; and soft, centered
contact shadows under the bumpers, slingshots, rails and guards. Enamel seat
plates with cream outlines and screws now sit on the four corner chamfers,
the flippers are cream bats with a narrow red rubber edge, and carriage bolts
line the stainless frame. None of these changes alters a collider.

A unit test keeps every insert and its painted surround clear of the resting
hardware and of the other inserts; it fails when an insert is moved onto a
bumper. The flippers sweep over some painted linework, as on real machines.
The [720p](screenshots/playfield-silkscreen-draft-720p-2026-12-05.png) and
[1080p](screenshots/playfield-silkscreen-draft-1080p-2026-12-05.png) practice
captures used ANGLE Metal on this Mac, where painting the 3072x1728 canvas
took 10 to 35 ms. The shooter lanes and feeders remain plain steel greybox, the
concept's clear ramps and rubber-sleeved rails have no physical counterpart
on this table, and phone rendering of the larger texture is unverified. This
is draft visual evidence, not release art approval.

## Shooter lanes, feeders and Android rendering — 2026-12-05

The shooter lanes, feeders and throat plugs were still bare greybox steel.
Each raised lane floor now samples the painted playfield at its world
position, and the silkscreen paints it as a worn cream strip with a black
keyline and vermilion chevrons pointing up the lane, taken from the lane's
real outline. The plungers keep their 12 mm collider envelope but show a red
rubber tip on the striking face. The throat plugs are rendered as steel
housings, as in the concept's side brackets. The clear canopies over the
shooter lanes and service hardware stay transparent, because PLAN.md requires
visible shooter and service troughs, but now show bright acrylic edges and
corner screws; the feeder cover plates are screwed down at their corners.
None of these changes alters a collider.

The [1080p practice capture](screenshots/shooter-lanes-draft-1080p-2026-12-05.png)
used Chromium on ANGLE Metal. No phone was connected, so the debug APK from
`scripts/build.sh --install` ran in a headless Android 14 arm64 emulator with
host GPU rendering ([capture](screenshots/android-emulator-practice-2026-12-05.png)).
The painted texture loaded, practice play ran, and the WebView reported no
application errors; `dumpsys gfxinfo` recorded 1,411 frames with a 16 ms
median and 0.9% janky frames. An emulator is not a phone GPU, so real-device
rendering and frame time remain unverified.

## Return ramps, 2026-12-05

Each corner's RETURN ramp is drawn from its own collider triangles in the
canopy's clear acrylic with polished edges, and the inlane rail as a steel
strip with a painted contact shadow, so nothing visible lacks a collider and
no collider is hidden. The [1080p practice capture](screenshots/return-ramps-1080p-2026-12-05.png)
used Chromium on ANGLE Metal. The ramp's covered turn reads as a pale
U-shaped channel near the centre of each half of the table; its height reads
only weakly in the overhead camera, which PLAN.md §3 asks to address with
shading and supports in the production pass. Phone rendering of the ramps was
not checked.

### Godot cabinet and called shots, 2026-12-09

The 1280×800 capture shows the first Score Attack hurry-up. The lower rail
names the device and award. Amber inserts point at the bumper groups. The
two live steel balls are just below the upper-left return ramp. The capture
uses the Forward+ renderer on a Mac. [View the cabinet](screenshots/godot-hurry-up-1280x800.jpg).

A 90-second simulation on Godot 4.7.2 used the normal computer reaction
at each corner to drive the solo player's two shared flipper buttons.
Before the coil and guide adjustments, the run recorded five bumper hits
and 147 sling hits. One ball kept crossing the same pair of slings. After
tuning, the same opening recorded 25 bumper hits, eight target hits,
seven spinner turns, three hurry-ups and one jackpot. The regression
fixtures cover that crossing and slow feeds at all eight lower pivots.

The headless suite and Linux export ran with `scripts/godot.sh`. A keyboard
input check entered Score Attack from the lobby, collected a bonus from a
table switch, paused during its chime, resumed and returned to the lobby.
Enjoyment, audio balance and four-controller play still need human testing.

### Midnight Salvage, 2026-12-09

The [full-table capture](screenshots/midnight-salvage-deck-size.jpg) shows the
3,000-point diving-bell award in Score Attack. The [closer view](screenshots/midnight-salvage-detail.jpg)
uses an inspection camera to show its brass porthole, moving iris and articulated
kraken. Both came from the running Godot scene. The capture gives two balls
repeatable incoming trajectories. One winds the spinner and enters the ramp.
The other drops a target before the first returns through the ramp exit. The
physics regression exercises the same switch order on the assembled table.

The real-time shader traces from the steel ball into the pitched plywood and
from the plywood to the current live spheres. The room reflection comes from
a measured HDR panorama. A separate offline bake traced 15,925,248 diffuse
visibility rays against 78,304 fixed triangles. To rebuild that map, run
`godot --headless --path godot --script ../scripts/bake-cabinet-occlusion.gd` (add `-- --table=<id>` to bake one table).
The generator, image prompt, retained artwork, checksums and panorama credit
are recorded in the Godot section of the [asset manifest](../../assets/manifests/assets.json).
