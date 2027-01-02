"use client";

import { useEffect, useRef } from "react";
import { petAgeName, petFullName } from "@/lib/pets";
import { VariationBar } from "@/components/PetCollectionArt";
import { petLevelProgress, petStageFootBetween, petStageFootTop } from "@/lib/petStageFit";

export function CareXpBar({ count, total, className = "", muted = false }: { count: number; total: number; className?: string; muted?: boolean }) {
  const width = total > 0 ? Math.max(0, Math.min(100, (count / total) * 100)) : 0;
  return (
    <span className={`relative block h-3.5 overflow-hidden rounded-full ${muted ? "bg-gray-400" : "bg-scarlet"} ${className}`}>
      <span className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-300 ${muted ? "bg-gray-500" : "bg-[#2dff3a]"}`} style={{ width: `${width}%` }} />
      <span className="relative z-10 flex h-full items-center justify-center text-[8px] font-black leading-none text-white [text-shadow:0_0_2px_#000,0_1px_1px_#000]">
        {count}/{total} XP
      </span>
    </span>
  );
}

function xpTop(foot: number) {
  return `min(calc(100% - var(--xp-floor, 4rem)), calc(${(foot * 100).toFixed(2)}% + var(--xp-gap, 0.75rem)))`;
}

export function PetRaiseXp({
  stage,
  count,
  total,
  advance = null,
}: {
  stage: number;
  count: number;
  total: number;
  advance?: { from: number; video: HTMLVideoElement | null } | null;
}) {
  const barRef = useRef<HTMLSpanElement>(null);
  const from = advance?.from ?? null;
  const video = advance?.video ?? null;
  useEffect(() => {
    if (from == null) return;
    const bar = barRef.current;
    let frame = 0;
    const tick = () => {
      if (bar) bar.style.top = xpTop(petStageFootBetween(from, stage, petLevelProgress(video)) / 512);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [from, video, stage]);
  return (
    <span
      ref={barRef}
      className="pet-raise-xp-wrap pointer-events-none absolute left-1/2 z-10 flex w-[42%] -translate-x-1/2 flex-col whitespace-nowrap"
      style={{ top: xpTop(petStageFootTop(from ?? stage)) }}
    >
      <CareXpBar count={count} total={total} className="pet-raise-xp w-full shadow-sm" />
      <span className="pet-raise-age mt-1 self-center text-[11px] font-black leading-none text-white [filter:drop-shadow(0_0_1px_#000)_drop-shadow(0_0_2px_#000)_drop-shadow(0_1px_2px_#000)]">{petAgeName(stage)}</span>
    </span>
  );
}

export function PetRaiseBar({ name, variation, inset = false }: { name: string; variation: string; age?: number; inset?: boolean }) {
  return (
    <VariationBar variation={variation} inset={inset}>
      <span className="truncate leading-tight">{petFullName(variation, name)}</span>
    </VariationBar>
  );
}
