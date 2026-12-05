/**
 * Transcendental functions that return the same bits in every JavaScript
 * runtime.
 *
 * The language lets `Math.atan2` and its relatives round differently, and
 * Chromium and Node do differ in the last bit. Simulation state that a
 * replay hashes or feeds back into physics must therefore not use them.
 * These ports of FreeBSD's msun (fdlibm) use only IEEE 754 basic
 * arithmetic, which every runtime rounds identically.
 */

const ATAN_HI = [
  4.63647609000806093515e-1, 7.85398163397448278999e-1,
  9.82793723247329054082e-1, 1.570796326794896558,
];
const ATAN_LO = [
  2.26987774529616870924e-17, 3.06161699786838301793e-17,
  1.39033110312309984516e-17, 6.12323399573676603587e-17,
];
const AT = [
  3.33333333333329318027e-1, -1.99999999998764832476e-1,
  1.42857142725034663711e-1, -1.1111110405462355788e-1,
  9.09088713343650656196e-2, -7.69187620504482999495e-2,
  6.66107313738753120669e-2, -5.83357013379057348645e-2,
  4.97687799461593236017e-2, -3.6531572744216915527e-2,
  1.62858201153657823623e-2,
];
const PI = 3.141592653589793116;
const PI_LO = 1.2246467991473532e-16;
const HALF_PI = 1.570796326794896558;
const QUARTER_PI = 7.85398163397448279e-1;

/** Arctangent of `x`, in radians. */
export function portableAtan(x: number): number {
  if (Number.isNaN(x)) return x;
  const magnitude = Math.abs(x);
  if (magnitude >= 2 ** 66)
    return x > 0 ? ATAN_HI[3] + ATAN_LO[3] : -ATAN_HI[3] - ATAN_LO[3];
  if (magnitude < 2 ** -29) return x;

  // Reduce to |t| < 0.4375 around one of four reference angles.
  let id = -1,
    t = x;
  if (magnitude >= 0.4375) {
    if (magnitude < 0.6875) {
      id = 0;
      t = (2 * magnitude - 1) / (2 + magnitude);
    } else if (magnitude < 1.1875) {
      id = 1;
      t = (magnitude - 1) / (magnitude + 1);
    } else if (magnitude < 2.4375) {
      id = 2;
      t = (magnitude - 1.5) / (1 + 1.5 * magnitude);
    } else {
      id = 3;
      t = -1 / magnitude;
    }
  }

  const z = t * t,
    w = z * z;
  const odd =
    z *
    (AT[0] +
      w * (AT[2] + w * (AT[4] + w * (AT[6] + w * (AT[8] + w * AT[10])))));
  const even =
    w * (AT[1] + w * (AT[3] + w * (AT[5] + w * (AT[7] + w * AT[9]))));
  if (id < 0) return t - t * (odd + even);

  const angle = ATAN_HI[id] - (t * (odd + even) - ATAN_LO[id] - t);
  return x < 0 ? -angle : angle;
}

const negative = (value: number) => value < 0 || Object.is(value, -0);

/** Angle of the point `(x, y)` from the positive x axis, as `Math.atan2`. */
export function portableAtan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return x + y;
  if (x === 1) return portableAtan(y);

  // Quadrant: bit 0 for a negative y, bit 1 for a negative x.
  const quadrant = (negative(y) ? 1 : 0) | (negative(x) ? 2 : 0);
  if (y === 0) return quadrant < 2 ? y : quadrant === 2 ? PI : -PI;
  if (x === 0) return negative(y) ? -HALF_PI : HALF_PI;
  if (!Number.isFinite(x)) {
    if (!Number.isFinite(y))
      return [QUARTER_PI, -QUARTER_PI, 3 * QUARTER_PI, -3 * QUARTER_PI][
        quadrant
      ];
    return [0, -0, PI, -PI][quadrant];
  }
  if (!Number.isFinite(y)) return negative(y) ? -HALF_PI : HALF_PI;

  // A ratio this far from 1 needs no arctangent, and may not be finite.
  const exponents = (highWord(y) - highWord(x)) >> 20;
  let angle: number;
  if (exponents > 60) {
    angle = HALF_PI + 0.5 * PI_LO;
    if (quadrant >= 2) return negative(y) ? -angle : angle;
  } else if (quadrant >= 2 && exponents < -60) angle = 0;
  else angle = portableAtan(Math.abs(y / x));

  switch (quadrant) {
    case 0:
      return angle;
    case 1:
      return -angle;
    case 2:
      return PI - (angle - PI_LO);
    default:
      return angle - PI_LO - PI;
  }
}

const wordBits = new DataView(new ArrayBuffer(8));

/** Exponent and top mantissa bits of a double without its sign, as fdlibm. */
function highWord(value: number): number {
  wordBits.setFloat64(0, value);
  return wordBits.getUint32(0) & 0x7fffffff;
}
