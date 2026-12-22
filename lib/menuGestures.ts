/** Phones and tablets: no hover, coarse pointer. A mouse stays on click and right-click. */
export function usesTouchMenus() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(hover: none) and (pointer: coarse)").matches;
}
