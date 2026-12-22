type Snap = {
  htmlOverflow: string;
  bodyOverflow: string;
  bodyPosition: string;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  bodyWidth: string;
  bodyPaddingRight: string;
  htmlOverscroll: string;
  bodyOverscroll: string;
};

type LockState = {
  fixed: number;
  overflow: number;
  saved: Snap | null;
  scrollY: number;
};

function state(): LockState {
  const host = window as Window & { __deezScrollLock?: LockState };
  if (!host.__deezScrollLock) {
    host.__deezScrollLock = { fixed: 0, overflow: 0, saved: null, scrollY: 0 };
  }
  return host.__deezScrollLock;
}

function capture(): Snap {
  const html = document.documentElement;
  const body = document.body;
  return {
    htmlOverflow: html.style.overflow,
    bodyOverflow: body.style.overflow,
    bodyPosition: body.style.position,
    bodyTop: body.style.top,
    bodyLeft: body.style.left,
    bodyRight: body.style.right,
    bodyWidth: body.style.width,
    bodyPaddingRight: body.style.paddingRight,
    htmlOverscroll: html.style.overscrollBehavior,
    bodyOverscroll: body.style.overscrollBehavior,
  };
}

function restore(saved: Snap) {
  const html = document.documentElement;
  const body = document.body;
  html.style.overflow = saved.htmlOverflow;
  body.style.overflow = saved.bodyOverflow;
  body.style.position = saved.bodyPosition;
  body.style.top = saved.bodyTop;
  body.style.left = saved.bodyLeft;
  body.style.right = saved.bodyRight;
  body.style.width = saved.bodyWidth;
  body.style.paddingRight = saved.bodyPaddingRight;
  html.style.overscrollBehavior = saved.htmlOverscroll;
  body.style.overscrollBehavior = saved.bodyOverscroll;
}

function readingScroll(box: LockState) {
  if (document.body.style.position === "fixed") return box.scrollY;
  return window.scrollY;
}

function apply(box: LockState) {
  const html = document.documentElement;
  const body = document.body;
  if (box.fixed === 0 && box.overflow === 0) {
    if (!box.saved) return;
    const y = box.scrollY;
    const saved = box.saved;
    box.saved = null;
    restore(saved);
    window.scrollTo(0, y);
    return;
  }
  html.style.overflow = "hidden";
  html.style.overscrollBehavior = "none";
  body.style.overflow = "hidden";
  body.style.overscrollBehavior = "none";
  if (box.fixed > 0) {
    if (body.style.position !== "fixed") {
      box.scrollY = readingScroll(box);
      const gap = Math.max(0, window.innerWidth - html.clientWidth);
      body.style.position = "fixed";
      body.style.top = `-${box.scrollY}px`;
      body.style.left = "0";
      body.style.right = "0";
      body.style.width = "100%";
      if (gap) body.style.paddingRight = `${gap}px`;
    }
    return;
  }
  const saved = box.saved;
  body.style.position = saved?.bodyPosition || "";
  body.style.top = saved?.bodyTop || "";
  body.style.left = saved?.bodyLeft || "";
  body.style.right = saved?.bodyRight || "";
  body.style.width = saved?.bodyWidth || "";
  body.style.paddingRight = saved?.bodyPaddingRight || "";
  window.scrollTo(0, box.scrollY);
}

/** Clears a leftover lock so the header can stay on screen while the page scrolls. */
export function clearStuckPageScroll() {
  if (typeof document === "undefined") return;
  const box = state();
  if (box.fixed > 0 || box.overflow > 0) return;
  const html = document.documentElement;
  const body = document.body;
  if (html.style.overflow === "hidden") html.style.overflow = "";
  if (body.style.overflow === "hidden") body.style.overflow = "";
  html.style.overscrollBehavior = "";
  body.style.overscrollBehavior = "";
  if (body.style.position === "fixed") {
    const stuck = Math.abs(parseInt(body.style.top || "0", 10)) || 0;
    body.style.position = "";
    body.style.top = "";
    body.style.left = "";
    body.style.right = "";
    body.style.width = "";
    body.style.paddingRight = "";
    if (stuck) window.scrollTo(0, stuck);
  }
}

/** Stops the page behind a window from scrolling. */
export function lockPageScroll(mode: "fixed" | "overflow" = "fixed") {
  if (typeof document === "undefined") return () => {};
  const box = state();
  if (box.fixed === 0 && box.overflow === 0 && document.body.style.position === "fixed") {
    const stuck = Math.abs(parseInt(document.body.style.top || "0", 10)) || 0;
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    document.body.style.paddingRight = "";
    if (stuck) window.scrollTo(0, stuck);
  }
  if (!box.saved) {
    box.scrollY = readingScroll(box);
    box.saved = capture();
  }
  if (mode === "fixed") box.fixed += 1;
  else box.overflow += 1;
  apply(box);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (mode === "fixed") box.fixed = Math.max(0, box.fixed - 1);
    else box.overflow = Math.max(0, box.overflow - 1);
    if (box.fixed === 0 && box.overflow === 0) apply(box);
    else apply(box);
  };
}
