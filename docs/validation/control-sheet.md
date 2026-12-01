# Quadricochet control sheet — draft for release playtests

This sheet describes the planned complete machine. The current development
build does not yet contain all of the route and lock hardware below; use a
release-candidate build before conducting the playtest.

Four players share one table. Each player controls both the lower and upper
flipper on each side of their corner. Hold launch to charge and release to fire;
the machine automatically serves a waiting ball after three seconds. Escape
pauses. On a standard gamepad use the left and right shoulders or triggers for
the flippers, the south face button for launch, and Start/Menu to pause.
Bindings can be changed in Settings. The lobby displays each assigned device
and tests the controls before the match.

| Corner           | Identity    | Left flippers | Right flippers | Launch |
| ---------------- | ----------- | ------------- | -------------- | ------ |
| P1, top left     | 1, triangle | Q             | W              | E      |
| P2, top right    | 2, square   | U             | I              | O      |
| P3, bottom right | 3, diamond  | J             | K              | L      |
| P4, bottom left  | 4, circle   | A             | S              | D      |

Keyboard defaults refer to physical key positions; remap them when needed. Use
the lobby rollover check or gamepads if a shared keyboard cannot register all
simultaneous presses. Player left and right are viewed from that player's
corner looking toward the center.

A ball's number indicates its current scoring controller. A serve assigns the
serving player, and a qualifying flipper hit changes control. Other contacts do
not. When a ball drains, the defending corner loses 1,000 points. An opponent
whose flipper most recently established attack eligibility earns 2,000 points;
neutral or own-attributed balls earn no attack bonus. Feature points go to the
current controller.

A full spinner revolution requests a change between RETURN and CROSSFIRE; the
actual route and pending change are shown at the machine. RETURN feeds the same
corner. CROSSFIRE feeds the opposite corner. Completing a three-target bank
lights its lock for 20 seconds. Two safe captures in the same lock start
multiball; the admission rules preserve at least two freely rolling balls.
Captured balls and newly served balls retain the ownership rules shown in game.

A competitive match lasts three minutes and the highest score wins; ties share
the win. Practice is untimed and has no ranking or drain penalty. If a device
disconnects or the window loses focus, play pauses and the assigned players must
confirm readiness before resuming.
