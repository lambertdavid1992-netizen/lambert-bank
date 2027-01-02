type HoldListener = () => void;

export type PetPlayLayer = "page" | "overlay" | "front";

let pageHolds = 0;
let overlayHolds = 0;
const listeners = new Set<HoldListener>();

function notify() {
  for (const listener of listeners) listener();
}

function hold(kind: "page" | "overlay") {
  if (kind === "page") pageHolds += 1;
  else overlayHolds += 1;
  notify();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (kind === "page") pageHolds = Math.max(0, pageHolds - 1);
    else overlayHolds = Math.max(0, overlayHolds - 1);
    notify();
  };
}

export function holdPetPagePlay() {
  return hold("page");
}

export function holdPetOverlayPlay() {
  return hold("overlay");
}

export function petPlayBlocked(layer: PetPlayLayer) {
  if (layer === "front") return false;
  if (layer === "overlay") return overlayHolds > 0;
  return pageHolds > 0;
}

export function subscribePetPlayHold(listener: HoldListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
