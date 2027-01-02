"use client";

import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { PET_FILM_REACH, PET_IDLE_TOP } from "@/lib/petFilmReach";
import { petLevelProgress, petSizeFit, petStageFootBetween } from "@/lib/petStageFit";

/** Clearance kept below the top edge of a card's scene, in 512-canvas pixels. */
const MARGIN = 12;
const FLAT = Array.from({ length: 17 }, () => 0);

function petKey(artRoot: string) {
  return artRoot.replace("/pets", "").replace("/", "") || "zumi";
}

function idleTop(artRoot: string, age: number) {
  const top = PET_IDLE_TOP[`${petKey(artRoot)}/${age}`];
  if (top == null) return undefined;
  const foot = petStageFootBetween(age, age, 0);
  return foot - (foot - top) * petSizeFit(artRoot, age);
}

/** Keeps a tall idle inside the visible part of a card's scene. */
export function petIdleRoomStyle(artRoot: string, age: number) {
  const top = idleTop(artRoot, age);
  if (top == null) return undefined;
  const foot = petStageFootBetween(age, age, 0);
  return {
    ["--idle-room" as string]: `calc((${foot - MARGIN} - var(--scene-crop)) / ${foot - top})`,
    ["--idle-foot" as string]: `${(foot / 512) * 100}%`,
  };
}

function ease(value: number) {
  const u = Math.max(0, Math.min(1, value));
  return u * u * (3 - 2 * u);
}

/** Scale curve that eases a film down around its feet only while it would leave the scene. */
function roomCurve(reach: readonly number[], crop: number, from: number, to: number, start: number, end: number) {
  const last = reach.length - 1;
  const need = reach.map((r, i) => {
    const foot = petStageFootBetween(from, to, ease((i / last - 0.15) / 0.7));
    return r > 0 ? Math.min(1, (foot - crop - MARGIN) / r) : 1;
  });
  return need.map((_, i) => {
    let k = Math.min(1 + (start - 1) * (1 - ease(i / 4)), 1 + (end - 1) * (1 - ease((last - i) / 4)));
    need.forEach((n, j) => {
      const away = Math.max(0, Math.abs(i - j) - 1);
      k = Math.min(k, n + (1 - n) * ease(away / 5));
    });
    return k;
  });
}

function idleRoom(artRoot: string, age: number, crop: number) {
  const top = idleTop(artRoot, age);
  if (top == null) return 1;
  const foot = petStageFootBetween(age, age, 0);
  return Math.min(1, (foot - crop - MARGIN) / (foot - top));
}

export function PetFilmRoom({
  artRoot,
  film,
  from,
  to = from,
  video,
  active,
  children,
}: {
  artRoot: string;
  film: string;
  from: number;
  to?: number;
  video: RefObject<HTMLVideoElement | null>;
  active: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const key = petKey(artRoot);
  const reach = PET_FILM_REACH[`${key}/${film}`] ?? (PET_IDLE_TOP[`${key}/${from}`] != null || PET_IDLE_TOP[`${key}/${to}`] != null ? FLAT : undefined);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !reach) return;
    const crop = Number.parseFloat(getComputedStyle(node).getPropertyValue("--scene-crop"));
    if (!Number.isFinite(crop)) return;
    const sized = reach.map((r, i) => r * (petSizeFit(artRoot, from) + (petSizeFit(artRoot, to) - petSizeFit(artRoot, from)) * ease((i / (reach.length - 1) - 0.15) / 0.7)));
    const curve = roomCurve(sized, crop, from, to, idleRoom(artRoot, from, crop), film.endsWith("11-end") ? 1 : idleRoom(artRoot, to, crop));
    if (curve.every((k) => k >= 1)) return;
    const last = curve.length - 1;
    let frame = 0;
    const paint = () => {
      const el = video.current;
      const length = el && Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 3.04;
      const at = !el ? 0 : el.ended ? last : Math.min(last, (el.currentTime / length) * last);
      const i = Math.min(last - 1, Math.floor(at));
      const k = curve[i] + (curve[i + 1] - curve[i]) * (at - i);
      const foot = petStageFootBetween(from, to, petLevelProgress(el));
      node.style.transformOrigin = `50% ${(foot / 512) * 100}%`;
      node.style.transform = k < 1 ? `scale(${k})` : "";
    };
    const tick = () => {
      paint();
      frame = window.requestAnimationFrame(tick);
    };
    paint();
    if (active) frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [reach, artRoot, film, from, to, video, active]);

  if (!reach) return children;
  return (
    <span ref={ref} className="pet-film-room">
      {children}
    </span>
  );
}
