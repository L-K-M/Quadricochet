# Godot ramp routes, 11 December 2026

Midnight Salvage and Iron Colossus share the fork and RETURN bend.
Colossus reflects the bend toward the shooter lane. Its shorter approach
to the hub needs shorter Bézier handles. The original outer-ramp handles
made the inside wall double back on four segments at each end, even
though a 2.3 m/s shot passed. The table fixture checks both edges of
every segment and clearance around each saucer rim.

- Run `scripts/godot.sh test` with Godot 4.7.2. The 17 route tests exercise
  both diagonals, rollback, contested shots, slow rolls and hub kicks.
  The device fixture checks four wireform crossings, single awards and
  the originating corner's up-post. The Salvage fixture checks that the
  beacon fires on RETURN and its switch alone cannot award points.
- Run `godot --path godot -s tests/run_tests.gd --fixed-fps 480 -- --only=heroes`
  with a display to include MultiMesh vertices. Four tests passed on
  Metal. The lowest parts of both centrepieces originally intersected the
  tracks. Reducing their vertical extent under the glass preserved their
  overhead footprint and cleared the elevated ball envelope in all eight poses.
- The [Salvage](screenshots/godot-crossfire-midnight_salvage.jpg) and
  [Colossus](screenshots/godot-crossfire-iron_colossus.jpg) fixtures show
  the first seat set to CROSSFIRE and its ball in the hub. At 1280×800 the
  ownership ring remains visible over the toy, and the destination lamp
  sits clear of the amber hurry-up arrow. Both fixed shadow maps were
  rebaked with `scripts/bake-cabinet-occlusion.gd` and passed
  `npm run assets:validate`.

The port uses the hub and request queue described in PLAN §0. The paired
defensive timing and save-rate gates, full release pressure workload and
physical Deck performance remain open.
