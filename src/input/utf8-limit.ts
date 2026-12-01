/** Count UTF-8 bytes without allocating an encoded copy; lone surrogates become U+FFFD. */
export function exceedsUtf8Limit(value: string, limit: number): boolean {
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw new RangeError("Invalid UTF-8 limit");
  let bytes = 0;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) bytes++;
    else if (code < 0x800) bytes += 2;
    else if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      i + 1 < value.length &&
      value.charCodeAt(i + 1) >= 0xdc00 &&
      value.charCodeAt(i + 1) <= 0xdfff
    ) {
      bytes += 4;
      i++;
    } else bytes += 3;
    if (bytes > limit) return true;
  }
  return false;
}
