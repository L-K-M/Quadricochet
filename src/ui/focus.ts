/** Preserve a control's keyboard focus when its containing panel is rebuilt. */
export function focusedKey(root: HTMLElement): string | null {
  const active = document.activeElement;
  return active instanceof HTMLElement && root.contains(active)
    ? (active.dataset.focusKey ?? null)
    : null;
}

export function restoreFocus(
  root: HTMLElement,
  key: string | null,
  fallback: string,
): void {
  if (!key) return;
  const target = [
    ...root.querySelectorAll<HTMLElement>("[data-focus-key]"),
  ].find((element) => element.dataset.focusKey === key);
  if (target && !(target instanceof HTMLButtonElement && target.disabled))
    target.focus();
  else
    for (const selector of fallback.split(",")) {
      const replacement = root.querySelector<HTMLElement>(selector.trim());
      if (replacement) {
        replacement.focus();
        break;
      }
    }
}
