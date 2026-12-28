type Resume = () => void;

const resumes = new Set<Resume>();
let watching = false;

function onVisibility() {
  if (typeof document === "undefined" || document.visibilityState !== "visible") return;
  resumes.forEach((resume) => resume());
}

export function pageIsVisible() {
  return typeof document === "undefined" || document.visibilityState === "visible";
}

export function onPageVisible(resume: Resume) {
  resumes.add(resume);
  if (!watching && typeof document !== "undefined") {
    watching = true;
    document.addEventListener("visibilitychange", onVisibility);
  }
  return () => {
    resumes.delete(resume);
  };
}

/** Start a live listener while the tab is visible, and start it again on return. */
export function watchWhenVisible(start: () => () => void) {
  let stop: (() => void) | null = null;
  const sync = () => {
    if (!pageIsVisible()) {
      stop?.();
      stop = null;
      return;
    }
    if (!stop) stop = start();
  };
  sync();
  const off = onPageVisible(sync);
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", sync);
  return () => {
    off();
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", sync);
    stop?.();
    stop = null;
  };
}
