"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

const px = (value: string) => Number.parseFloat(value) || 0;

/**
 * Shrinks one line of text until it fits its parent. Uses layout sizes so card flips and
 * zoom animations cannot throw the measurement off.
 */
export function FitText({ text, fill = false, widthOnly = false, children }: { text: string; fill?: boolean; widthOnly?: boolean; children?: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    const box = node?.parentElement;
    if (!node || !box) return;
    const fit = () => {
      const style = getComputedStyle(box);
      const width = px(style.width) || box.clientWidth;
      const height = px(style.height) || box.clientHeight;
      if (!width || !height) return;
      const base = px(style.fontSize) || 12;
      let size = widthOnly ? base : fill ? height * 0.62 : Math.min(base, height * 0.85);
      const room = width * 0.97;
      const measure = () => px(getComputedStyle(node).width) || node.offsetWidth;
      node.style.transform = "";
      node.style.marginRight = "";
      node.style.fontSize = `${size}px`;
      let used = measure();
      for (let i = 0; i < 5 && used > room; i += 1) {
        size *= (room / used) * 0.995;
        node.style.fontSize = `${size}px`;
        const next = measure();
        if (next >= used) break;
        used = next;
      }
      // Some browsers enforce a minimum font size, so scale the rest of the way.
      if (used > room) {
        const k = room / used;
        node.style.transformOrigin = "left center";
        node.style.transform = `scale(${k})`;
        node.style.marginRight = `${used * (k - 1)}px`;
      }
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    let alive = true;
    void document.fonts?.ready.then(() => alive && fit());
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      alive = false;
      watch.disconnect();
      document.fonts?.removeEventListener("loadingdone", fit);
    };
  }, [text, fill, widthOnly]);
  return <span ref={ref}>{children ?? text}</span>;
}
