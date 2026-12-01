/** Try compressed audio first and a compatible fallback if fetch or decode fails. */
export async function loadSound(
  urls: readonly string[],
  decode: (bytes: ArrayBuffer, signal: AbortSignal) => Promise<boolean>,
  active: () => boolean,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
  timeoutMs = 4000,
): Promise<boolean> {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0)
    throw new RangeError("Invalid sound load timeout");
  for (const url of urls) {
    if (!active() || signal?.aborted) return false;
    const attempt = new AbortController();
    const cancel = () => attempt.abort();
    signal?.addEventListener("abort", cancel, { once: true });
    const timeout = setTimeout(cancel, timeoutMs);
    try {
      const stopped = new Promise<false>((resolve) =>
        attempt.signal.addEventListener("abort", () => resolve(false), {
          once: true,
        }),
      );
      const load = async () => {
        const response = await fetcher(url, { signal: attempt.signal });
        if (!response.ok || !active() || attempt.signal.aborted) return false;
        const bytes = await response.arrayBuffer();
        if (!active() || attempt.signal.aborted) return false;
        return decode(bytes, attempt.signal);
      };
      if (await Promise.race([load(), stopped]))
        return active() && !attempt.signal.aborted;
    } catch {
      // Audio is optional: try the next encoding without interrupting play.
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", cancel);
    }
  }
  return false;
}
