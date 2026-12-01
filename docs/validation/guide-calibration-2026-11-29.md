# Guide actuator calibration, 29 November

This is an uninstalled real-Rapier laboratory. The test temporarily shortens
the feeder wall and applies a sensed guide contact impulse. It does not model
a finished actuator, prove feeder containment, or exercise the complete game
loop. `GUIDE_NORMAL_WEIGHT` sets the normal component of the unit impulse;
`GUIDE_IMPULSE` sets its magnitude in N·s.

For the `du=0.01, ds=-0.005` start at four corners and 480/960 Hz:

- Normal weight 0.4, impulse 0.25: the 960 Hz fixture left a ball cycling.
- Normal weight 0.4, impulse 0.45: the fixture's pocket-clear/drain condition
  passed, but seven of the eight balls drained; this is rejected.
- Normal weight 0.5, impulse 0.3: the 960 Hz fixture left a ball cycling.
- Normal weight 0.5, impulse 0.4: the 960 Hz fixture failed sustained clearance
  and another sampled ball drained.
- Normal weight 0.7, impulse 0.3: both rates failed sustained clearance.
- Normal weight 0.7, impulse 0.4: all eight samples passed that fixture without
  draining, but the 480 Hz centered start failed in the full three-offset
  fixture. Several balls that satisfied the guide-pocket criterion later
  returned to the midpoint rail; that criterion is not open-play release.
- Normal weight 0.8, impulse 0.25 or 0.45: both sampled fixtures failed.

Reproduce the three-offset laboratory with:

```sh
GUIDE_TRACE=1 GUIDE_NORMAL_WEIGHT=.7 GUIDE_IMPULSE=.4 npx vitest run tests/guide-kicker-lab.test.ts
```

No calibration has passed the full release, traffic, mechanical packaging,
or open-play requirements; no change is installed in the playable table.
